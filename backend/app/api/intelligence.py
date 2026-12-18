import datetime
import logging
import uuid
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from backend.app.agents.controller import agent_controller
from backend.app.api.helpers import asset_to_metadata
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.limiter import limiter
from backend.app.core.security import get_optional_current_user, require_api_key
from backend.app.models.analysis import AnalysisRecord, ImageAsset, User
from backend.app.schemas.analysis import (
    AnalysisResponse,
    BoundingBox,
    CrossSensorRequest,
    ExecutionSummary,
    VisualEvidenceItem,
)
from backend.app.services.stac_service import (
    NoScenesFoundError,
    S1_COLLECTION,
    S1_DEFAULT_BANDS,
    S2_COLLECTION,
    S2_DEFAULT_BANDS,
    StacUpstreamError,
    StacValidationError,
    build_preview_png,
    fetch_aoi_window,
    fetch_item_by_id,
    search_scenes,
    validate_bbox,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/intelligence", tags=["Cross-Sensor Intelligence"])


def _parse_dt(val: Optional[str]) -> Optional[datetime.datetime]:
    if not val:
        return None
    try:
        dt = datetime.datetime.fromisoformat(str(val).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=datetime.timezone.utc)
    except Exception:
        return None


def _idempotent_stac_import(
    db: Session,
    item_id: str,
    collection: str,
    clean_bbox: list[float],
    bands: list[str],
) -> ImageAsset:
    norm_bands = ",".join(sorted(bands))
    norm_bbox = ",".join(f"{c:.5f}" for c in clean_bbox)
    asset_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"{collection}|{item_id}|{norm_bbox}|{norm_bands}"))

    existing = db.query(ImageAsset).filter(ImageAsset.id == asset_id).first()
    if (
        existing
        and existing.file_path
        and Path(existing.file_path).exists()
        and existing.raster_path
        and Path(existing.raster_path).exists()
    ):
        return existing

    item = fetch_item_by_id(item_id, collection)
    raster_path = settings.STAC_RASTERS_DIR / f"{asset_id}.tif"
    preview_path = settings.UPLOADS_DIR / f"{asset_id}.png"

    raster_meta = fetch_aoi_window(
        item=item,
        bbox=clean_bbox,
        bands=bands,
        output_geotiff_path=raster_path,
        collection=collection,
    )
    build_preview_png(
        raster_path=raster_path,
        preview_png_path=preview_path,
        collection=collection,
        band_names=raster_meta["band_names"],
    )

    cloud_cover = item.properties.get("eo:cloud_cover")
    dt_val = getattr(item, "datetime", None) or item.properties.get("datetime")
    acquired_at = dt_val if isinstance(dt_val, datetime.datetime) else _parse_dt(dt_val)
    if acquired_at and not acquired_at.tzinfo:
        acquired_at = acquired_at.replace(tzinfo=datetime.timezone.utc)

    modality = "SAR" if collection == S1_COLLECTION else "MULTISPECTRAL"
    file_size = preview_path.stat().st_size

    if existing:
        existing.file_path = str(preview_path)
        existing.raster_path = str(raster_path)
        existing.width = raster_meta["width"]
        existing.height = raster_meta["height"]
        existing.channels = raster_meta["channels"]
        existing.file_size_bytes = file_size
        existing.crs = raster_meta["crs"]
        existing.bounds = raster_meta["bounds"]
        existing.band_names = raster_meta["band_names"]
        existing.gsd_m = raster_meta["gsd_m"]
        existing.acquired_at = acquired_at
        existing.cloud_cover = float(cloud_cover) if cloud_cover is not None else None
        db.commit()
        db.refresh(existing)
        return existing

    asset = ImageAsset(
        id=asset_id,
        original_filename=f"{collection}_{item_id}.tif",
        file_path=str(preview_path),
        file_type="GEOTIFF",
        file_size_bytes=file_size,
        width=raster_meta["width"],
        height=raster_meta["height"],
        channels=raster_meta["channels"],
        modality=modality,
        source="stac",
        raster_path=str(raster_path),
        crs=raster_meta["crs"],
        bounds=raster_meta["bounds"],
        band_names=raster_meta["band_names"],
        gsd_m=raster_meta["gsd_m"],
        acquired_at=acquired_at,
        cloud_cover=float(cloud_cover) if cloud_cover is not None else None,
        stac_item_id=item_id,
        stac_collection=collection,
    )
    db.add(asset)
    db.commit()
    db.refresh(asset)
    return asset


@router.post("/cross-sensor", response_model=AnalysisResponse)
@limiter.limit("20/minute")
def run_cross_sensor_intelligence(
    request: Request,
    payload: CrossSensorRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
    _auth=Depends(require_api_key),
):
    """Pair least-cloudy Sentinel-2 L2A with nearest Sentinel-1 RTC within max_gap_days and fuse."""
    try:
        clean_bbox = validate_bbox(payload.bbox)
        target_d = datetime.date.fromisoformat(payload.target_date[:10])
    except StacValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception:
        raise HTTPException(status_code=422, detail="target_date must be a valid YYYY-MM-DD date.")

    today_utc = datetime.datetime.now(datetime.timezone.utc).date()
    if target_d > today_utc:
        raise HTTPException(status_code=422, detail="target_date cannot be in the future.")

    start_d = target_d - datetime.timedelta(days=payload.max_gap_days)
    end_d = min(today_utc, target_d + datetime.timedelta(days=payload.max_gap_days))

    # 1. Pick least-cloudy Sentinel-2 L2A scene near target_date
    try:
        s2_scenes, _ = search_scenes(
            bbox=clean_bbox,
            start=start_d.isoformat(),
            end=end_d.isoformat(),
            collection=S2_COLLECTION,
            cloud_max=payload.cloud_max,
            limit=15,
        )
    except NoScenesFoundError:
        raise HTTPException(
            status_code=404,
            detail=(
                f"Missing Sentinel-2 optical scene within ±{payload.max_gap_days} days of {target_d.isoformat()} "
                f"with cloud_max={payload.cloud_max}%. Try raising cloud_max or widening max_gap_days."
            ),
        )
    except StacUpstreamError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    s2_choice = min(
        s2_scenes,
        key=lambda s: (
            s.get("cloud_cover") if s.get("cloud_cover") is not None else 100.0,
            abs(((_parse_dt(s.get("datetime")) or datetime.datetime.combine(target_d, datetime.time.min, tzinfo=datetime.timezone.utc)).date() - target_d).days),
        ),
    )
    s2_dt = _parse_dt(s2_choice.get("datetime")) or datetime.datetime.combine(
        target_d, datetime.time.min, tzinfo=datetime.timezone.utc
    )

    # 2. Pick nearest Sentinel-1 RTC scene within max_gap_days of the S2 acquisition
    s1_start = s2_dt.date() - datetime.timedelta(days=payload.max_gap_days)
    s1_end = min(today_utc, s2_dt.date() + datetime.timedelta(days=payload.max_gap_days))

    try:
        s1_scenes, _ = search_scenes(
            bbox=clean_bbox,
            start=s1_start.isoformat(),
            end=s1_end.isoformat(),
            collection=S1_COLLECTION,
            cloud_max=100.0,
            limit=15,
        )
    except NoScenesFoundError:
        raise HTTPException(
            status_code=404,
            detail=(
                f"Missing Sentinel-1 SAR scene within ±{payload.max_gap_days} days of Sentinel-2 scene "
                f"{s2_choice['item_id']} ({s2_dt.date().isoformat()}). Try widening max_gap_days."
            ),
        )
    except StacUpstreamError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    s1_with_gap = []
    for s1 in s1_scenes:
        s1_dt = _parse_dt(s1.get("datetime"))
        if not s1_dt:
            continue
        gap_sec = abs((s1_dt - s2_dt).total_seconds())
        if gap_sec <= payload.max_gap_days * 86400.0:
            s1_with_gap.append((gap_sec, s1_dt, s1))

    if not s1_with_gap:
        raise HTTPException(
            status_code=404,
            detail=(
                f"Missing Sentinel-1 SAR scene within ±{payload.max_gap_days} days of Sentinel-2 scene "
                f"{s2_choice['item_id']} ({s2_dt.date().isoformat()}). Try widening max_gap_days."
            ),
        )

    s1_with_gap.sort(key=lambda t: t[0])
    gap_sec, s1_dt, s1_choice = s1_with_gap[0]
    gap_days = round(gap_sec / 86400.0, 2)

    # 3. Import both via stac_service (idempotent)
    try:
        s2_asset = _idempotent_stac_import(db, s2_choice["item_id"], S2_COLLECTION, clean_bbox, S2_DEFAULT_BANDS)
        s1_asset = _idempotent_stac_import(db, s1_choice["item_id"], S1_COLLECTION, clean_bbox, S1_DEFAULT_BANDS)
    except StacValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except NoScenesFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except StacUpstreamError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    # 4. Run CrossSensorAnalyzer
    query_str = f"Cross-Sensor Optical + SAR fusion around {target_d.isoformat()} (gap {gap_days}d)"
    raw_result = agent_controller.process_query(
        query=query_str,
        primary_image_path=s2_asset.file_path,
        secondary_image_path=s1_asset.file_path,
        secondary_modality="SAR",
        task_override="CROSS_SENSOR",
        parameters={
            "gap_days": gap_days,
            "max_gap_days": payload.max_gap_days,
            "optical_cloud_pct": s2_choice.get("cloud_cover"),
            "s2_item_id": s2_asset.stac_item_id,
            "s1_item_id": s1_asset.stac_item_id,
            "s2_acquired_at": s2_dt.isoformat(),
            "s1_acquired_at": s1_dt.isoformat(),
        },
        primary_raster_path=s2_asset.raster_path,
        primary_band_names=s2_asset.band_names,
        secondary_raster_path=s1_asset.raster_path,
        secondary_band_names=s1_asset.band_names,
    )

    analysis_id = str(uuid.uuid4())
    now = datetime.datetime.now(datetime.timezone.utc)
    record = AnalysisRecord(
        id=analysis_id,
        user_id=current_user.id if current_user else None,
        task_type="CROSS_SENSOR",
        user_query=query_str,
        primary_image_id=s2_asset.id,
        secondary_image_id=s1_asset.id,
        status="COMPLETED",
        summary_text=raw_result["natural_language_answer"],
        findings=raw_result["key_findings"],
        confidence=raw_result.get("confidence"),
        confidence_rationale=raw_result.get("confidence_rationale"),
        is_baseline=1 if raw_result.get("is_baseline", True) else 0,
        visual_evidence=raw_result.get("visual_evidences", []),
        execution_summary=raw_result.get("execution_summary", {}),
        statistics=raw_result.get("statistics", {}),
        provenance=raw_result.get("provenance", {}),
        created_at=now,
    )
    db.add(record)
    db.commit()

    return AnalysisResponse(
        id=analysis_id,
        task_type="CROSS_SENSOR",
        user_query=query_str,
        natural_language_answer=raw_result["natural_language_answer"],
        confidence=raw_result.get("confidence"),
        confidence_label=raw_result.get("confidence_label", "Computed Score"),
        confidence_rationale=raw_result.get("confidence_rationale", ""),
        is_baseline=raw_result.get("is_baseline", True),
        key_findings=raw_result.get("key_findings", []),
        visual_evidences=[VisualEvidenceItem(**ev) for ev in raw_result.get("visual_evidences", [])],
        bounding_boxes=[BoundingBox(**b) for b in raw_result.get("bounding_boxes", [])] or None,
        statistics=raw_result.get("statistics", {}),
        provenance=raw_result.get("provenance", {}),
        execution_summary=ExecutionSummary(**raw_result["execution_summary"]),
        primary_image=asset_to_metadata(s2_asset),
        secondary_image=asset_to_metadata(s1_asset),
        report_url=f"/api/analyses/{analysis_id}/report",
        created_at=now,
    )
