import datetime
import logging
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import planetary_computer
import pyproj
import pystac_client
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import Affine
from rasterio.warp import transform_bounds
from rasterio.windows import Window

from backend.app.core.config import settings
from backend.app.services import cdse_client

logger = logging.getLogger(__name__)

EARTH_SEARCH_URL = "https://earth-search.aws.element84.com/v1"
PLANETARY_COMPUTER_URL = "https://planetarycomputer.microsoft.com/api/stac/v1"

S2_COLLECTION = "sentinel-2-l2a"
S1_COLLECTION = "sentinel-1-rtc"

S2_DEFAULT_BANDS = ["blue", "green", "red", "nir", "swir16", "swir22", "scl"]
S1_DEFAULT_BANDS = ["vv", "vh"]

INDIA_BOUNDS = (68.0, 6.0, 98.0, 37.0)  # [west, south, east, north]
MAX_AOI_SIDE_KM = 15.0
MAX_DATE_SPAN_DAYS = 366
MAX_OUTPUT_PIXELS = 2048
SEARCH_CACHE_TTL_SECONDS = 300.0

_GEOD = pyproj.Geod(ellps="WGS84")
_SEARCH_CACHE: Dict[Tuple[Any, ...], Tuple[float, List[Dict[str, Any]]]] = {}
_CACHE_LOCK = threading.Lock()


class StacValidationError(ValueError):
    """Raised when bbox, AOI dimensions, dates, or collection parameters are invalid."""


class NoScenesFoundError(LookupError):
    """Raised when STAC search or item lookup returns zero matching scenes."""


class StacUpstreamError(RuntimeError):
    """Raised when an upstream STAC API or COG read fails."""


def validate_collection(collection: str) -> str:
    if collection not in (S2_COLLECTION, S1_COLLECTION):
        raise StacValidationError(
            f"Unsupported collection '{collection}'. Must be '{S2_COLLECTION}' or '{S1_COLLECTION}'."
        )
    return collection


def validate_bbox(bbox: List[float]) -> List[float]:
    if not bbox or len(bbox) != 4:
        raise StacValidationError("Bounding box must contain 4 numbers: [west, south, east, north].")

    west, south, east, north = [float(v) for v in bbox]
    if west >= east or south >= north:
        raise StacValidationError("Invalid bounding box: west must be < east and south must be < north.")

    min_lon, min_lat, max_lon, max_lat = INDIA_BOUNDS
    if west < min_lon or south < min_lat or east > max_lon or north > max_lat:
        raise StacValidationError(
            f"Bounding box [{west:.3f}, {south:.3f}, {east:.3f}, {north:.3f}] is outside India's "
            f"supported bounds [68, 6, 98, 37]."
        )

    mid_lat = (south + north) / 2.0
    mid_lon = (west + east) / 2.0
    _, _, width_m = _GEOD.inv(west, mid_lat, east, mid_lat)
    _, _, height_m = _GEOD.inv(mid_lon, south, mid_lon, north)
    width_km = width_m / 1000.0
    height_km = height_m / 1000.0

    if width_km > MAX_AOI_SIDE_KM or height_km > MAX_AOI_SIDE_KM:
        raise StacValidationError(
            f"AOI size ({width_km:.2f} km × {height_km:.2f} km) exceeds the maximum allowed "
            f"{MAX_AOI_SIDE_KM:.0f} km × {MAX_AOI_SIDE_KM:.0f} km window."
        )

    return [west, south, east, north]


def validate_date_range(start: str, end: str) -> Tuple[str, str]:
    try:
        start_d = datetime.date.fromisoformat(start[:10])
        end_d = datetime.date.fromisoformat(end[:10])
    except Exception as exc:
        raise StacValidationError("Dates must be valid ISO dates in YYYY-MM-DD format.") from exc

    if start_d > end_d:
        raise StacValidationError("Start date must be on or before end date.")

    today_utc = datetime.datetime.now(datetime.timezone.utc).date()
    if end_d > today_utc:
        raise StacValidationError("End date cannot be in the future.")

    if (end_d - start_d).days > MAX_DATE_SPAN_DAYS:
        raise StacValidationError(f"Date range cannot exceed {MAX_DATE_SPAN_DAYS} days (1 year).")

    return f"{start_d.isoformat()}T00:00:00Z", f"{end_d.isoformat()}T23:59:59Z"


def get_preferred_s2_source() -> str:
    """Return 'cdse' when CDSE credentials are configured, otherwise 'earth-search'."""
    return "cdse" if cdse_client.is_configured() else "earth-search"


def _get_stac_url(collection: str) -> str:
    if collection == S2_COLLECTION:
        return EARTH_SEARCH_URL
    return PLANETARY_COMPUTER_URL


def _extract_thumbnail_url(item: Any, collection: str) -> Optional[str]:
    for key in ("rendered_preview", "thumbnail", "overview"):
        asset = item.assets.get(key)
        if asset and asset.href:
            return asset.href
    return None


def _item_to_dict(item: Any, collection: str) -> Dict[str, Any]:
    if collection == S1_COLLECTION:
        try:
            item = planetary_computer.sign(item)
        except Exception:
            pass

    dt = item.datetime or item.properties.get("datetime")
    dt_str = dt.isoformat() if isinstance(dt, datetime.datetime) else (str(dt) if dt else None)
    cloud = item.properties.get("eo:cloud_cover")
    preferred = S2_DEFAULT_BANDS if collection == S2_COLLECTION else S1_DEFAULT_BANDS
    available_bands = [b for b in preferred if b in item.assets]
    if not available_bands:
        available_bands = list(item.assets.keys())

    return {
        "item_id": item.id,
        "datetime": dt_str,
        "cloud_cover": round(float(cloud), 2) if cloud is not None else None,
        "thumbnail_url": _extract_thumbnail_url(item, collection),
        "collection": collection,
        "available_bands": available_bands,
        "bbox": list(item.bbox) if item.bbox else None,
        "source": "earth-search" if collection == S2_COLLECTION else "planetary-computer",
    }


def search_scenes(
    bbox: List[float],
    start: str,
    end: str,
    collection: str = S2_COLLECTION,
    cloud_max: float = 30.0,
    limit: int = 10,
) -> Tuple[List[Dict[str, Any]], bool]:
    """Search Earth Search (S2) or Planetary Computer (S1) STAC catalogs with TTL caching."""
    collection = validate_collection(collection)
    clean_bbox = validate_bbox(bbox)
    start_iso, end_iso = validate_date_range(start, end)

    cache_key = (
        tuple(round(c, 5) for c in clean_bbox),
        start_iso[:10],
        end_iso[:10],
        collection,
        round(float(cloud_max), 2) if collection == S2_COLLECTION else None,
        int(limit),
    )

    now = time.monotonic()
    with _CACHE_LOCK:
        cached_entry = _SEARCH_CACHE.get(cache_key)
        if cached_entry and (now - cached_entry[0]) < SEARCH_CACHE_TTL_SECONDS:
            if not cached_entry[1]:
                raise NoScenesFoundError(
                    "No scenes found for this AOI and date range. Try widening the date range, "
                    "raising the cloud cover threshold, or switching to Sentinel-1 SAR."
                )
            return cached_entry[1], True

    stac_url = _get_stac_url(collection)
    try:
        client = pystac_client.Client.open(stac_url)
        search_kwargs: Dict[str, Any] = {
            "collections": [collection],
            "bbox": clean_bbox,
            "datetime": f"{start_iso}/{end_iso}",
            "limit": int(limit),
        }
        if collection == S2_COLLECTION:
            search_kwargs["query"] = {"eo:cloud_cover": {"lte": float(cloud_max)}}

        search = client.search(**search_kwargs)
        items = list(search.items())
    except StacValidationError:
        raise
    except Exception as exc:
        logger.exception("Upstream STAC search failed for collection=%s", collection)
        raise StacUpstreamError("Upstream STAC catalog search failed. Please retry shortly.") from exc

    results = [_item_to_dict(it, collection) for it in items]
    results.sort(key=lambda r: r.get("datetime") or "", reverse=True)

    with _CACHE_LOCK:
        _SEARCH_CACHE[cache_key] = (now, results)

    if not results:
        raise NoScenesFoundError(
            "No scenes found for this AOI and date range. Try widening the date range, "
            "raising the cloud cover threshold, or switching to Sentinel-1 SAR."
        )

    return results, False


def fetch_item_by_id(item_id: str, collection: str) -> Any:
    """Fetch a STAC item by ID and sign assets when using Planetary Computer."""
    collection = validate_collection(collection)
    stac_url = _get_stac_url(collection)
    try:
        client = pystac_client.Client.open(stac_url)
        search = client.search(collections=[collection], ids=[item_id], limit=1)
        items = list(search.items())
    except Exception as exc:
        logger.exception("Upstream STAC item lookup failed for item_id=%s", item_id)
        raise StacUpstreamError("Failed to contact upstream STAC catalog.") from exc

    if not items:
        raise NoScenesFoundError(f"STAC item '{item_id}' not found in '{collection}'.")

    item = items[0]
    if collection == S1_COLLECTION:
        item = planetary_computer.sign(item)
    return item


def _rasterio_env_options() -> Dict[str, str]:
    return {
        "GDAL_HTTP_TIMEOUT": "30",
        "GDAL_HTTP_MAX_RETRY": "3",
        "GDAL_HTTP_RETRY_DELAY": "1",
        "AWS_NO_SIGN_REQUEST": "YES",
        "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
    }


def _compute_gsd_meters(crs: Any, transform: Affine, bounds_4326: List[float], width: int) -> float:
    if crs and not crs.is_geographic:
        return round(float(abs(transform.a)), 2)
    west, south, east, north = bounds_4326
    mid_lat = (south + north) / 2.0
    _, _, width_m = _GEOD.inv(west, mid_lat, east, mid_lat)
    return round(float(width_m / max(width, 1)), 2)


def fetch_aoi_window(
    item: Any,
    bbox: List[float],
    bands: Optional[List[str]],
    output_geotiff_path: Path,
    collection: str = S2_COLLECTION,
) -> Dict[str, Any]:
    """
    Read only the requested AOI window across selected bands from remote COGs,
    reprojecting EPSG:4326 bbox into each raster's CRS and resampling non-10m bands
    onto the reference 10m grid (clamped to MAX_OUTPUT_PIXELS).
    """
    clean_bbox = validate_bbox(bbox)
    default_bands = S2_DEFAULT_BANDS if collection == S2_COLLECTION else S1_DEFAULT_BANDS
    requested = bands if bands else default_bands
    bands_to_fetch = [b for b in requested if b in item.assets]
    if not bands_to_fetch:
        raise NoScenesFoundError("None of the requested bands are available on this STAC item.")

    ref_band = next(
        (b for b in ("red", "blue", "green", "nir", "vv", "vh") if b in bands_to_fetch),
        bands_to_fetch[0],
    )
    ref_href = item.assets[ref_band].href

    output_geotiff_path.parent.mkdir(parents=True, exist_ok=True)

    try:
        with rasterio.Env(**_rasterio_env_options()):
            with rasterio.open(ref_href) as ref_src:
                ref_crs = ref_src.crs
                ref_dtype = ref_src.dtypes[0]
                ref_nodata = ref_src.nodata

                proj_bbox = transform_bounds("EPSG:4326", ref_crs, *clean_bbox, densify_pts=21)
                raw_window = rasterio.windows.from_bounds(*proj_bbox, transform=ref_src.transform)
                raw_window = raw_window.round_offsets().round_lengths()
                full_window = Window(0, 0, ref_src.width, ref_src.height)
                ref_window = raw_window.intersection(full_window)

                if ref_window.width <= 0 or ref_window.height <= 0:
                    raise StacValidationError("Selected AOI does not overlap the chosen satellite scene.")

                win_w = int(ref_window.width)
                win_h = int(ref_window.height)
                scale = min(1.0, MAX_OUTPUT_PIXELS / max(win_w, win_h))
                out_w = max(1, int(round(win_w * scale)))
                out_h = max(1, int(round(win_h * scale)))

                win_transform = rasterio.windows.transform(ref_window, ref_src.transform)
                out_transform = win_transform @ Affine.scale(win_w / out_w, win_h / out_h)

            band_arrays: List[np.ndarray] = []
            for band_name in bands_to_fetch:
                href = item.assets[band_name].href
                resampling_method = Resampling.nearest if band_name == "scl" else Resampling.bilinear
                with rasterio.open(href) as src:
                    b_proj_bbox = transform_bounds("EPSG:4326", src.crs, *clean_bbox, densify_pts=21)
                    b_raw_win = rasterio.windows.from_bounds(*b_proj_bbox, transform=src.transform)
                    b_win = b_raw_win.round_offsets().round_lengths().intersection(
                        Window(0, 0, src.width, src.height)
                    )
                    if b_win.width <= 0 or b_win.height <= 0:
                        raise StacValidationError(f"Band '{band_name}' does not cover the requested AOI.")

                    arr = src.read(
                        1,
                        window=b_win,
                        out_shape=(out_h, out_w),
                        resampling=resampling_method,
                    )
                    band_arrays.append(arr.astype(ref_dtype, copy=False))

            profile = {
                "driver": "GTiff",
                "height": out_h,
                "width": out_w,
                "count": len(band_arrays),
                "dtype": ref_dtype,
                "crs": ref_crs,
                "transform": out_transform,
                "compress": "DEFLATE",
                "tiled": True,
                "nodata": ref_nodata,
            }

            with rasterio.open(str(output_geotiff_path), "w", **profile) as dst:
                for idx, (b_name, b_arr) in enumerate(zip(bands_to_fetch, band_arrays), start=1):
                    dst.write(b_arr, idx)
                    dst.set_band_description(idx, b_name)

            left, bottom, right, top = rasterio.transform.array_bounds(out_h, out_w, out_transform)
            wgs84_bounds = [round(float(v), 6) for v in transform_bounds(ref_crs, "EPSG:4326", left, bottom, right, top)]
            gsd_m = _compute_gsd_meters(ref_crs, out_transform, wgs84_bounds, out_w)

            return {
                "raster_path": str(output_geotiff_path),
                "width": out_w,
                "height": out_h,
                "channels": len(band_arrays),
                "crs": str(ref_crs),
                "bounds": wgs84_bounds,
                "band_names": bands_to_fetch,
                "gsd_m": gsd_m,
                "dtype": str(ref_dtype),
            }
    except (StacValidationError, NoScenesFoundError):
        raise
    except Exception as exc:
        logger.exception("Failed windowed COG download for item=%s", getattr(item, "id", "unknown"))
        raise StacUpstreamError("Failed to download satellite raster window from upstream storage.") from exc


def _percentile_stretch(band: np.ndarray, valid_mask: np.ndarray) -> np.ndarray:
    valid_vals = band[valid_mask]
    if valid_vals.size == 0:
        return np.zeros(band.shape, dtype=np.uint8)
    lo, hi = np.percentile(valid_vals, (2, 98))
    if hi <= lo:
        return np.zeros(band.shape, dtype=np.uint8)
    scaled = np.clip((band.astype(np.float32) - lo) / (hi - lo), 0.0, 1.0)
    out = (scaled * 255.0).astype(np.uint8)
    out[~valid_mask] = 0
    return out


def build_preview_png(
    raster_path: Path,
    preview_png_path: Path,
    collection: str,
    band_names: List[str],
) -> None:
    """Create an 8-bit RGB PNG preview from a multi-band GeoTIFF so OpenCV/browser render cleanly."""
    preview_png_path.parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(str(raster_path)) as src:
        data = src.read()
        nodata = src.nodata

    if collection == S1_COLLECTION:
        sar_idx = band_names.index("vv") if "vv" in band_names else 0
        arr = data[sar_idx].astype(np.float32)
        valid = np.isfinite(arr) & (arr > 0)
        if nodata is not None:
            valid &= arr != nodata
        log_arr = np.zeros_like(arr, dtype=np.float32)
        log_arr[valid] = 10.0 * np.log10(np.clip(arr[valid], 1e-6, None))
        gray = _percentile_stretch(log_arr, valid)
        rgb = np.stack([gray, gray, gray], axis=-1)
    else:
        has_rgb = all(b in band_names for b in ("red", "green", "blue"))
        if has_rgb:
            r_idx = band_names.index("red")
            g_idx = band_names.index("green")
            b_idx = band_names.index("blue")
        else:
            r_idx = 0
            g_idx = min(1, data.shape[0] - 1)
            b_idx = min(2, data.shape[0] - 1)

        chans = []
        for idx in (r_idx, g_idx, b_idx):
            arr = data[idx].astype(np.float32)
            valid = np.isfinite(arr) & (arr > 0)
            if nodata is not None:
                valid &= arr != nodata
            chans.append(_percentile_stretch(arr, valid))
        rgb = np.stack(chans, axis=-1)

    Image.fromarray(rgb, mode="RGB").save(str(preview_png_path), format="PNG")


def fetch_s2_window_with_fallback(
    bbox: List[float],
    start_date: str,
    end_date: str,
    output_geotiff_path: Path,
    max_cloud_cover: float = 30.0,
) -> Dict[str, Any]:
    """
    Fetch a Sentinel-2 L2A GeoTIFF window for an AOI and date window.
    Tries CDSE Sentinel Hub Process API first when credentials are configured,
    and falls back to Earth Search STAC/COG if CDSE is unconfigured or fails.
    """
    clean_bbox = validate_bbox(bbox)
    if cdse_client.is_configured():
        try:
            meta = cdse_client.fetch_sentinel2_window(
                bbox=clean_bbox,
                start_date=start_date,
                end_date=end_date,
                output_path=output_geotiff_path,
                max_cloud_cover=max_cloud_cover,
            )
            meta["source"] = "cdse"
            return meta
        except cdse_client.CDSEError as exc:
            logger.warning("CDSE Sentinel-2 fetch failed (%s); falling back to Earth Search.", type(exc).__name__)

    scenes, _ = search_scenes(
        bbox=clean_bbox,
        start=start_date,
        end=end_date,
        collection=S2_COLLECTION,
        cloud_max=max_cloud_cover,
        limit=10,
    )
    scenes_sorted = sorted(
        scenes,
        key=lambda s: (s.get("cloud_cover") if s.get("cloud_cover") is not None else 999.0),
    )
    best = scenes_sorted[0]
    item = fetch_item_by_id(best["item_id"], S2_COLLECTION)
    meta = fetch_aoi_window(
        item=item,
        bbox=clean_bbox,
        bands=S2_DEFAULT_BANDS,
        output_geotiff_path=output_geotiff_path,
        collection=S2_COLLECTION,
    )
    meta["source"] = "earth-search"
    meta["stac_item_id"] = best["item_id"]
    meta["acquired_at"] = best.get("datetime")
    meta["cloud_cover"] = best.get("cloud_cover")
    return meta
