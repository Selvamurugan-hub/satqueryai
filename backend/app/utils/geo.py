from pathlib import Path
from typing import Optional

import pyproj
import rasterio

_GEOD = pyproj.Geod(ellps="WGS84")


def pixels_to_hectares(pixels: int, pixel_area_m2: float = 100.0) -> float:
    """Convert a pixel count to hectares using pixel area in m^2 (10,000 m^2 = 1 ha)."""
    if pixels <= 0 or pixel_area_m2 <= 0:
        return 0.0
    return round((float(pixels) * float(pixel_area_m2)) / 10_000.0, 2)


def get_pixel_area_m2(
    raster_path: Optional[str] = None,
    gsd_m: Optional[float] = None,
) -> float:
    """
    Determine pixel area in m^2 from a GeoTIFF's CRS/transform when available,
    falling back to gsd_m^2 or 100.0 m^2 (10 m Sentinel-2 default).
    """
    if raster_path and Path(raster_path).exists():
        try:
            with rasterio.open(str(raster_path)) as src:
                crs = src.crs
                transform = src.transform
                if crs and not crs.is_geographic:
                    area = float(abs(transform.a * transform.e))
                    if area > 0:
                        return area
                left, bottom, right, top = rasterio.transform.array_bounds(
                    src.height, src.width, transform
                )
                mid_lat = (bottom + top) / 2.0
                mid_lon = (left + right) / 2.0
                _, _, w_m = _GEOD.inv(left, mid_lat, right, mid_lat)
                _, _, h_m = _GEOD.inv(mid_lon, bottom, mid_lon, top)
                area = float((w_m * h_m) / max(src.height * src.width, 1))
                if area > 0:
                    return area
        except Exception:
            pass

    if gsd_m is not None and gsd_m > 0:
        return float(gsd_m) * float(gsd_m)

    return 100.0
