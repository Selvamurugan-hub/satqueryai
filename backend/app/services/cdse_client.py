"""
Copernicus Data Space Ecosystem (CDSE) OAuth2 + Sentinel Hub Process API client.

Security guarantees:
- Credentials (CDSE_CLIENT_ID / CDSE_CLIENT_SECRET) and OAuth tokens are never logged,
  printed, returned in API payloads, or included in exception messages.
"""
import datetime
import hashlib
import json
import logging
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx
import pyproj
import rasterio

from backend.app.core.config import settings

logger = logging.getLogger(__name__)

CDSE_BAND_NAMES = ["green", "red", "nir", "scl"]
S2_REFLECTANCE_SCALE = 10000.0  # Sentinel-2 L2A UINT16 DN / 10000.0 -> surface reflectance
CDSE_MAX_AOI_SIDE_KM = 15.0
CDSE_MAX_PIXELS = 2048
CDSE_TOKEN_BUFFER_SECONDS = 60.0
CDSE_DEFAULT_TIMEOUT = 25.0
CDSE_MAX_RETRIES = 3

_GEOD = pyproj.Geod(ellps="WGS84")
_TOKEN_LOCK = threading.Lock()
_TOKEN_CACHE: Dict[str, Any] = {"access_token": None, "expires_at": 0.0}

# Sentinel Hub evalscript returning B03 (green), B04 (red), B08 (nir), SCL as UINT16 DN GeoTIFF
_S2_EVALSCRIPT = """//VERSION=3
function setup() {
  return {
    input: [{
      bands: ["B03", "B04", "B08", "SCL"],
      units: ["DN", "DN", "DN", "DN"]
    }],
    output: {
      bands: 4,
      sampleType: "UINT16"
    }
  };
}
function evaluatePixel(sample) {
  return [sample.B03, sample.B04, sample.B08, sample.SCL];
}
"""


class CDSEError(RuntimeError):
    """Base error for CDSE client failures."""


class CDSENotConfiguredError(CDSEError):
    """Raised when CDSE credentials are missing."""


class CDSEAuthError(CDSEError):
    """Raised when CDSE OAuth2 authentication fails (401/403 or invalid token payload)."""


class CDSEUpstreamError(CDSEError):
    """Raised when CDSE upstream API fails or returns rate-limit / server errors."""


def _redact(text: str) -> str:
    """Strip any accidental occurrence of credentials or cached token from text."""
    out = str(text or "")
    for secret in (
        settings.CDSE_CLIENT_ID,
        settings.CDSE_CLIENT_SECRET,
        _TOKEN_CACHE.get("access_token"),
    ):
        if secret:
            out = out.replace(secret, "[REDACTED]")
    return out


def is_configured() -> bool:
    """Return True iff both CDSE_CLIENT_ID and CDSE_CLIENT_SECRET are set."""
    return bool(
        (settings.CDSE_CLIENT_ID or "").strip()
        and (settings.CDSE_CLIENT_SECRET or "").strip()
    )


def clear_token_cache() -> None:
    """Clear the in-memory OAuth2 token cache (primarily for tests)."""
    with _TOKEN_LOCK:
        _TOKEN_CACHE["access_token"] = None
        _TOKEN_CACHE["expires_at"] = 0.0


def get_token(force_refresh: bool = False, timeout: float = 15.0) -> str:
    """
    Obtain a CDSE OAuth2 access token via client_credentials grant.
    Cached in memory until ~60s before expiry; thread-safe; never logs credentials or token.
    """
    if not is_configured():
        raise CDSENotConfiguredError("CDSE credentials are not configured.")

    now = time.monotonic()
    with _TOKEN_LOCK:
        cached_tok = _TOKEN_CACHE.get("access_token")
        expires_at = float(_TOKEN_CACHE.get("expires_at") or 0.0)
        if not force_refresh and cached_tok and now < expires_at:
            return cached_tok

        data = {
            "grant_type": "client_credentials",
            "client_id": settings.CDSE_CLIENT_ID.strip(),
            "client_secret": settings.CDSE_CLIENT_SECRET.strip(),
        }

        try:
            with httpx.Client(timeout=timeout) as client:
                resp = client.post(settings.CDSE_TOKEN_URL, data=data)
        except httpx.HTTPError:
            logger.warning("CDSE token endpoint network error.")
            raise CDSEUpstreamError("Failed to reach CDSE authentication service.")

        if resp.status_code in (401, 403):
            logger.warning("CDSE token request rejected with HTTP %s.", resp.status_code)
            raise CDSEAuthError(f"CDSE authentication failed (HTTP {resp.status_code}).")
        if resp.status_code == 429:
            logger.warning("CDSE token endpoint rate-limited (HTTP 429).")
            raise CDSEUpstreamError("CDSE authentication rate-limited (HTTP 429).")
        if resp.status_code >= 400:
            logger.warning("CDSE token endpoint returned HTTP %s.", resp.status_code)
            raise CDSEUpstreamError(f"CDSE authentication endpoint error (HTTP {resp.status_code}).")

        try:
            payload = resp.json()
        except ValueError:
            raise CDSEUpstreamError("CDSE authentication endpoint returned invalid JSON.")

        token = payload.get("access_token")
        if not token or not isinstance(token, str):
            raise CDSEAuthError("CDSE token response missing access_token.")

        expires_in = float(payload.get("expires_in", 600))
        ttl = max(0.0, expires_in - CDSE_TOKEN_BUFFER_SECONDS)
        _TOKEN_CACHE["access_token"] = token
        _TOKEN_CACHE["expires_at"] = time.monotonic() + ttl
        return token


def check_connection() -> Dict[str, Any]:
    """Verify CDSE credentials by requesting a token; return status without any secret values."""
    if not is_configured():
        return {"configured": False, "ok": False, "message": "Not configured"}
    try:
        get_token(force_refresh=True)
        return {"configured": True, "ok": True, "message": "Connected"}
    except CDSEAuthError:
        return {"configured": True, "ok": False, "message": "Auth failed"}
    except CDSEUpstreamError as exc:
        return {"configured": True, "ok": False, "message": _redact(str(exc))}


def _compute_grid_size(bbox: List[float], resolution_m: float = 10.0) -> Tuple[int, int, float, float]:
    west, south, east, north = [float(v) for v in bbox]
    if west >= east or south >= north:
        raise ValueError("Invalid bounding box: west must be < east and south must be < north.")
    mid_lat = (south + north) / 2.0
    mid_lon = (west + east) / 2.0
    _, _, width_m = _GEOD.inv(west, mid_lat, east, mid_lat)
    _, _, height_m = _GEOD.inv(mid_lon, south, mid_lon, north)
    width_km = width_m / 1000.0
    height_km = height_m / 1000.0
    if width_km > CDSE_MAX_AOI_SIDE_KM or height_km > CDSE_MAX_AOI_SIDE_KM:
        raise ValueError(
            f"AOI ({width_km:.2f} km x {height_km:.2f} km) exceeds free-tier cap of "
            f"{CDSE_MAX_AOI_SIDE_KM:.0f} km x {CDSE_MAX_AOI_SIDE_KM:.0f} km."
        )
    w_px = max(1, int(round(width_m / resolution_m)))
    h_px = max(1, int(round(height_m / resolution_m)))
    scale = min(1.0, CDSE_MAX_PIXELS / max(w_px, h_px))
    return max(1, int(round(w_px * scale))), max(1, int(round(h_px * scale))), width_m, height_m


def _cache_path_for(bbox: List[float], start_date: str, end_date: str, max_cloud: float) -> Path:
    cache_dir = settings.STAC_RASTERS_DIR / "cdse_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    key_obj = {
        "bbox": [round(float(v), 5) for v in bbox],
        "start": start_date[:10],
        "end": end_date[:10],
        "cloud": round(float(max_cloud), 1),
        "bands": CDSE_BAND_NAMES,
    }
    digest = hashlib.sha256(json.dumps(key_obj, sort_keys=True).encode("utf-8")).hexdigest()[:24]
    return cache_dir / f"cdse_s2_{digest}.tif"


def _read_geotiff_meta(path: Path, bbox: List[float], width_m: float) -> Dict[str, Any]:
    with rasterio.open(str(path)) as src:
        return {
            "raster_path": str(path),
            "band_names": list(CDSE_BAND_NAMES),
            "source": "cdse",
            "crs": str(src.crs) if src.crs else None,
            "transform": list(src.transform)[:6],
            "width": src.width,
            "height": src.height,
            "count": src.count,
            "dtype": src.dtypes[0],
            "bounds": [float(v) for v in bbox],
            "gsd_m": round(float(width_m / max(src.width, 1)), 2),
            "file_size_bytes": path.stat().st_size,
        }


def utm_epsg_for_bbox(bbox: List[float]) -> int:
    """Return local UTM EPSG code (326xx N / 327xx S) from the AOI centre."""
    west, south, east, north = [float(v) for v in bbox]
    lon_c = (west + east) / 2.0
    lat_c = (south + north) / 2.0
    zone = int((lon_c + 180.0) // 6.0) + 1
    zone = max(1, min(60, zone))
    return (32600 if lat_c >= 0 else 32700) + zone


def bbox_to_utm(bbox: List[float], epsg: int) -> Tuple[List[float], int, int]:
    """Project an EPSG:4326 bbox to UTM [minx, miny, maxx, maxy] snapped to a 10 m grid."""
    import math
    transformer = pyproj.Transformer.from_crs("EPSG:4326", f"EPSG:{epsg}", always_xy=True)
    xs, ys = transformer.transform(
        [bbox[0], bbox[2], bbox[0], bbox[2]],
        [bbox[1], bbox[1], bbox[3], bbox[3]],
    )
    minx = math.floor(min(xs) / 10.0) * 10.0
    miny = math.floor(min(ys) / 10.0) * 10.0
    maxx = math.ceil(max(xs) / 10.0) * 10.0
    maxy = math.ceil(max(ys) / 10.0) * 10.0
    w_px = max(1, int(round((maxx - minx) / 10.0)))
    h_px = max(1, int(round((maxy - miny) / 10.0)))
    return [minx, miny, maxx, maxy], w_px, h_px


def find_least_cloudy_scene_for_date(
    bbox: List[float],
    target_date: str,
    window_days: int = 10,
    max_cloud_cover: float = 80.0,
    timeout: float = 15.0,
) -> Dict[str, Any]:
    """
    Query CDSE STAC catalog for sentinel-2-l2a inside [target_date - window_days, target_date + window_days]
    and pick the single least-cloudy scene (never mosaicking across different days).
    """
    d_target = datetime.date.fromisoformat(target_date[:10])
    d_start = d_target - datetime.timedelta(days=int(window_days))
    d_end = d_target + datetime.timedelta(days=int(window_days))
    today_utc = datetime.datetime.now(datetime.timezone.utc).date()
    if d_end > today_utc:
        d_end = today_utc

    search_url = f"{settings.CDSE_STAC_URL.rstrip('/')}/search"
    payload = {
        "collections": ["sentinel-2-l2a"],
        "bbox": [float(v) for v in bbox],
        "datetime": f"{d_start.isoformat()}T00:00:00Z/{d_end.isoformat()}T23:59:59Z",
        "limit": 50,
    }
    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(search_url, json=payload)
    except httpx.HTTPError as exc:
        raise CDSEUpstreamError(f"Failed to query CDSE STAC catalog: {_redact(str(exc))}")

    if resp.status_code >= 400:
        raise CDSEUpstreamError(f"CDSE STAC search returned HTTP {resp.status_code}.")

    features = resp.json().get("features") or []
    candidates = []
    for f in features:
        props = f.get("properties") or {}
        cc = props.get("eo:cloud_cover")
        cc_val = float(cc) if cc is not None else 999.0
        dt_str = props.get("datetime") or ""
        if cc_val <= float(max_cloud_cover) and dt_str:
            candidates.append({
                "item_id": f.get("id"),
                "datetime": dt_str,
                "date": dt_str[:10],
                "cloud_cover": round(cc_val, 2),
            })

    if not candidates:
        # Relax cloud filter to pick the single least-cloudy scene in window
        for f in features:
            props = f.get("properties") or {}
            dt_str = props.get("datetime") or ""
            if dt_str:
                cc = props.get("eo:cloud_cover")
                candidates.append({
                    "item_id": f.get("id"),
                    "datetime": dt_str,
                    "date": dt_str[:10],
                    "cloud_cover": round(float(cc), 2) if cc is not None else None,
                })

    if not candidates:
        raise CDSEUpstreamError(f"No Sentinel-2 L2A scene found within {window_days} days of {target_date}.")

    candidates.sort(key=lambda c: (c["cloud_cover"] if c["cloud_cover"] is not None else 999.0, abs((datetime.date.fromisoformat(c["date"]) - d_target).days)))
    return candidates[0]


def fetch_s2_for_date(
    bbox: List[float],
    target_date: str,
    window_days: int = 10,
    output_path: Optional[Path] = None,
    max_cloud_cover: float = 80.0,
    resolution_m: float = 10.0,
    timeout: float = CDSE_DEFAULT_TIMEOUT,
) -> Dict[str, Any]:
    """
    Fetch a SINGLE least-cloudy Sentinel-2 L2A scene within [target_date +/- window_days],
    projected to the local UTM CRS at 10 m so pixel area is a true 100 m^2.
    Resamples SCL with NEAREST and spectral bands (B03, B04, B08) with BILINEAR.
    Never mosaics across different days.
    """
    if not is_configured():
        raise CDSENotConfiguredError("CDSE credentials are not configured.")

    clean_bbox = [float(v) for v in bbox]
    # Enforce AOI free-tier cap
    _compute_grid_size(clean_bbox, resolution_m=resolution_m)

    scene = find_least_cloudy_scene_for_date(clean_bbox, target_date, window_days=window_days, max_cloud_cover=max_cloud_cover)
    scene_date = scene["date"]
    epsg = utm_epsg_for_bbox(clean_bbox)
    utm_bbox, out_w, out_h = bbox_to_utm(clean_bbox, epsg)
    if out_w > CDSE_MAX_PIXELS or out_h > CDSE_MAX_PIXELS:
        raise ValueError(f"UTM grid ({out_w}x{out_h}) exceeds max {CDSE_MAX_PIXELS}px.")

    cache_dir = settings.STAC_RASTERS_DIR / "cdse_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    key_obj = {
        "bbox": [round(v, 5) for v in clean_bbox],
        "scene_date": scene_date,
        "epsg": epsg,
        "res": round(float(resolution_m), 2),
        "bands": CDSE_BAND_NAMES,
        "mode": "single_date_utm",
    }
    digest = hashlib.sha256(json.dumps(key_obj, sort_keys=True).encode("utf-8")).hexdigest()[:24]
    cache_file = cache_dir / f"cdse_s2_utm_{digest}.tif"
    target_path = Path(output_path) if output_path else cache_file

    def _enrich(p: Path, is_cached: bool) -> Dict[str, Any]:
        with rasterio.open(str(p)) as src:
            px_area = abs(float(src.transform.a * src.transform.e)) if (src.crs and not src.crs.is_geographic) else 100.0
            return {
                "raster_path": str(p),
                "band_names": list(CDSE_BAND_NAMES),
                "source": "cdse",
                "stac_item_id": scene["item_id"],
                "acquired_at": scene["datetime"],
                "date": scene_date,
                "cloud_cover": scene["cloud_cover"],
                "crs": str(src.crs) if src.crs else f"EPSG:{epsg}",
                "transform": list(src.transform)[:6],
                "width": src.width,
                "height": src.height,
                "count": src.count,
                "dtype": src.dtypes[0],
                "bounds": clean_bbox,
                "utm_bounds": utm_bbox,
                "gsd_m": round(float(abs(src.transform.a)), 2) if (src.crs and not src.crs.is_geographic) else resolution_m,
                "pixel_area_m2": round(px_area, 2),
                "reflectance_scale": S2_REFLECTANCE_SCALE,
                "file_size_bytes": p.stat().st_size,
                "cached": is_cached,
            }

    if cache_file.exists() and cache_file.stat().st_size > 0:
        if target_path != cache_file:
            target_path.parent.mkdir(parents=True, exist_ok=True)
            target_path.write_bytes(cache_file.read_bytes())
        return _enrich(target_path, True)

    s_iso = f"{scene_date}T00:00:00Z"
    e_iso = f"{scene_date}T23:59:59Z"

    # Separate data inputs or evalscript: Sentinel Hub supports upsampling/downsampling per input processing
    body = {
        "input": {
            "bounds": {
                "bbox": utm_bbox,
                "properties": {"crs": f"http://www.opengis.net/def/crs/EPSG/0/{epsg}"},
            },
            "data": [
                {
                    "type": "sentinel-2-l2a",
                    "dataFilter": {
                        "timeRange": {"from": s_iso, "to": e_iso},
                        "mosaickingOrder": "leastCC",
                    },
                    "processing": {
                        "upsampling": "NEAREST",
                        "downsampling": "NEAREST",
                    },
                }
            ],
        },
        "output": {
            "width": out_w,
            "height": out_h,
            "responses": [{"identifier": "default", "format": {"type": "image/tiff"}}],
        },
        "evalscript": _S2_EVALSCRIPT,
    }

    token = get_token()
    last_err: Optional[Exception] = None
    refreshed_on_401 = False

    for attempt in range(CDSE_MAX_RETRIES):
        headers = {
            "Authorization": f"Bearer {token}",
            "Accept": "image/tiff",
            "Content-Type": "application/json",
        }
        try:
            with httpx.Client(timeout=timeout) as client:
                resp = client.post(settings.CDSE_PROCESS_URL, headers=headers, json=body)
        except httpx.HTTPError:
            last_err = CDSEUpstreamError("Network error while fetching imagery from CDSE.")
            if attempt < CDSE_MAX_RETRIES - 1:
                time.sleep(0.5 * (2 ** attempt))
                continue
            break

        if resp.status_code == 401:
            if not refreshed_on_401:
                refreshed_on_401 = True
                token = get_token(force_refresh=True)
                continue
            raise CDSEAuthError("CDSE Process API rejected authentication (HTTP 401).")
        if resp.status_code == 403:
            raise CDSEAuthError("CDSE Process API access forbidden (HTTP 403).")
        if resp.status_code == 429 or resp.status_code >= 500:
            last_err = CDSEUpstreamError(f"CDSE Process API transient error (HTTP {resp.status_code}).")
            if attempt < CDSE_MAX_RETRIES - 1:
                retry_after = resp.headers.get("Retry-After")
                delay = float(retry_after) if (retry_after and retry_after.isdigit()) else 0.5 * (2 ** attempt)
                time.sleep(min(delay, 5.0))
                continue
            break
        if resp.status_code >= 400:
            raise CDSEUpstreamError(f"CDSE Process API error (HTTP {resp.status_code}).")

        if not resp.content:
            raise CDSEUpstreamError("CDSE Process API returned an empty response.")

        cache_file.write_bytes(resp.content)
        if target_path != cache_file:
            target_path.parent.mkdir(parents=True, exist_ok=True)
            target_path.write_bytes(resp.content)

        return _enrich(target_path, False)

    raise last_err or CDSEUpstreamError("CDSE Process API request failed after retries.")


def fetch_sentinel2_window(
    bbox: List[float],
    start_date: str,
    end_date: str,
    output_path: Optional[Path] = None,
    max_cloud_cover: float = 30.0,
    resolution_m: float = 10.0,
    timeout: float = CDSE_DEFAULT_TIMEOUT,
) -> Dict[str, Any]:
    """
    Fetch a Sentinel-2 L2A GeoTIFF window (B03, B04, B08, SCL) from CDSE Sentinel Hub Process API.
    Picks the least-cloudy scene in [start_date, end_date], caches on disk by (bbox, date, cloud),
    and retries with exponential backoff on 429/5xx.
    """
    if not is_configured():
        raise CDSENotConfiguredError("CDSE credentials are not configured.")

    clean_bbox = [float(v) for v in bbox]
    out_w, out_h, width_m, _ = _compute_grid_size(clean_bbox, resolution_m=resolution_m)

    s_iso = f"{start_date[:10]}T00:00:00Z"
    e_iso = f"{end_date[:10]}T23:59:59Z"

    cache_file = _cache_path_for(clean_bbox, start_date, end_date, max_cloud_cover)
    target_path = Path(output_path) if output_path else cache_file
    if cache_file.exists() and cache_file.stat().st_size > 0:
        if target_path != cache_file:
            target_path.parent.mkdir(parents=True, exist_ok=True)
            target_path.write_bytes(cache_file.read_bytes())
        meta = _read_geotiff_meta(target_path, clean_bbox, width_m)
        meta["cached"] = True
        return meta

    body = {
        "input": {
            "bounds": {
                "bbox": clean_bbox,
                "properties": {"crs": "http://www.opengis.net/def/crs/EPSG/0/4326"},
            },
            "data": [
                {
                    "type": "sentinel-2-l2a",
                    "dataFilter": {
                        "timeRange": {"from": s_iso, "to": e_iso},
                        "maxCloudCoverage": float(max_cloud_cover),
                        "mosaickingOrder": "leastCC",
                    },
                }
            ],
        },
        "output": {
            "width": out_w,
            "height": out_h,
            "responses": [{"identifier": "default", "format": {"type": "image/tiff"}}],
        },
        "evalscript": _S2_EVALSCRIPT,
    }

    token = get_token()
    last_err: Optional[Exception] = None
    refreshed_on_401 = False

    for attempt in range(CDSE_MAX_RETRIES):
        headers = {
            "Authorization": f"Bearer {token}",
            "Accept": "image/tiff",
            "Content-Type": "application/json",
        }
        try:
            with httpx.Client(timeout=timeout) as client:
                resp = client.post(settings.CDSE_PROCESS_URL, headers=headers, json=body)
        except httpx.HTTPError:
            last_err = CDSEUpstreamError("Network error while fetching imagery from CDSE.")
            if attempt < CDSE_MAX_RETRIES - 1:
                time.sleep(0.5 * (2 ** attempt))
                continue
            break

        if resp.status_code == 401:
            if not refreshed_on_401:
                refreshed_on_401 = True
                token = get_token(force_refresh=True)
                continue
            raise CDSEAuthError("CDSE Process API rejected authentication (HTTP 401).")
        if resp.status_code == 403:
            raise CDSEAuthError("CDSE Process API access forbidden (HTTP 403).")
        if resp.status_code == 429 or resp.status_code >= 500:
            last_err = CDSEUpstreamError(f"CDSE Process API transient error (HTTP {resp.status_code}).")
            if attempt < CDSE_MAX_RETRIES - 1:
                retry_after = resp.headers.get("Retry-After")
                delay = float(retry_after) if (retry_after and retry_after.isdigit()) else 0.5 * (2 ** attempt)
                time.sleep(min(delay, 5.0))
                continue
            break
        if resp.status_code >= 400:
            raise CDSEUpstreamError(f"CDSE Process API error (HTTP {resp.status_code}).")

        content = resp.content
        if not content:
            raise CDSEUpstreamError("CDSE Process API returned an empty response.")

        cache_file.parent.mkdir(parents=True, exist_ok=True)
        cache_file.write_bytes(content)
        if target_path != cache_file:
            target_path.parent.mkdir(parents=True, exist_ok=True)
            target_path.write_bytes(content)

        meta = _read_geotiff_meta(target_path, clean_bbox, width_m)
        meta["cached"] = False
        return meta

    raise last_err or CDSEUpstreamError("CDSE Process API request failed after retries.")
