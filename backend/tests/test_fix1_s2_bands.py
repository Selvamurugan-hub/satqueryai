import numpy as np
import pytest
import rasterio
from rasterio.transform import from_bounds
import cv2

from backend.app.analysis.vqa import VQAAnalyzer
from backend.app.analysis.localization import ObjectLocalizationAnalyzer


def _make_s2_fixture(tmp_path):
    """Create a synthetic 5-band Sentinel-2 GeoTIFF (blue, green, red, nir, scl) and matching RGB preview."""
    h, w = 40, 40
    arr = np.zeros((5, h, w), dtype=np.uint16)
    # Default land/vegetation in bottom half: high NIR, low red
    arr[0, :, :] = 400
    arr[1, :, :] = 700
    arr[2, :, :] = 400
    arr[3, :, :] = 2500
    arr[4, :, :] = 4  # vegetation

    # Top-left quadrant: water (green > nir -> NDWI > 0.05)
    arr[0, :20, :20] = 600
    arr[1, :20, :20] = 1500
    arr[2, :20, :20] = 500
    arr[3, :20, :20] = 200
    arr[4, :20, :20] = 6  # water

    # Top-right quadrant: cloud (SCL = 9) — must be masked even if green > nir
    arr[1, :20, 20:] = 3000
    arr[3, :20, 20:] = 100
    arr[4, :20, 20:] = 9  # cloud high prob

    tif_path = tmp_path / "s2_sample.tif"
    transform = from_bounds(80.2, 13.5, 80.204, 13.504, w, h)
    with rasterio.open(
        tif_path,
        "w",
        driver="GTiff",
        height=h,
        width=w,
        count=5,
        dtype=np.uint16,
        crs="EPSG:4326",
        transform=transform,
    ) as dst:
        dst.write(arr)

    # Deliberately brownish preview PNG so RGB blue-dominance heuristic would return 0 water
    preview_path = tmp_path / "preview.png"
    rgb = np.full((h, w, 3), [120, 100, 60], dtype=np.uint8)
    cv2.imwrite(str(preview_path), cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))

    return str(tif_path), str(preview_path), ["blue", "green", "red", "nir", "scl"]


def test_vqa_uses_s2_ndwi_and_scl_masking(tmp_path):
    tif_path, preview_path, band_names = _make_s2_fixture(tmp_path)
    tool = VQAAnalyzer()
    res = tool.execute(
        {
            "primary_image_path": preview_path,
            "raster_path": tif_path,
            "band_names": band_names,
            "user_query": "how much water area?",
            "gsd_m": 10.0,
        }
    )
    assert res["is_baseline"] is True
    assert "NDWI > 0.05" in res["natural_language_answer"]
    assert res["statistics"]["water_area_hectares"] > 0
    assert res["statistics"]["cloud_masked_pct"] == pytest.approx(25.0, abs=0.5)
    assert "neural" not in res["confidence_label"].lower()


def test_localization_uses_s2_water_and_honest_building_heuristic(tmp_path):
    tif_path, preview_path, band_names = _make_s2_fixture(tmp_path)
    tool = ObjectLocalizationAnalyzer()

    water_res = tool.execute(
        {
            "primary_image_path": preview_path,
            "raster_path": tif_path,
            "band_names": band_names,
            "user_query": "locate the water bodies",
            "gsd_m": 10.0,
        }
    )
    assert "NDWI > 0.05" in water_res["natural_language_answer"]
    assert water_res["statistics"]["target_area_hectares"] > 0

    bldg_res = tool.execute(
        {
            "primary_image_path": preview_path,
            "raster_path": tif_path,
            "band_names": band_names,
            "user_query": "where are the buildings?",
            "gsd_m": 10.0,
        }
    )
    assert "edge and brightness heuristic" in bldg_res["natural_language_answer"].lower()
    assert "excluding ndwi water" in bldg_res["natural_language_answer"].lower()
    assert bldg_res["is_baseline"] is True
