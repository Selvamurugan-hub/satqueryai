import asyncio
import datetime
import logging
import threading
import uuid
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from backend.app.api.helpers import asset_to_metadata
from backend.app.core.config import settings
from backend.app.core.database import SessionLocal, get_db
from backend.app.core.limiter import limiter
from backend.app.models.analysis import ImageAsset
from backend.app.schemas.analysis import (
    StacImportRequest,
    StacImportResponse,
    StacJobStatusResponse,
    StacSceneItem,
    StacSearchRequest,
    StacSearchResponse,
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
    validate_collection,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/stac", tags=["STAC"])

_JOBS: Dict[str, Dict[str, Any]] = {}
_JOBS_LOCK = threading.Lock()


def _parse_item_datetime(item: Any) -> Optional[datetime.datetime]:
    dt = getattr(item, "datetime", None) or getattr(item, "properties", {}).get("datetime")
    if isinstance(dt, datetime.datetime):
        return dt if dt.tzinfo else dt.replace(tzinfo=datetime.timezone.utc)
    if isinstance(dt, str):
        try:
            parsed = datetime.datetime.fromisoformat(dt.replace("Z", "+00:00"))
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=datetime.timezone.utc)
        except Exception:
            return None
    return None


def _execute_import_sync(
    job_id: str,
    asset_id: str,
    item_id: str,
    collection: str,
    clean_bbox: list[float],
    target_bands: Optional[list[str]],
) -> None:
    db = SessionLocal()
    try:
        existing = db.query(ImageAsset).filter(ImageAsset.id == asset_id).first()
        if (
            existing
            and existing.file_path
            and Path(existing.file_path).exists()
            and existing.raster_path
            and Path(existing.raster_path).exists()
        ):
            with _JOBS_LOCK:
                _JOBS[job_id] = {"status": "completed", "asset_id": existing.id, "error": None}
            return

        item = fetch_item_by_id(item_id, collection)
        raster_path = settings.STAC_RASTERS_DIR / f"{asset_id}.tif"
        preview_path = settings.UPLOADS_DIR / f"{asset_id}.png"

        raster_meta = fetch_aoi_window(
            item=item,
            bbox=clean_bbox,
            bands=target_bands,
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
        acquired_at = _parse_item_datetime(item)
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
        else:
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

        with _JOBS_LOCK:
            _JOBS[job_id] = {"status": "completed", "asset_id": asset_id, "error": None}
    except (StacValidationError, NoScenesFoundError, StacUpstreamError) as exc:
        with _JOBS_LOCK:
            _JOBS[job_id] = {
                "status": "failed",
                "asset_id": None,
                "error": str(exc),
                "status_code": 422 if isinstance(exc, StacValidationError) else (404 if isinstance(exc, NoScenesFoundError) else 502),
            }
    except Exception:
        logger.exception("Unexpected error during STAC import job_id=%s item_id=%s", job_id, item_id)
        with _JOBS_LOCK:
            _JOBS[job_id] = {
                "status": "failed",
                "asset_id": None,
                "error": "Failed to import STAC scene.",
                "status_code": 502,
            }
    finally:
        db.close()


@router.post("/search", response_model=StacSearchResponse)
@limiter.limit("20/minute")
def stac_search(request: Request, payload: StacSearchRequest):
    """Search near-real-time Sentinel-2 L2A (Earth Search) or Sentinel-1 RTC (Planetary Computer)."""
    try:
        scenes, cached = search_scenes(
            bbox=payload.bbox,
            start=payload.start,
            end=payload.end,
            collection=payload.collection,
            cloud_max=payload.cloud_max,
            limit=payload.limit,
        )
        return StacSearchResponse(
            scenes=[StacSceneItem(**s) for s in scenes],
            collection=payload.collection,
            cached=cached,
        )
    except StacValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except NoScenesFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except StacUpstreamError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    except Exception:
        logger.exception("Unhandled error in /api/stac/search")
        raise HTTPException(status_code=502, detail="STAC search failed due to an upstream error.")


@router.post("/import", response_model=StacImportResponse)
@limiter.limit("20/minute")
async def stac_import(
    request: Request,
    payload: StacImportRequest,
    db: Session = Depends(get_db),
):
    """Download only the AOI window from a STAC COG item and save it as a SatQuery ImageAsset."""
    try:
        collection = validate_collection(payload.collection)
        clean_bbox = validate_bbox(payload.bbox)
    except StacValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    default_bands = S2_DEFAULT_BANDS if collection == S2_COLLECTION else S1_DEFAULT_BANDS
    effective_bands = payload.bands if payload.bands else default_bands
    norm_bands = ",".join(sorted(effective_bands))
    norm_bbox = ",".join(f"{c:.5f}" for c in clean_bbox)
    asset_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"{collection}|{payload.item_id}|{norm_bbox}|{norm_bands}"))

    # Idempotency check
    existing = db.query(ImageAsset).filter(ImageAsset.id == asset_id).first()
    if (
        existing
        and existing.file_path
        and Path(existing.file_path).exists()
        and existing.raster_path
        and Path(existing.raster_path).exists()
    ):
        return StacImportResponse(
            status="completed",
            job_id=f"cached-{asset_id[:8]}",
            image=asset_to_metadata(existing),
            message="Existing STAC scene window reused (idempotent).",
        )

    job_id = str(uuid.uuid4())
    with _JOBS_LOCK:
        _JOBS[job_id] = {"status": "processing", "asset_id": None, "error": None}

    task = asyncio.create_task(
        asyncio.to_thread(
            _execute_import_sync,
            job_id,
            asset_id,
            payload.item_id,
            collection,
            clean_bbox,
            effective_bands,
        )
    )

    try:
        await asyncio.wait_for(asyncio.shield(task), timeout=5.0)
    except asyncio.TimeoutError:
        return JSONResponse(
            status_code=202,
            content=StacImportResponse(
                status="processing",
                job_id=job_id,
                image=None,
                message="STAC window import is running in the background. Poll /api/stac/jobs/{job_id}.",
            ).model_dump(mode="json"),
        )

    with _JOBS_LOCK:
        job_info = dict(_JOBS.get(job_id, {}))

    if job_info.get("status") == "failed":
        raise HTTPException(
            status_code=job_info.get("status_code", 502),
            detail=job_info.get("error") or "STAC import failed.",
        )

    db.expire_all()
    asset = db.query(ImageAsset).filter(ImageAsset.id == asset_id).first()
    if not asset:
        raise HTTPException(status_code=502, detail="STAC import finished without creating an asset.")

    return StacImportResponse(
        status="completed",
        job_id=job_id,
        image=asset_to_metadata(asset),
        message="Near-real-time satellite AOI window imported successfully.",
    )


@router.get("/jobs/{job_id}", response_model=StacJobStatusResponse)
def get_stac_job_status(job_id: str, db: Session = Depends(get_db)):
    """Check status of a background STAC AOI window import job."""
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="STAC import job not found.")

    image_meta = None
    if job.get("status") == "completed" and job.get("asset_id"):
        asset = db.query(ImageAsset).filter(ImageAsset.id == job["asset_id"]).first()
        if asset:
            image_meta = asset_to_metadata(asset)

    return StacJobStatusResponse(
        job_id=job_id,
        status=job["status"],
        image=image_meta,
        error=job.get("error"),
    )
