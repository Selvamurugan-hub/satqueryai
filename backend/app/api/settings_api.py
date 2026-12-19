import asyncio
import datetime
import logging
import secrets
import threading
import time
import uuid
from typing import Any, Dict, List

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from backend.app.core.audit import write_audit_log
from backend.app.core.database import get_db
from backend.app.core.limiter import limiter
from backend.app.core.security import get_optional_current_user, hash_api_key, require_api_key, require_role
from backend.app.services import cdse_client
from backend.app.models.analysis import ApiKey, AppSetting, User
from backend.app.schemas.analysis import (
    ApiKeyCreatedResponse,
    ApiKeyCreateRequest,
    ApiKeyItem,
    AppSettingsPayload,
    AppSettingsResponse,
    IntegrationStatusItem,
)

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Settings & Integrations"])

DEFAULT_SETTINGS: Dict[str, Any] = {
    "display_name": "Earth Observation Specialist",
    "language": "en",
    "theme": "light",
    "default_cloud_max": 30.0,
    "default_aoi_km": 8.0,
    "enabled_sources": ["sentinel-2-l2a", "sentinel-1-rtc"],
}

_INTEGRATIONS = [
    {
        "name": "NASA GIBS",
        "provider": "NASA Earthdata WMTS",
        "url": "https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/1.0.0/WMTSCapabilities.xml",
    },
    {
        "name": "Copernicus Data Space",
        "provider": "ESA CDSE STAC",
        "url": "https://catalogue.dataspace.copernicus.eu/stac",
    },
    {
        "name": "USGS Landsat C2 L2",
        "provider": "Planetary Computer STAC",
        "url": "https://planetarycomputer.microsoft.com/api/stac/v1/collections/landsat-c2-l2",
    },
    {
        "name": "Earth Search Sentinel-2",
        "provider": "Element84 AWS STAC",
        "url": "https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a",
    },
    {
        "name": "Planetary Computer Sentinel-1",
        "provider": "Microsoft PC STAC",
        "url": "https://planetarycomputer.microsoft.com/api/stac/v1/collections/sentinel-1-rtc",
    },
]

_INTEGRATION_CACHE: Dict[str, Any] = {"ts": 0.0, "items": []}
_INTEGRATION_LOCK = threading.Lock()
_CACHE_TTL_SECONDS = 60.0


@router.get("/settings", response_model=AppSettingsResponse)
def get_app_settings(db: Session = Depends(get_db)):
    rows = db.query(AppSetting).all()
    merged = dict(DEFAULT_SETTINGS)
    latest_ts = None
    for row in rows:
        if row.key in DEFAULT_SETTINGS:
            merged[row.key] = row.value
            if row.updated_at and (latest_ts is None or row.updated_at > latest_ts):
                latest_ts = row.updated_at
    return AppSettingsResponse(**merged, updated_at=latest_ts)


@router.put("/settings", response_model=AppSettingsResponse)
def update_app_settings(payload: AppSettingsPayload, db: Session = Depends(get_db)):
    updates = payload.model_dump(exclude_none=True)
    now = datetime.datetime.now(datetime.timezone.utc)
    for k, v in updates.items():
        row = db.query(AppSetting).filter(AppSetting.key == k).first()
        if row:
            row.value = v
            row.updated_at = now
        else:
            db.add(AppSetting(key=k, value=v, updated_at=now))
    db.commit()
    return get_app_settings(db)


async def _ping_one(client: httpx.AsyncClient, entry: Dict[str, str]) -> IntegrationStatusItem:
    started = time.perf_counter()
    checked_at = datetime.datetime.now(datetime.timezone.utc)
    status = "down"
    try:
        resp = await client.get(entry["url"])
        elapsed_ms = int(round((time.perf_counter() - started) * 1000))
        if 200 <= resp.status_code < 300:
            status = "degraded" if elapsed_ms > 2200 else "ok"
        elif 300 <= resp.status_code < 500:
            status = "degraded"
        else:
            status = "down"
    except Exception:
        elapsed_ms = int(round((time.perf_counter() - started) * 1000))
        status = "down"

    return IntegrationStatusItem(
        name=entry["name"],
        provider=entry["provider"],
        status=status,
        latency_ms=max(1, elapsed_ms),
        checked_at=checked_at,
    )


@router.get("/integrations/status", response_model=List[IntegrationStatusItem])
async def get_integrations_status(refresh: bool = Query(False)):
    """Ping upstream EO providers with 3s timeout and 60s cache."""
    now = time.monotonic()
    with _INTEGRATION_LOCK:
        if not refresh and _INTEGRATION_CACHE["items"] and (now - _INTEGRATION_CACHE["ts"]) < _CACHE_TTL_SECONDS:
            return _INTEGRATION_CACHE["items"]

    async with httpx.AsyncClient(timeout=3.0, follow_redirects=True) as client:
        results = await asyncio.gather(*[_ping_one(client, entry) for entry in _INTEGRATIONS])

    with _INTEGRATION_LOCK:
        _INTEGRATION_CACHE["ts"] = time.monotonic()
        _INTEGRATION_CACHE["items"] = results

    return results


@router.get("/integrations/cdse/status")
def get_cdse_integration_status(_admin: User = Depends(require_role("admin"))):
    """Admin-only OAuth2 token test for CDSE. Returns only {configured, ok, message}."""
    return cdse_client.check_connection()


@router.get("/keys", response_model=List[ApiKeyItem])
def list_api_keys(db: Session = Depends(get_db)):
    rows = db.query(ApiKey).order_by(ApiKey.created_at.desc()).all()
    return [
        ApiKeyItem(
            id=r.id,
            label=r.label,
            prefix=r.prefix,
            created_at=r.created_at,
            last_used_at=r.last_used_at,
            revoked=bool(r.revoked),
        )
        for r in rows
    ]


@router.post("/keys", response_model=ApiKeyCreatedResponse)
@limiter.limit("10/minute")
def create_api_key(
    request: Request,
    payload: ApiKeyCreateRequest,
    db: Session = Depends(get_db),
    _auth=Depends(require_api_key),
):
    raw_key = f"sq_live_{secrets.token_urlsafe(24)}"
    key_id = str(uuid.uuid4())
    now = datetime.datetime.now(datetime.timezone.utc)
    record = ApiKey(
        id=key_id,
        label=payload.label.strip(),
        key_hash=hash_api_key(raw_key),
        prefix=raw_key[:12],
        created_at=now,
        revoked=0,
    )
    db.add(record)
    db.commit()
    write_audit_log(db, request, "api_key_create", f"keys/{key_id}", f"label={record.label}")
    return ApiKeyCreatedResponse(
        id=key_id,
        label=record.label,
        prefix=record.prefix,
        api_key=raw_key,
        created_at=now,
    )


@router.delete("/keys/{key_id}")
def revoke_api_key(
    request: Request,
    key_id: str,
    db: Session = Depends(get_db),
    _auth=Depends(require_api_key),
):
    record = db.query(ApiKey).filter(ApiKey.id == key_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="API key not found.")
    record.revoked = 1
    db.commit()
    write_audit_log(db, request, "api_key_delete", f"keys/{key_id}", f"prefix={record.prefix}")
    return {"status": "revoked", "id": key_id}
