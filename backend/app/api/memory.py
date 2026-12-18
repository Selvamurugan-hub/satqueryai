import csv
import datetime
import io
import json
import threading
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy.orm import Session

from backend.app.core.database import get_db
from backend.app.core.limiter import limiter
from backend.app.core.security import require_api_key
from backend.app.models.analysis import MemoryFrame, MemoryTimeline
from backend.app.schemas.analysis import (
    MemoryFrameResponse,
    MemoryTimelineCreateRequest,
    MemoryTimelineResponse,
)
from backend.app.services.memory_service import run_memory_timeline_job
from backend.app.services.stac_service import StacValidationError, validate_bbox

router = APIRouter(prefix="/memory", tags=["Earth Memory"])

_CITIES_PATH = Path(__file__).resolve().parent.parent / "data" / "indian_cities.json"


def _default_years() -> List[int]:
    last_full = datetime.datetime.now(datetime.timezone.utc).year - 1
    years = list(range(2018, last_full + 1, 2))
    return years if years else [2018, 2020, 2022, 2024]


def _serialize_timeline(tl: MemoryTimeline, frames: List[MemoryFrame]) -> MemoryTimelineResponse:
    frame_items = []
    for f in sorted(frames, key=lambda x: x.year):
        preview_url = (
            f"/static/memory/{tl.id}/{Path(f.preview_path).name}"
            if f.preview_path and Path(f.preview_path).exists()
            else None
        )
        frame_items.append(
            MemoryFrameResponse(
                id=f.id,
                year=f.year,
                status=f.status,
                preview_url=preview_url,
                raster_path=f.raster_path,
                n_scenes=f.n_scenes or 0,
                valid_pct=f.valid_pct or 0.0,
                metrics=f.metrics or {},
                provenance=f.provenance or {},
            )
        )
    return MemoryTimelineResponse(
        id=tl.id,
        name=tl.name,
        bbox=tl.bbox,
        center=tl.center,
        years=tl.years,
        season_start_month=tl.season_start_month,
        season_end_month=tl.season_end_month,
        status=tl.status,
        progress=tl.progress or {},
        summary=tl.summary or {},
        frames=frame_items,
        created_at=tl.created_at,
    )


@router.get("/cities")
def list_indian_cities() -> Dict[str, Any]:
    """Return bundled static list of Indian cities with lat/lon (no external geocoder)."""
    with open(_CITIES_PATH, "r", encoding="utf-8") as f:
        cities = json.load(f)
    return {"cities": cities}


@router.post("/timelines", response_model=MemoryTimelineResponse)
@limiter.limit("10/minute")
def create_memory_timeline(
    request: Request,
    payload: MemoryTimelineCreateRequest,
    db: Session = Depends(get_db),
    _auth=Depends(require_api_key),
):
    try:
        clean_bbox = validate_bbox(payload.bbox)
    except StacValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    if payload.season_start_month > payload.season_end_month:
        raise HTTPException(status_code=422, detail="season_start_month must be <= season_end_month.")

    years = sorted(set(payload.years)) if payload.years else _default_years()
    last_full = datetime.datetime.now(datetime.timezone.utc).year - 1
    for y in years:
        if y < 2017 or y > last_full + 1:
            raise HTTPException(status_code=422, detail=f"Invalid Sentinel-2 year {y} (supported: 2017–{last_full + 1}).")

    bbox_key = ",".join(f"{c:.4f}" for c in clean_bbox)
    years_key = ",".join(str(y) for y in years)
    season_key = f"{payload.season_start_month}-{payload.season_end_month}"
    timeline_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"memory|{bbox_key}|{years_key}|{season_key}"))

    existing = db.query(MemoryTimeline).filter(MemoryTimeline.id == timeline_id).first()
    if existing and existing.status in ("processing", "completed"):
        frames = db.query(MemoryFrame).filter(MemoryFrame.timeline_id == timeline_id).all()
        return _serialize_timeline(existing, frames)

    # Clean old failed record if retrying
    if existing:
        db.query(MemoryFrame).filter(MemoryFrame.timeline_id == timeline_id).delete()
        db.delete(existing)
        db.commit()

    center_lat = round((clean_bbox[1] + clean_bbox[3]) / 2.0, 5)
    center_lon = round((clean_bbox[0] + clean_bbox[2]) / 2.0, 5)
    timeline = MemoryTimeline(
        id=timeline_id,
        name=payload.name.strip(),
        bbox=clean_bbox,
        center=[center_lat, center_lon],
        years=years,
        season_start_month=payload.season_start_month,
        season_end_month=payload.season_end_month,
        status="processing",
        progress={str(y): "pending" for y in years},
        summary={},
    )
    db.add(timeline)

    frames = []
    for y in years:
        fr = MemoryFrame(
            id=str(uuid.uuid4()),
            timeline_id=timeline_id,
            year=y,
            status="pending",
            metrics={},
            provenance={},
        )
        db.add(fr)
        frames.append(fr)

    db.commit()
    db.refresh(timeline)

    thread = threading.Thread(target=run_memory_timeline_job, args=(timeline_id,), daemon=True)
    thread.start()

    return _serialize_timeline(timeline, frames)


@router.get("/timelines", response_model=List[MemoryTimelineResponse])
def list_memory_timelines(db: Session = Depends(get_db)):
    timelines = db.query(MemoryTimeline).order_by(MemoryTimeline.created_at.desc()).limit(20).all()
    out = []
    for tl in timelines:
        frames = db.query(MemoryFrame).filter(MemoryFrame.timeline_id == tl.id).all()
        out.append(_serialize_timeline(tl, frames))
    return out


@router.get("/timelines/{timeline_id}", response_model=MemoryTimelineResponse)
def get_memory_timeline(timeline_id: str, db: Session = Depends(get_db)):
    tl = db.query(MemoryTimeline).filter(MemoryTimeline.id == timeline_id).first()
    if not tl:
        raise HTTPException(status_code=404, detail="Earth Memory timeline not found.")
    frames = db.query(MemoryFrame).filter(MemoryFrame.timeline_id == tl.id).all()
    return _serialize_timeline(tl, frames)


@router.get("/timelines/{timeline_id}/csv")
def export_memory_timeline_csv(timeline_id: str, db: Session = Depends(get_db)):
    tl = db.query(MemoryTimeline).filter(MemoryTimeline.id == timeline_id).first()
    if not tl:
        raise HTTPException(status_code=404, detail="Earth Memory timeline not found.")
    frames = db.query(MemoryFrame).filter(MemoryFrame.timeline_id == tl.id).order_by(MemoryFrame.year.asc()).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "year",
        "status",
        "n_scenes",
        "valid_pct",
        "green_cover_pct",
        "built_up_pct",
        "water_pct",
        "green_ha",
        "built_up_ha",
        "water_ha",
        "total_area_ha",
    ])
    for f in frames:
        m = f.metrics or {}
        writer.writerow([
            f.year,
            f.status,
            f.n_scenes or 0,
            f.valid_pct or 0.0,
            m.get("green_cover_pct", ""),
            m.get("built_up_pct", ""),
            m.get("water_pct", ""),
            m.get("green_ha", ""),
            m.get("built_up_ha", ""),
            m.get("water_ha", ""),
            m.get("total_area_ha", ""),
        ])

    safe_name = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in tl.name)[:40]
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="EarthMemory_{safe_name}_{tl.id[:8]}.csv"'},
    )
