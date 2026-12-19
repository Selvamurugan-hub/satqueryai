from pathlib import Path

import numpy as np
import pytest
import rasterio
from PIL import Image
from rasterio.transform import from_origin

from backend.app.analysis.change_detection import ChangeDetectionAnalyzer


def _write_s2_tif(path: Path, green: np.ndarray, red: np.ndarray, nir: np.ndarray) -> None:
    h, w = green.shape
    with rasterio.open(
        str(path),
        "w",
        driver="GTiff",
        height=h,
        width=w,
        count=3,
        dtype="uint16",
        crs="EPSG:32643",
        transform=from_origin(709000.0, 1222000.0, 10.0, 10.0),
        nodata=0,
    ) as dst:
        dst.write(green.astype(np.uint16), 1)
        dst.write(red.astype(np.uint16), 2)
        dst.write(nir.astype(np.uint16), 3)


def test_change_detection_rasterio_ndvi_ndwi_and_hectares(tmp_path: Path):
    h, w = 40, 40  # 1600 px * 100 m2 = 16 ha total
    # T1: all healthy vegetation (green=700, red=500, nir=3500 -> NDVI=0.75, NDWI=-0.67)
    g1 = np.full((h, w), 700, dtype=np.uint16)
    r1 = np.full((h, w), 500, dtype=np.uint16)
    n1 = np.full((h, w), 3500, dtype=np.uint16)

    # T2: top half cleared to bare soil (red=1800, nir=1600 -> NDVI=-0.06), bottom-right 10x10 flooded (green=1800, nir=300 -> NDWI=0.71)
    g2 = g1.copy()
    r2 = r1.copy()
    n2 = n1.copy()
    r2[:20, :] = 1800
    n2[:20, :] = 1600
    g2[30:, 30:] = 1800
    r2[30:, 30:] = 800
    n2[30:, 30:] = 300

    tif1 = tmp_path / "t1.tif"
    tif2 = tmp_path / "t2.tif"
    _write_s2_tif(tif1, g1, r1, n1)
    _write_s2_tif(tif2, g2, r2, n2)

    png1 = tmp_path / "t1.png"
    png2 = tmp_path / "t2.png"
    Image.fromarray(np.full((h, w, 3), 80, dtype=np.uint8)).save(str(png1))
    arr2 = np.full((h, w, 3), 80, dtype=np.uint8)
    arr2[:20, :] = 190
    Image.fromarray(arr2).save(str(png2))

    analyzer = ChangeDetectionAnalyzer()
    res = analyzer.execute(
        inputs={
            "primary_image_path": str(png1),
            "secondary_image_path": str(png2),
            "raster_path": str(tif1),
            "band_names": ["green", "red", "nir"],
            "secondary_raster_path": str(tif2),
            "secondary_band_names": ["green", "red", "nir"],
            "gsd_m": 10.0,
        }
    )
    stats = res["statistics"]
    assert stats["hectares_available"] is True
    assert stats["total_changed_hectares"] > 0
    assert "structural_change_hectares" in stats
    assert stats["mean_ndvi_t1"] > 0.7
    assert stats["mean_ndvi_t2"] < stats["mean_ndvi_t1"]
    assert stats["ndvi_delta"] < 0
    assert stats["vegetation_loss_hectares"] >= 8.0
    assert "vegetation_gain_hectares" in stats
    assert stats["reprojected_t2"] is False
    assert stats["mean_ndwi_t2"] > stats["mean_ndwi_t1"]
    assert stats["water_change_hectares"] >= 1.0
    assert "Rasterio_NDVI_NDWI_Delta" in res["tools_invoked"]
    assert "NDVI" in res["natural_language_answer"] and "NDWI" in res["natural_language_answer"]


def test_change_detection_png_pair_reports_hectares_unavailable(tmp_path: Path):
    h, w = 48, 48
    png1 = tmp_path / "p1.png"
    png2 = tmp_path / "p2.png"
    arr1 = np.full((h, w, 3), 70, dtype=np.uint8)
    arr2 = arr1.copy()
    arr2[10:30, 10:30] = 210
    Image.fromarray(arr1).save(str(png1))
    Image.fromarray(arr2).save(str(png2))

    analyzer = ChangeDetectionAnalyzer()
    res = analyzer.execute(inputs={"primary_image_path": str(png1), "secondary_image_path": str(png2)})
    assert res["statistics"]["hectares_available"] is False
    assert "total_changed_hectares" not in res["statistics"]
    assert "area in hectares unavailable: this image has no ground resolution" in res["natural_language_answer"].lower()
