import io
import json
import logging
import os
import uuid
import datetime
from pathlib import Path
from typing import List, Optional
from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException, Query, Request
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session
import cv2
import numpy as np
import rasterio
from rasterio.warp import transform_bounds
from PIL import Image

from backend.app.core.audit import write_audit_log
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.limiter import limiter
from backend.app.core.security import require_api_key, require_role

Image.MAX_IMAGE_PIXELS = 25_000_000
logger = logging.getLogger(__name__)
from backend.app.models.analysis import ImageAsset, AnalysisRecord, User
from backend.app.schemas.analysis import (
    UploadResponse, ImageMetadata, AnalysisRequest, AnalysisResponse,
    HistoryItem, DashboardStats, VisualEvidenceItem, BoundingBox, ExecutionSummary
)
from backend.app.api.helpers import asset_to_metadata
from backend.app.agents.controller import agent_controller
from backend.app.services.pdf_report import generate_pdf_report
from backend.app.utils.geo import get_pixel_area_m2, pixels_to_hectares
from backend.app.utils.sample_generator import generate_sample_datasets

router = APIRouter()

def _stretch_uint8(band: np.ndarray) -> np.ndarray:
    arr = band.astype(np.float32)
    finite = np.isfinite(arr)
    if not np.any(finite):
        return np.zeros(arr.shape, dtype=np.uint8)
    lo, hi = np.percentile(arr[finite], [2, 98])
    if hi <= lo:
        hi = lo + 1.0
    norm = np.clip((arr - lo) / (hi - lo), 0.0, 1.0)
    return (norm * 255.0).astype(np.uint8)


def _save_and_inspect_image(file_bytes: bytes, original_filename: str, modality: str = "OPTICAL", db: Session = None) -> ImageAsset:
    ext = Path(original_filename).suffix.lower()
    if ext not in settings.ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext}'. Allowed: {', '.join(settings.ALLOWED_EXTENSIONS)}"
        )

    if len(file_bytes) > settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024:
        raise HTTPException(
            status_code=400,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB}MB."
        )

    asset_id = str(uuid.uuid4())
    safe_filename = f"{asset_id}{ext}"
    file_path = settings.UPLOADS_DIR / safe_filename

    with open(file_path, "wb") as f:
        f.write(file_bytes)

    # Inspect image with OpenCV / PIL first
    w, h, channels = 0, 0, 3
    preview_path = file_path
    raster_path = None
    crs_str = None
    bounds_4326 = None
    band_names = None
    gsd_m = None

    try:
        img = cv2.imread(str(file_path), cv2.IMREAD_UNCHANGED)
        if img is not None:
            h, w = img.shape[:2]
            channels = 1 if len(img.shape) == 2 else img.shape[2]
        else:
            with Image.open(file_path) as pil_img:
                w, h = pil_img.size
                channels = len(pil_img.getbands())
    except Exception:
        w, h = 0, 0

    # Fallback to rasterio for multi-band / uint16 / float32 GeoTIFFs or when cv2/PIL failed
    if ext in (".tif", ".tiff") or w == 0 or h == 0:
        try:
            with rasterio.open(str(file_path)) as src:
                rw, rh, rcount = src.width, src.height, src.count
                if rw <= 0 or rh <= 0 or rcount <= 0:
                    raise ValueError("Empty raster dimensions")

                if w == 0 or h == 0:
                    w, h, channels = rw, rh, rcount
                    arr = src.read()
                    if rcount >= 4:
                        # Standard Sentinel-2 order (blue, green, red, nir, ...)
                        rgb = np.stack([_stretch_uint8(arr[2]), _stretch_uint8(arr[1]), _stretch_uint8(arr[0])], axis=-1)
                    elif rcount >= 3:
                        rgb = np.stack([_stretch_uint8(arr[0]), _stretch_uint8(arr[1]), _stretch_uint8(arr[2])], axis=-1)
                    else:
                        gray = _stretch_uint8(arr[0])
                        rgb = np.stack([gray, gray, gray], axis=-1)

                    preview_path = settings.UPLOADS_DIR / f"{asset_id}_preview.png"
                    cv2.imwrite(str(preview_path), cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))
                    raster_path = str(file_path)
                elif ext in (".tif", ".tiff"):
                    raster_path = str(file_path)

                if src.crs:
                    crs_str = str(src.crs)
                    b = transform_bounds(src.crs, "EPSG:4326", *src.bounds, densify_pts=21)
                    bounds_4326 = [round(float(v), 6) for v in b]
                    if not src.crs.is_geographic:
                        gsd_m = round(float(abs(src.transform.a)), 2)

                desc = [str(d).lower().strip() for d in (src.descriptions or []) if d]
                if len(desc) == rcount:
                    band_names = desc
                elif rcount == 5:
                    band_names = ["blue", "green", "red", "nir", "scl"]
                elif rcount == 7:
                    band_names = ["blue", "green", "red", "nir", "swir16", "swir22", "scl"]
                elif rcount >= 4:
                    band_names = ["blue", "green", "red", "nir"] + [f"band{i}" for i in range(5, rcount + 1)]
        except Exception as exc:
            if w == 0 or h == 0:
                if file_path.exists():
                    file_path.unlink(missing_ok=True)
                raise HTTPException(
                    status_code=422,
                    detail="Unable to decode uploaded image or GeoTIFF file."
                ) from exc

    if w <= 0 or h <= 0:
        if file_path.exists():
            file_path.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail="Uploaded image has invalid dimensions.")

    asset = ImageAsset(
        id=asset_id,
        original_filename=original_filename,
        file_path=str(preview_path),
        raster_path=raster_path,
        crs=crs_str,
        bounds=bounds_4326,
        band_names=band_names,
        gsd_m=gsd_m,
        file_type=ext.replace(".", "").upper(),
        file_size_bytes=len(file_bytes),
        width=w,
        height=h,
        channels=channels,
        modality=modality.upper(),
        source="upload",
    )
    if db:
        db.add(asset)
        db.commit()
        db.refresh(asset)
    return asset

@router.post("/upload", response_model=UploadResponse)
@limiter.limit(lambda: settings.RATE_LIMIT_UPLOAD)
async def upload_image(
    request: Request,
    file: UploadFile = File(...),
    modality: str = Form("OPTICAL"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("analyst", "admin")),
):
    """Upload a satellite/remote sensing image (Optical, SAR, Multispectral)."""
    if not file.filename or not file.filename.strip():
        raise HTTPException(status_code=400, detail="Uploaded file must have a valid filename.")

    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    chunks = []
    total_size = 0
    while True:
        chunk = await file.read(65536)
        if not chunk:
            break
        total_size += len(chunk)
        if total_size > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
            )
        chunks.append(chunk)
    content = b"".join(chunks)

    # Verify real image content with PIL or rasterio (not extension only)
    verified = False
    try:
        with Image.open(io.BytesIO(content)) as pil_img:
            pil_img.verify()
        verified = True
    except Exception:
        try:
            with rasterio.MemoryFile(content) as memfile:
                with memfile.open() as src:
                    _ = src.width, src.height
            verified = True
        except Exception:
            verified = False

    if not verified:
        raise HTTPException(status_code=422, detail="Invalid or corrupted image file.")

    try:
        asset = _save_and_inspect_image(content, file.filename, modality, db)
        write_audit_log(db, request, "upload", f"assets/{asset.id}", f"modality={asset.modality}", user=current_user)
        return UploadResponse(
            image=asset_to_metadata(asset),
            message="Satellite image uploaded and profiled successfully."
        )
    except HTTPException:
        raise
    except Exception:
        ref_id = str(uuid.uuid4())[:8]
        logger.exception("Upload processing failed reference_id=%s", ref_id)
        raise HTTPException(status_code=500, detail=f"Failed to process upload (ref: {ref_id}).")

@router.get("/samples")
def get_sample_presets():
    """Retrieve pre-generated satellite demonstration datasets."""
    samples = generate_sample_datasets()
    return {
        "presets": [
            {
                "key": "urban_expansion",
                "title": samples["urban_expansion"]["title"],
                "task": samples["urban_expansion"]["task"],
                "description": "Bi-temporal Landsat/Sentinel-2 simulation showing 4-year industrial and infrastructure development.",
                "sample_query": samples["urban_expansion"]["sample_query"],
                "requires_secondary": True,
                "badge": "Change Detection"
            },
            {
                "key": "agriculture_canopy",
                "title": samples["agriculture_canopy"]["title"],
                "task": samples["agriculture_canopy"]["task"],
                "description": "Multispectral agricultural parcels with circular irrigation pivot and vegetation indices.",
                "sample_query": samples["agriculture_canopy"]["sample_query"],
                "requires_secondary": False,
                "badge": "Spectral & NDVI"
            },
            {
                "key": "coastal_harbor_sar",
                "title": samples["coastal_harbor_sar"]["title"],
                "task": samples["coastal_harbor_sar"]["task"],
                "description": "Optical high-resolution harbor paired with SAR microwave radar backscatter for ship detection.",
                "sample_query": samples["coastal_harbor_sar"]["sample_query"],
                "requires_secondary": True,
                "badge": "Optical + SAR"
            },
            {
                "key": "deforestation",
                "title": samples["deforestation"]["title"],
                "task": samples["deforestation"]["task"],
                "description": "Rainforest canopy monitoring identifying fishbone logging tracks and forest clearings.",
                "sample_query": samples["deforestation"]["sample_query"],
                "requires_secondary": True,
                "badge": "Deforestation"
            },
            {
                "key": "disaster_flood",
                "title": samples["disaster_flood"]["title"],
                "task": samples["disaster_flood"]["task"],
                "description": "Post-monsoon flood inundation mapping across agricultural river basins.",
                "sample_query": samples["disaster_flood"]["sample_query"],
                "requires_secondary": True,
                "badge": "Disaster Response"
            },
            {
                "key": "custom",
                "title": "Custom Analysis",
                "task": "GENERAL_IMAGE_ANALYSIS",
                "description": "Upload your own GeoTIFF or high-resolution rasters for arbitrary vision-language querying.",
                "sample_query": "Analyze this satellite scene and summarize key land features.",
                "requires_secondary": False,
                "badge": "Custom Upload"
            }
        ]
    }

@router.post("/samples/load/{sample_key}")
def load_sample_dataset(
    sample_key: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("analyst", "admin")),
):
    """Load sample preset into database assets and return their asset IDs."""
    if sample_key == "custom":
        return {
            "sample_key": "custom",
            "sample_query": "Analyze this satellite scene and summarize key land features.",
            "task": "GENERAL_IMAGE_ANALYSIS",
            "primary_image": None,
            "secondary_image": None
        }

    samples = generate_sample_datasets()
    if sample_key not in samples:
        raise HTTPException(status_code=404, detail=f"Sample '{sample_key}' not found.")

    preset = samples[sample_key]
    primary_asset = None
    secondary_asset = None

    if sample_key == "urban_expansion":
        with open(preset["before"], "rb") as f:
            primary_asset = _save_and_inspect_image(f.read(), "urban_expansion_2020_before.png", "OPTICAL", db)
        with open(preset["after"], "rb") as f:
            secondary_asset = _save_and_inspect_image(f.read(), "urban_expansion_2024_after.png", "OPTICAL", db)

    elif sample_key == "agriculture_canopy":
        with open(preset["primary"], "rb") as f:
            primary_asset = _save_and_inspect_image(f.read(), "agriculture_canopy_sentinel2.png", "MULTISPECTRAL", db)

    elif sample_key == "coastal_harbor_sar":
        with open(preset["optical"], "rb") as f:
            primary_asset = _save_and_inspect_image(f.read(), "harbor_optical_rgb.png", "OPTICAL", db)
        with open(preset["sar"], "rb") as f:
            secondary_asset = _save_and_inspect_image(f.read(), "harbor_sar_sentinel1_backscatter.png", "SAR", db)

    elif sample_key == "deforestation":
        with open(preset["before"], "rb") as f:
            primary_asset = _save_and_inspect_image(f.read(), "rainforest_pristine_2021_t1.png", "OPTICAL", db)
        with open(preset["after"], "rb") as f:
            secondary_asset = _save_and_inspect_image(f.read(), "rainforest_logging_2024_t2.png", "OPTICAL", db)

    elif sample_key == "disaster_flood":
        with open(preset["before"], "rb") as f:
            primary_asset = _save_and_inspect_image(f.read(), "river_basin_pre_flood_t1.png", "OPTICAL", db)
        with open(preset["after"], "rb") as f:
            secondary_asset = _save_and_inspect_image(f.read(), "river_basin_inundated_t2.png", "OPTICAL", db)

    return {
        "sample_key": sample_key,
        "sample_query": preset["sample_query"],
        "task": preset["task"],
        "primary_image": ImageMetadata(
            id=primary_asset.id,
            filename=primary_asset.original_filename,
            width=primary_asset.width or 0,
            height=primary_asset.height or 0,
            channels=primary_asset.channels or 3,
            file_size_bytes=primary_asset.file_size_bytes,
            modality=primary_asset.modality,
            url=f"/static/uploads/{Path(primary_asset.file_path).name}"
        ) if primary_asset else None,
        "secondary_image": ImageMetadata(
            id=secondary_asset.id,
            filename=secondary_asset.original_filename,
            width=secondary_asset.width or 0,
            height=secondary_asset.height or 0,
            channels=secondary_asset.channels or 3,
            file_size_bytes=secondary_asset.file_size_bytes,
            modality=secondary_asset.modality,
            url=f"/static/uploads/{Path(secondary_asset.file_path).name}"
        ) if secondary_asset else None
    }

@router.get("/assets/{asset_id}", response_model=ImageMetadata)
def get_image_asset(
    asset_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("analyst", "admin")),
):
    """Retrieve metadata for a single uploaded, sample, or STAC-imported image asset."""
    asset = db.query(ImageAsset).filter(ImageAsset.id == asset_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Image asset not found.")
    return asset_to_metadata(asset)


@router.post("/analyze", response_model=AnalysisResponse)
@limiter.limit(lambda: settings.RATE_LIMIT_ANALYZE)
def analyze_satellite_query(
    request: Request,
    payload: AnalysisRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("analyst", "admin")),
):
    """
    Central AI Agent Vision-Language Remote Sensing Query Endpoint.
    Routes natural language query + satellite raster(s) through Agent Controller.
    """
    primary_asset = db.query(ImageAsset).filter(ImageAsset.id == payload.primary_image_id).first()
    if not primary_asset:
        raise HTTPException(status_code=404, detail="Primary image asset not found.")

    secondary_asset = None
    if payload.secondary_image_id:
        secondary_asset = db.query(ImageAsset).filter(ImageAsset.id == payload.secondary_image_id).first()
        if not secondary_asset:
            raise HTTPException(status_code=404, detail="Secondary image asset not found.")

    try:
        raw_result = agent_controller.process_query(
            query=payload.query,
            primary_image_path=primary_asset.file_path,
            secondary_image_path=secondary_asset.file_path if secondary_asset else None,
            secondary_modality=secondary_asset.modality if secondary_asset else None,
            task_override=payload.task_override,
            parameters=payload.parameters,
            primary_raster_path=primary_asset.raster_path,
            primary_band_names=primary_asset.band_names,
            secondary_raster_path=secondary_asset.raster_path if secondary_asset else None,
            secondary_band_names=secondary_asset.band_names if secondary_asset else None,
            primary_gsd_m=primary_asset.gsd_m,
        )

        analysis_id = str(uuid.uuid4())
        
        record = AnalysisRecord(
            id=analysis_id,
            user_id=current_user.id,
            task_type=raw_result["task_type"],
            user_query=payload.query,
            primary_image_id=primary_asset.id,
            secondary_image_id=secondary_asset.id if secondary_asset else None,
            status="COMPLETED",
            summary_text=raw_result["natural_language_answer"],
            findings=raw_result["key_findings"],
            confidence=raw_result.get("confidence"),
            confidence_rationale=raw_result.get("confidence_rationale"),
            is_baseline=1 if raw_result.get("is_baseline", True) else 0,
            visual_evidence=raw_result.get("visual_evidences", []),
            bounding_boxes=raw_result.get("bounding_boxes", []),
            execution_summary=raw_result.get("execution_summary", {}),
            statistics=raw_result.get("statistics", {}),
            provenance=raw_result.get("provenance", {}),
        )
        db.add(record)
        db.commit()
        write_audit_log(db, request, "analyze", f"analyses/{analysis_id}", f"task={raw_result['task_type']}", user=current_user)

        visual_items = [
            VisualEvidenceItem(**ev) for ev in raw_result.get("visual_evidences", [])
        ]
        
        bboxes = [
            BoundingBox(**b) for b in raw_result.get("bounding_boxes", [])
        ] if raw_result.get("bounding_boxes") else None

        exec_summary = ExecutionSummary(**raw_result["execution_summary"])

        return AnalysisResponse(
            id=analysis_id,
            task_type=raw_result["task_type"],
            user_query=payload.query,
            natural_language_answer=raw_result["natural_language_answer"],
            confidence=raw_result.get("confidence"),
            confidence_label=raw_result.get("confidence_label", "Baseline Metric"),
            confidence_rationale=raw_result.get("confidence_rationale", "Mathematical signal calculation"),
            is_baseline=raw_result.get("is_baseline", True),
            key_findings=raw_result.get("key_findings", []),
            visual_evidences=visual_items,
            bounding_boxes=bboxes,
            statistics=raw_result.get("statistics", {}),
            provenance=raw_result.get("provenance", {}),
            execution_summary=exec_summary,
            primary_image=asset_to_metadata(primary_asset),
            secondary_image=asset_to_metadata(secondary_asset) if secondary_asset else None,
            report_url=f"/api/analyses/{analysis_id}/report",
            created_at=datetime.datetime.now(datetime.timezone.utc)
        )
    except HTTPException:
        raise
    except Exception:
        ref_id = str(uuid.uuid4())[:8]
        logger.exception("Analysis pipeline failed reference_id=%s", ref_id)
        raise HTTPException(status_code=500, detail=f"Analysis pipeline error (ref: {ref_id}).")

@router.get("/analyses", response_model=List[HistoryItem])
def list_analyses(
    limit: int = Query(50, ge=1, le=200),
    task_type: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("analyst", "admin")),
):
    """Retrieve historical satellite analyses."""
    query = db.query(AnalysisRecord)
    if current_user.role != "admin":
        query = query.filter(AnalysisRecord.user_id == current_user.id)
    if task_type:
        query = query.filter(AnalysisRecord.task_type == task_type)
    
    records = query.order_by(AnalysisRecord.created_at.desc()).limit(limit).all()
    
    items = []
    for r in records:
        primary = db.query(ImageAsset).filter(ImageAsset.id == r.primary_image_id).first()
        exec_s = r.execution_summary or {}
        items.append(HistoryItem(
            id=r.id,
            task_type=r.task_type,
            user_query=r.user_query,
            natural_language_answer=r.summary_text,
            confidence=r.confidence,
            is_baseline=bool(r.is_baseline),
            created_at=r.created_at,
            execution_time_seconds=exec_s.get("execution_time_seconds", 0.0),
            primary_image_id=r.primary_image_id,
            primary_image_filename=primary.original_filename if primary else "raster.png"
        ))
    return items

@router.get("/analyses/{analysis_id}", response_model=AnalysisResponse)
def get_analysis_detail(
    analysis_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("analyst", "admin")),
):
    """Retrieve complete analysis detail including visual evidences and bounding boxes."""
    record = db.query(AnalysisRecord).filter(AnalysisRecord.id == analysis_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    if current_user.role != "admin" and record.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied to this analysis record.")

    primary_asset = db.query(ImageAsset).filter(ImageAsset.id == record.primary_image_id).first()
    secondary_asset = db.query(ImageAsset).filter(ImageAsset.id == record.secondary_image_id).first() if record.secondary_image_id else None

    visual_items = [
        VisualEvidenceItem(**ev) for ev in (record.visual_evidence or [])
    ]

    exec_s = record.execution_summary or {
        "task": record.task_type,
        "tools_invoked": ["RasterEngine"],
        "parameters": {},
        "execution_time_seconds": 0.5,
        "is_demo_mode": bool(record.is_baseline),
        "hardware_accelerator": "CPU"
    }

    bboxes = [
        BoundingBox(**b) for b in (record.bounding_boxes or [])
    ] if record.bounding_boxes else None

    return AnalysisResponse(
        id=record.id,
        task_type=record.task_type,
        user_query=record.user_query,
        natural_language_answer=record.summary_text,
        confidence=record.confidence,
        confidence_label="Calibrated Metric" if record.confidence else "N/A",
        confidence_rationale=record.confidence_rationale or "Empirical calculation",
        is_baseline=bool(record.is_baseline),
        key_findings=record.findings or [],
        visual_evidences=visual_items,
        bounding_boxes=bboxes,
        statistics=record.statistics or {},
        provenance=record.provenance or {},
        execution_summary=ExecutionSummary(**exec_s),
        primary_image=asset_to_metadata(primary_asset) if primary_asset else ImageMetadata(id="", filename="", width=0, height=0, channels=0, file_size_bytes=0, modality="OPTICAL", url=""),
        secondary_image=asset_to_metadata(secondary_asset) if secondary_asset else None,
        report_url=f"/api/analyses/{record.id}/report",
        created_at=record.created_at
    )

@router.delete("/analyses/{analysis_id}")
def delete_analysis(
    request: Request,
    analysis_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("analyst", "admin")),
    _auth=Depends(require_api_key),
):
    """Delete a single analysis record from history."""
    record = db.query(AnalysisRecord).filter(AnalysisRecord.id == analysis_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    if current_user.role != "admin" and record.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied to this analysis record.")
    
    db.delete(record)
    db.commit()
    write_audit_log(db, request, "delete_analysis", f"analyses/{analysis_id}", "", user=current_user)
    return {"status": "success", "message": f"Analysis {analysis_id} deleted."}

@router.delete("/analyses")
def clear_all_analyses(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin")),
    _auth=Depends(require_api_key),
):
    """Clear all analysis records from history."""
    db.query(AnalysisRecord).delete()
    db.commit()
    write_audit_log(db, request, "clear_history", "analyses", "Cleared all history", user=current_user)
    return {"status": "success", "message": "All analysis history cleared."}

@router.get("/analyses/{analysis_id}/report")
def download_analysis_report(
    request: Request,
    analysis_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("analyst", "admin")),
):
    """Generate and return downloadable PDF Report."""
    record = db.query(AnalysisRecord).filter(AnalysisRecord.id == analysis_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    if current_user.role != "admin" and record.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied to this analysis record.")

    primary_asset = db.query(ImageAsset).filter(ImageAsset.id == record.primary_image_id).first()
    secondary_asset = db.query(ImageAsset).filter(ImageAsset.id == record.secondary_image_id).first() if record.secondary_image_id else None

    data = {
        "id": record.id,
        "task_type": record.task_type,
        "user_query": record.user_query,
        "natural_language_answer": record.summary_text,
        "key_findings": record.findings or [],
        "confidence": record.confidence,
        "confidence_label": "Calibrated Metric" if record.confidence else "N/A",
        "confidence_rationale": record.confidence_rationale,
        "is_baseline": bool(record.is_baseline),
        "visual_evidences": record.visual_evidence or [],
        "execution_summary": record.execution_summary or {},
        "created_at": record.created_at.strftime("%Y-%m-%d %H:%M:%S UTC")
    }

    pdf_file_path = generate_pdf_report(
        analysis_data=data,
        primary_img_path=primary_asset.file_path if primary_asset else None,
        secondary_img_path=secondary_asset.file_path if secondary_asset else None
    )
    write_audit_log(db, request, "report_download", f"analyses/{analysis_id}/report", "", user=current_user)

    return FileResponse(
        path=pdf_file_path,
        media_type="application/pdf",
        filename=f"SatQuery_Analysis_Report_{analysis_id[:8]}.pdf"
    )


@router.get("/analyses/{analysis_id}/geojson")
def export_analysis_geojson(
    request: Request,
    analysis_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("analyst", "admin")),
):
    """Export detected change/localization regions as a GeoJSON FeatureCollection (EPSG:4326)."""
    record = db.query(AnalysisRecord).filter(AnalysisRecord.id == analysis_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Analysis record not found.")
    if current_user.role != "admin" and record.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied to this analysis record.")

    primary_asset = db.query(ImageAsset).filter(ImageAsset.id == record.primary_image_id).first()
    if not primary_asset or not primary_asset.bounds or len(primary_asset.bounds) != 4:
        raise HTTPException(
            status_code=422,
            detail="This analysis has no geographic bounds (import a georeferenced Sentinel-2/STAC raster to export GeoJSON).",
        )

    stats_dict = record.statistics or {}
    secondary_asset = (
        db.query(ImageAsset).filter(ImageAsset.id == record.secondary_image_id).first()
        if record.secondary_image_id
        else None
    )
    date_before = primary_asset.acquired_at.isoformat()[:10] if primary_asset.acquired_at else None
    date_after = secondary_asset.acquired_at.isoformat()[:10] if (secondary_asset and secondary_asset.acquired_at) else None
    source_name = primary_asset.source or "upload"

    class_raster_path = stats_dict.get("class_raster_path")
    if class_raster_path and Path(class_raster_path).exists():
        from backend.app.analysis.change_detection import polygonize_change_class_raster
        fc = polygonize_change_class_raster(
            class_raster_path=class_raster_path,
            analysis_id=record.id,
            date_before=date_before,
            date_after=date_after,
            source=source_name,
        )
        write_audit_log(
            db,
            request,
            "geojson_export",
            f"analyses/{analysis_id}/geojson",
            f"features={len(fc['features'])},mode=polygonized",
            user=current_user,
        )
        return Response(
            content=json.dumps(fc, indent=2),
            media_type="application/geo+json",
            headers={"Content-Disposition": f'attachment; filename="SatQuery_{analysis_id[:8]}.geojson"'},
        )

    west, south, east, north = [float(c) for c in primary_asset.bounds]
    img_w = float(primary_asset.width or 1)
    img_h = float(primary_asset.height or 1)
    px_area_m2 = get_pixel_area_m2(primary_asset.raster_path, primary_asset.gsd_m)

    features = []
    for box_item in (record.bounding_boxes or []):
        coords = box_item.get("box") or []
        if len(coords) != 4:
            continue
        xmin, ymin, xmax, ymax = coords
        lon_min = round(west + (xmin / img_w) * (east - west), 6)
        lon_max = round(west + (xmax / img_w) * (east - west), 6)
        lat_max = round(north - (ymin / img_h) * (north - south), 6)
        lat_min = round(north - (ymax / img_h) * (north - south), 6)
        area_px = box_item.get("area_pixels") or max(0, (xmax - xmin) * (ymax - ymin))
        area_ha = pixels_to_hectares(int(area_px), px_area_m2)

        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [
                        [
                            [lon_min, lat_min],
                            [lon_max, lat_min],
                            [lon_max, lat_max],
                            [lon_min, lat_max],
                            [lon_min, lat_min],
                        ]
                    ],
                },
                "properties": {
                    "label": box_item.get("label", "Region"),
                    "class": box_item.get("label", "Region"),
                    "change_class": box_item.get("label", "Region"),
                    "confidence": box_item.get("confidence"),
                    "area_ha": area_ha,
                    "date_before": date_before,
                    "date_after": date_after,
                    "mean_delta_ndvi": stats_dict.get("ndvi_delta"),
                    "mean_delta_ndwi": stats_dict.get("ndwi_delta"),
                    "analysis_id": record.id,
                    "source": source_name,
                },
            }
        )

    fc = {
        "type": "FeatureCollection",
        "crs": {"type": "name", "properties": {"name": "EPSG:4326"}},
        "features": features,
    }
    write_audit_log(db, request, "geojson_export", f"analyses/{analysis_id}/geojson", f"features={len(features)}", user=current_user)
    return Response(
        content=json.dumps(fc, indent=2),
        media_type="application/geo+json",
        headers={"Content-Disposition": f'attachment; filename="SatQuery_{analysis_id[:8]}.geojson"'},
    )

@router.get("/dashboard", response_model=DashboardStats)
def get_dashboard_metrics(db: Session = Depends(get_db)):
    """Retrieve top-level platform analytics and recent analyses."""
    total_analyses = db.query(AnalysisRecord).count()
    images_processed = db.query(ImageAsset).count()
    change_detections = db.query(AnalysisRecord).filter(AnalysisRecord.task_type == "CHANGE_DETECTION").count()
    optical_sar = db.query(AnalysisRecord).filter(AnalysisRecord.task_type == "OPTICAL_SAR_ANALYSIS").count()
    vqa_queries = db.query(AnalysisRecord).filter(AnalysisRecord.task_type == "VISUAL_QUESTION_ANSWERING").count()

    recent_records = db.query(AnalysisRecord).order_by(AnalysisRecord.created_at.desc()).limit(6).all()
    recent_items = []
    total_time = 0.0
    for r in recent_records:
        primary = db.query(ImageAsset).filter(ImageAsset.id == r.primary_image_id).first()
        exec_s = r.execution_summary or {}
        time_sec = exec_s.get("execution_time_seconds", 0.8)
        total_time += time_sec
        recent_items.append(HistoryItem(
            id=r.id,
            task_type=r.task_type,
            user_query=r.user_query,
            natural_language_answer=r.summary_text,
            confidence=r.confidence,
            is_baseline=bool(r.is_baseline),
            created_at=r.created_at,
            execution_time_seconds=time_sec,
            primary_image_id=r.primary_image_id,
            primary_image_filename=primary.original_filename if primary else "raster.png"
        ))

    avg_time = round(total_time / max(len(recent_records), 1), 2)

    return DashboardStats(
        total_analyses=total_analyses,
        images_processed=images_processed,
        change_detections=change_detections,
        optical_sar_fusions=optical_sar,
        vqa_queries=vqa_queries,
        avg_processing_time=avg_time if avg_time > 0 else 0.45,
        recent_analyses=recent_items,
        supported_tasks=[
            "SINGLE_IMAGE_ANALYSIS",
            "CHANGE_DETECTION",
            "OPTICAL_SAR_ANALYSIS",
            "CROSS_SENSOR",
            "OBJECT_LOCALIZATION",
            "VISUAL_QUESTION_ANSWERING",
            "GENERAL_IMAGE_ANALYSIS"
        ]
    )

@router.get("/health")
def health_check():
    """System health check and engine capability profile."""
    return {
        "status": "healthy",
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "mode": "BASELINE / DEMO MODE (Mathematical Remote Sensing Engine)",
        "capabilities": [
            "Bi-Temporal Change Detection (SSIM + Otsu Morphology)",
            "Optical + SAR Microwave HSV Fusion & Lee Filter",
            "Spectral Indices (VARI, GLI, Water Mask)",
            "Morphological Object Grounding & Bounding Boxes",
            "Visual Question Answering (VQA)",
            "Automated PDF Intelligence Reporting",
            "Deforestation & Flood Inundation Assessment"
        ]
    }

@router.get("/system/status")
def system_status(db: Session = Depends(get_db)):
    """Comprehensive system telemetry for Settings and Dashboard."""
    total_images = db.query(ImageAsset).count()
    total_analyses = db.query(AnalysisRecord).count()
    return {
        "status": "online",
        "version": settings.VERSION,
        "backend_url": "http://127.0.0.1:8000",
        "database": "SQLite (Local File)",
        "database_records": {
            "images": total_images,
            "analyses": total_analyses
        },
        "hardware_engine": "CPU Multiprocessing (NumPy / OpenCV)",
        "model_adapters": {
            "active": "Baseline Calibrated Remote Sensing Engine",
            "ready_for_weights": ["ChangeFormer_V2", "CLIP-RS", "SAM-RS"]
        }
    }
