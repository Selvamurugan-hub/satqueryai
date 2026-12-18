import calendar
import datetime
import logging
import shutil
import uuid
import warnings
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
import pyproj
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.warp import reproject

from backend.app.core.config import settings
from backend.app.core.database import SessionLocal
from backend.app.models.analysis import MemoryFrame, MemoryTimeline
from backend.app.services.stac_service import (
    NoScenesFoundError,
    S2_COLLECTION,
    fetch_aoi_window,
    fetch_item_by_id,
    search_scenes,
)

logger = logging.getLogger(__name__)
_GEOD = pyproj.Geod(ellps="WGS84")

MEMORY_BANDS = ["blue", "green", "red", "nir", "swir16", "scl"]
SCL_CLOUD_SHADOW_CLASSES = {3, 8, 9, 10}
DELTA_NOISE_FLOOR_PP = 2.0


def build_median_composite(
    scene_arrays: List[np.ndarray],
    band_names: List[str],
) -> Tuple[np.ndarray, float]:
    """
    Build a NaN-aware per-pixel median composite across scenes (N, C, H, W),
    masking SCL cloud/shadow classes {3, 8, 9, 10} and non-positive reflectance.
    Returns (composite [5 spectral bands: blue, green, red, nir, swir16], valid_pct).
    """
    spectral_bands = ["blue", "green", "red", "nir", "swir16"]
    spectral_indices = [band_names.index(b) for b in spectral_bands]
    scl_idx = band_names.index("scl") if "scl" in band_names else None

    masked_stack = []
    for scene in scene_arrays:
        arr = scene.astype(np.float32).copy()
        invalid = ~np.isfinite(arr[spectral_indices[0]]) | (arr[spectral_indices[0]] <= 0)
        if scl_idx is not None:
            scl = arr[scl_idx].astype(np.int32)
            invalid |= np.isin(scl, list(SCL_CLOUD_SHADOW_CLASSES))

        spec = arr[spectral_indices]
        for c in range(spec.shape[0]):
            c_invalid = invalid | ~np.isfinite(spec[c]) | (spec[c] <= 0)
            spec[c][c_invalid] = np.nan
        masked_stack.append(spec)

    stack = np.stack(masked_stack, axis=0)  # (N, 5, H, W)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", category=RuntimeWarning)
        composite = np.nanmedian(stack, axis=0).astype(np.float32)

    valid_mask = np.all(np.isfinite(composite), axis=0)
    valid_pct = round(float(np.mean(valid_mask) * 100.0), 2)
    return composite, valid_pct


def compute_frame_metrics(
    composite: np.ndarray,
    pixel_area_m2: float,
) -> Tuple[Dict[str, float], Dict[str, np.ndarray]]:
    """
    Compute Earth Memory metrics on [blue, green, red, nir, swir16] median composite:
    - green_cover_pct: NDVI > 0.3
    - built_up_pct: NDBI > 0 and NDVI < 0.2 and MNDWI < 0 (built-up proxy)
    - water_pct: MNDWI > 0
    - valid_pct
    """
    _, green, red, nir, swir16 = composite[0], composite[1], composite[2], composite[3], composite[4]
    valid = np.isfinite(green) & np.isfinite(red) & np.isfinite(nir) & np.isfinite(swir16)
    total_px = green.size
    valid_px = int(np.sum(valid))
    valid_pct = round((valid_px / max(total_px, 1)) * 100.0, 2)

    ndvi = np.zeros_like(nir, dtype=np.float32)
    ndbi = np.zeros_like(nir, dtype=np.float32)
    mndwi = np.zeros_like(nir, dtype=np.float32)

    ndvi[valid] = (nir[valid] - red[valid]) / (nir[valid] + red[valid] + 1e-6)
    ndbi[valid] = (swir16[valid] - nir[valid]) / (swir16[valid] + nir[valid] + 1e-6)
    mndwi[valid] = (green[valid] - swir16[valid]) / (green[valid] + swir16[valid] + 1e-6)

    water_mask = valid & (mndwi > 0.0)
    green_mask = valid & (ndvi > 0.3) & (~water_mask)
    built_mask = valid & (ndbi > 0.0) & (ndvi < 0.2) & (mndwi < 0.0)

    ha_per_px = pixel_area_m2 / 10_000.0
    denom = max(valid_px, 1)

    green_px = int(np.sum(green_mask))
    built_px = int(np.sum(built_mask))
    water_px = int(np.sum(water_mask))

    metrics = {
        "green_cover_pct": round((green_px / denom) * 100.0, 2),
        "built_up_pct": round((built_px / denom) * 100.0, 2),
        "water_pct": round((water_px / denom) * 100.0, 2),
        "valid_pct": valid_pct,
        "green_ha": round(green_px * ha_per_px, 2),
        "built_up_ha": round(built_px * ha_per_px, 2),
        "water_ha": round(water_px * ha_per_px, 2),
        "total_area_ha": round(total_px * ha_per_px, 2),
    }
    masks = {
        "valid": valid,
        "green": green_mask,
        "built_up": built_mask,
        "water": water_mask,
    }
    return metrics, masks


def compute_timeline_changes(
    first_year: int,
    first_metrics: Dict[str, float],
    last_year: int,
    last_metrics: Dict[str, float],
    noise_floor_pp: float = DELTA_NOISE_FLOOR_PP,
) -> Tuple[Dict[str, Any], List[str]]:
    """
    Compute first-vs-last deltas in percentage points (pp), relative %, and hectares,
    applying a 2.0 pp noise floor to Key Changes bullets.
    """
    changes: Dict[str, Any] = {}
    for metric_key, ha_key in (
        ("built_up_pct", "built_up_ha"),
        ("green_cover_pct", "green_ha"),
        ("water_pct", "water_ha"),
    ):
        v1 = float(first_metrics.get(metric_key, 0.0))
        v2 = float(last_metrics.get(metric_key, 0.0))
        h1 = float(first_metrics.get(ha_key, 0.0))
        h2 = float(last_metrics.get(ha_key, 0.0))
        delta_pp = round(v2 - v1, 2)
        rel_pct = round(((v2 - v1) / v1) * 100.0, 2) if v1 > 0 else None
        delta_ha = round(h2 - h1, 2)
        significant = abs(delta_pp) >= noise_floor_pp
        changes[metric_key] = {
            "first": v1,
            "last": v2,
            "delta_pp": delta_pp,
            "relative_pct": rel_pct,
            "delta_ha": delta_ha,
            "significant": significant,
        }

    bullets: List[str] = []

    b = changes["built_up_pct"]
    rel_b = f" ({b['relative_pct']:+.1f}% relative)" if b["relative_pct"] is not None else ""
    if b["significant"]:
        direction = "expansion" if b["delta_pp"] > 0 else "reduction"
        bullets.append(
            f"Urban Growth (Built-up Proxy): {b['delta_pp']:+.2f} percentage points{rel_b}, "
            f"{b['delta_ha']:+.1f} ha {direction} from {first_year} ({b['first']}%) to {last_year} ({b['last']}%)."
        )
    else:
        bullets.append(
            f"Urban Growth (Built-up Proxy): {b['delta_pp']:+.2f} pp change ({first_year} to {last_year}) — below {noise_floor_pp} pp noise floor."
        )

    w = changes["water_pct"]
    rel_w = f" ({w['relative_pct']:+.1f}% relative)" if w["relative_pct"] is not None else ""
    if w["significant"]:
        label = "Water Gain" if w["delta_pp"] > 0 else "Water Reduction"
        bullets.append(
            f"{label}: {w['delta_pp']:+.2f} percentage points{rel_w}, {w['delta_ha']:+.1f} ha "
            f"from {first_year} ({w['first']}%) to {last_year} ({w['last']}%)."
        )
    else:
        bullets.append(
            f"Surface Water: {w['delta_pp']:+.2f} pp change ({first_year} to {last_year}) — below {noise_floor_pp} pp noise floor."
        )

    g = changes["green_cover_pct"]
    rel_g = f" ({g['relative_pct']:+.1f}% relative)" if g["relative_pct"] is not None else ""
    if g["significant"]:
        label = "Green Cover Gain" if g["delta_pp"] > 0 else "Green Cover Loss"
        bullets.append(
            f"{label}: {g['delta_pp']:+.2f} percentage points{rel_g}, {g['delta_ha']:+.1f} ha "
            f"from {first_year} ({g['first']}%) to {last_year} ({g['last']}%)."
        )
    else:
        bullets.append(
            f"Green Cover: {g['delta_pp']:+.2f} pp change ({first_year} to {last_year}) — below {noise_floor_pp} pp noise floor."
        )

    return changes, bullets


def _stretch_rgb(composite: np.ndarray) -> np.ndarray:
    # composite: [blue, green, red, nir, swir16]
    chans = []
    for idx in (2, 1, 0):
        arr = composite[idx]
        valid = np.isfinite(arr) & (arr > 0)
        vals = arr[valid]
        if vals.size == 0:
            chans.append(np.zeros(arr.shape, dtype=np.uint8))
            continue
        lo, hi = np.percentile(vals, (2, 98))
        if hi <= lo:
            chans.append(np.zeros(arr.shape, dtype=np.uint8))
            continue
        scaled = np.clip((arr - lo) / (hi - lo), 0.0, 1.0)
        out = (scaled * 255.0).astype(np.uint8)
        out[~valid] = 0
        chans.append(out)
    return np.stack(chans, axis=-1)


def build_transition_overlay(
    first_composite: np.ndarray,
    last_composite: np.ndarray,
    pixel_area_m2: float,
    output_png_path: Path,
) -> str:
    """
    Create first-vs-last transition overlay PNG:
    veg loss = Red, built-up gain = Amber, water change = Blue.
    """
    _, first_masks = compute_frame_metrics(first_composite, pixel_area_m2)
    _, last_masks = compute_frame_metrics(last_composite, pixel_area_m2)

    both_valid = first_masks["valid"] & last_masks["valid"]
    veg_loss = both_valid & first_masks["green"] & (~last_masks["green"])
    built_gain = both_valid & (~first_masks["built_up"]) & last_masks["built_up"]
    water_change = both_valid & (first_masks["water"] ^ last_masks["water"])

    base_rgb = _stretch_rgb(last_composite)
    overlay = base_rgb.copy()
    overlay[veg_loss] = [239, 68, 68]        # Red: veg loss
    overlay[built_gain] = [245, 158, 11]     # Amber: built-up gain
    overlay[water_change] = [59, 130, 246]   # Blue: water change

    blended = cv2.addWeighted(base_rgb, 0.4, overlay, 0.6, 0)
    output_png_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(blended, mode="RGB").save(str(output_png_path), format="PNG")
    return str(output_png_path)


def _pixel_area_m2(crs: Any, transform: Any, height: int, width: int) -> float:
    if crs and not crs.is_geographic:
        return float(abs(transform.a * transform.e))
    left, bottom, right, top = rasterio.transform.array_bounds(height, width, transform)
    mid_lat = (bottom + top) / 2.0
    mid_lon = (left + right) / 2.0
    _, _, w_m = _GEOD.inv(left, mid_lat, right, mid_lat)
    _, _, h_m = _GEOD.inv(mid_lon, bottom, mid_lon, top)
    return float((w_m * h_m) / max(height * width, 1))


def run_memory_timeline_job(timeline_id: str) -> None:
    """Background worker computing annual Sentinel-2 median composites and land-cover trends."""
    db = SessionLocal()
    tl_dir = settings.MEMORY_DIR / timeline_id
    tmp_dir = tl_dir / "tmp"
    tl_dir.mkdir(parents=True, exist_ok=True)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    try:
        timeline = db.query(MemoryTimeline).filter(MemoryTimeline.id == timeline_id).first()
        if not timeline:
            return

        years: List[int] = list(timeline.years)
        bbox: List[float] = list(timeline.bbox)
        s_month = int(timeline.season_start_month)
        e_month = int(timeline.season_end_month)

        ref_crs = None
        ref_transform = None
        ref_shape: Optional[Tuple[int, int]] = None
        ref_pixel_area = 100.0

        ready_composites: List[Tuple[int, np.ndarray, Dict[str, float]]] = []
        progress_map: Dict[str, str] = {str(y): "pending" for y in years}

        for yr in years:
            progress_map[str(yr)] = "processing"
            timeline.progress = dict(progress_map)
            db.commit()

            frame = (
                db.query(MemoryFrame)
                .filter(MemoryFrame.timeline_id == timeline_id, MemoryFrame.year == yr)
                .first()
            )
            if not frame:
                continue

            frame.status = "processing"
            db.commit()

            last_day = calendar.monthrange(yr, e_month)[1]
            start_str = f"{yr:04d}-{s_month:02d}-01"
            end_str = f"{yr:04d}-{e_month:02d}-{last_day:02d}"

            try:
                scenes, _ = search_scenes(
                    bbox=bbox,
                    start=start_str,
                    end=end_str,
                    collection=S2_COLLECTION,
                    cloud_max=40.0,
                    limit=12,
                )
            except NoScenesFoundError:
                frame.status = "no_data"
                frame.n_scenes = 0
                frame.valid_pct = 0.0
                frame.provenance = {
                    "reason": f"No Sentinel-2 scenes with <=40% cloud cover between {start_str} and {end_str}.",
                    "scene_ids": [],
                }
                progress_map[str(yr)] = "no_data"
                timeline.progress = dict(progress_map)
                db.commit()
                continue
            except Exception as exc:
                frame.status = "no_data"
                frame.provenance = {"reason": f"Upstream STAC error for {yr}: {exc}"}
                progress_map[str(yr)] = "no_data"
                timeline.progress = dict(progress_map)
                db.commit()
                continue

            chosen = sorted(
                scenes,
                key=lambda s: s.get("cloud_cover") if s.get("cloud_cover") is not None else 100.0,
            )[:6]

            scene_arrays: List[np.ndarray] = []
            scene_meta_prov: List[Dict[str, Any]] = []

            for sc in chosen:
                try:
                    item = fetch_item_by_id(sc["item_id"], S2_COLLECTION)
                    sc_tif = tmp_dir / f"{yr}_{sc['item_id']}.tif"
                    meta = fetch_aoi_window(
                        item=item,
                        bbox=bbox,
                        bands=MEMORY_BANDS,
                        output_geotiff_path=sc_tif,
                        collection=S2_COLLECTION,
                    )
                    if meta["band_names"] != MEMORY_BANDS:
                        # Ensure all 6 bands exist
                        if not all(b in meta["band_names"] for b in MEMORY_BANDS):
                            continue

                    with rasterio.open(str(sc_tif)) as src:
                        raw = src.read().astype(np.float32)
                        if ref_crs is None:
                            ref_crs = src.crs
                            ref_transform = src.transform
                            ref_shape = (src.height, src.width)
                            ref_pixel_area = _pixel_area_m2(ref_crs, ref_transform, src.height, src.width)
                            aligned = raw
                        elif (src.height, src.width) == ref_shape and src.crs == ref_crs and src.transform == ref_transform:
                            aligned = raw
                        else:
                            aligned = np.zeros((raw.shape[0], ref_shape[0], ref_shape[1]), dtype=np.float32)
                            for c_idx in range(raw.shape[0]):
                                reproject(
                                    source=raw[c_idx],
                                    destination=aligned[c_idx],
                                    src_transform=src.transform,
                                    src_crs=src.crs,
                                    dst_transform=ref_transform,
                                    dst_crs=ref_crs,
                                    resampling=Resampling.nearest if MEMORY_BANDS[c_idx] == "scl" else Resampling.bilinear,
                                )

                    scene_arrays.append(aligned)
                    scene_meta_prov.append({
                        "item_id": sc["item_id"],
                        "datetime": sc.get("datetime"),
                        "cloud_cover": sc.get("cloud_cover"),
                    })
                except Exception:
                    logger.warning("Skipping scene %s in timeline %s year %s", sc.get("item_id"), timeline_id, yr)
                    continue

            if not scene_arrays or ref_crs is None or ref_transform is None or ref_shape is None:
                frame.status = "no_data"
                frame.n_scenes = 0
                frame.valid_pct = 0.0
                frame.provenance = {"reason": "No readable Sentinel-2 scenes covered the AOI.", "scene_ids": []}
                progress_map[str(yr)] = "no_data"
                timeline.progress = dict(progress_map)
                db.commit()
                continue

            composite, valid_pct = build_median_composite(scene_arrays, MEMORY_BANDS)
            if valid_pct <= 0.0:
                frame.status = "no_data"
                frame.n_scenes = len(scene_arrays)
                frame.valid_pct = 0.0
                frame.provenance = {
                    "reason": "All pixels were masked as cloud/shadow (SCL 3,8,9,10) or nodata.",
                    "scenes": scene_meta_prov,
                }
                progress_map[str(yr)] = "no_data"
                timeline.progress = dict(progress_map)
                db.commit()
                continue

            comp_tif = tl_dir / f"composite_{yr}.tif"
            with rasterio.open(
                str(comp_tif),
                "w",
                driver="GTiff",
                height=ref_shape[0],
                width=ref_shape[1],
                count=5,
                dtype="float32",
                crs=ref_crs,
                transform=ref_transform,
                nodata=np.nan,
                compress="DEFLATE",
            ) as dst:
                for b_i, b_name in enumerate(["blue", "green", "red", "nir", "swir16"], start=1):
                    dst.write(composite[b_i - 1], b_i)
                    dst.set_band_description(b_i, b_name)

            comp_png = tl_dir / f"composite_{yr}.png"
            rgb_preview = _stretch_rgb(composite)
            Image.fromarray(rgb_preview, mode="RGB").save(str(comp_png), format="PNG")

            metrics, _ = compute_frame_metrics(composite, ref_pixel_area)
            frame.raster_path = str(comp_tif)
            frame.preview_path = str(comp_png)
            frame.n_scenes = len(scene_arrays)
            frame.valid_pct = valid_pct
            frame.metrics = metrics
            frame.provenance = {
                "scenes": scene_meta_prov,
                "season_window": f"{start_str} to {end_str}",
                "scl_masked_classes": sorted(SCL_CLOUD_SHADOW_CLASSES),
                "compositing": "per-pixel NaN-aware median",
                "built_up_note": "Proxy using NDBI>0 AND NDVI<0.2 AND MNDWI<0",
            }
            frame.status = "ready"
            progress_map[str(yr)] = "ready"
            timeline.progress = dict(progress_map)
            db.commit()

            ready_composites.append((yr, composite, metrics))

        # Compute first-vs-last summary + transition overlay
        if len(ready_composites) >= 2:
            y_first, c_first, m_first = ready_composites[0]
            y_last, c_last, m_last = ready_composites[-1]
            changes, key_changes = compute_timeline_changes(y_first, m_first, y_last, m_last)
            overlay_path = tl_dir / f"transition_{y_first}_{y_last}.png"
            build_transition_overlay(c_first, c_last, ref_pixel_area, overlay_path)
            timeline.summary = {
                "first_year": y_first,
                "last_year": y_last,
                "changes": changes,
                "key_changes": key_changes,
                "noise_floor_pp": DELTA_NOISE_FLOOR_PP,
                "transition_overlay_url": f"/static/memory/{timeline_id}/transition_{y_first}_{y_last}.png",
            }
        elif len(ready_composites) == 1:
            y_only, _, _ = ready_composites[0]
            timeline.summary = {
                "first_year": y_only,
                "last_year": y_only,
                "changes": {},
                "key_changes": [f"Only one usable year ({y_only}) had cloud-free data; multi-year comparison requires at least 2 valid frames."],
                "noise_floor_pp": DELTA_NOISE_FLOOR_PP,
                "transition_overlay_url": None,
            }
        else:
            timeline.summary = {
                "changes": {},
                "key_changes": ["No usable cloud-free Sentinel-2 composites could be built for the selected years."],
                "noise_floor_pp": DELTA_NOISE_FLOOR_PP,
                "transition_overlay_url": None,
            }

        timeline.status = "completed"
        timeline.progress = dict(progress_map)
        db.commit()
    except Exception:
        logger.exception("Memory timeline job failed timeline_id=%s", timeline_id)
        tl = db.query(MemoryTimeline).filter(MemoryTimeline.id == timeline_id).first()
        if tl:
            tl.status = "failed"
            db.commit()
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
        db.close()
