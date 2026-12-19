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
    assert "no significant built-up area detected" in bldg_res["natural_language_answer"].lower()
    assert "indicative only" in bldg_res["confidence_rationale"].lower()
    assert bldg_res["confidence"] <= 0.60
    assert bldg_res["is_baseline"] is True


def test_localization_multiband_builtup_excludes_soil_veg_water_and_caps_boxes(tmp_path):
    """Synthetic 6-band Sentinel-2 GeoTIFF with built-up, bare-soil, vegetation, and water patches."""
    h, w = 100, 100  # 10,000 px
    arr = np.zeros((6, h, w), dtype=np.uint16)
    arr[0, :, :] = 400   # blue
    arr[1, :, :] = 650   # green
    arr[2, :, :] = 400   # red
    arr[3, :, :] = 3200  # nir (vegetation)
    arr[4, :, :] = 900   # swir16
    arr[5, :, :] = 4     # scl (veg)

    # Water patch (top-right): high green, very low NIR
    arr[0, :30, 60:] = 700
    arr[1, :30, 60:] = 1500
    arr[2, :30, 60:] = 500
    arr[3, :30, 60:] = 200
    arr[4, :30, 60:] = 150
    arr[5, :30, 60:] = 6  # scl water

    # Bare soil patch (bottom-left): high SWIR + high Red -> high BSI (> 0.18)
    arr[0, 60:, :40] = 600
    arr[1, 60:, :40] = 1100
    arr[2, 60:, :40] = 1900
    arr[3, 60:, :40] = 1600
    arr[4, 60:, :40] = 3200
    arr[5, 60:, :40] = 5  # scl bare soil

    # Built-up patch (center 18x18 = 324 px = 3.24% <= 5%): SWIR > NIR, NDBI > 0, BSI < 0.18
    arr[0, 40:58, 40:58] = 1200
    arr[1, 40:58, 40:58] = 1300
    arr[2, 40:58, 40:58] = 1350
    arr[3, 40:58, 40:58] = 1400
    arr[4, 40:58, 40:58] = 2100
    arr[5, 40:58, 40:58] = 5

    tif_path = tmp_path / "s2_6band.tif"
    with rasterio.open(
        tif_path,
        "w",
        driver="GTiff",
        height=h,
        width=w,
        count=6,
        dtype=np.uint16,
        crs="EPSG:4326",
        transform=from_bounds(80.2, 13.5, 80.21, 13.51, w, h),
    ) as dst:
        dst.write(arr)

    rgb = np.full((h, w, 3), [50, 120, 50], dtype=np.uint8)
    rgb[40:58, 40:58] = [190, 190, 195]
    rgb[42:56:2, 42:56:2] = [80, 80, 85]
    rgb[60:, :40] = [170, 120, 80]
    preview_path = tmp_path / "s2_6band_preview.png"
    cv2.imwrite(str(preview_path), cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))

    res = ObjectLocalizationAnalyzer().execute({
        "primary_image_path": str(preview_path),
        "raster_path": str(tif_path),
        "band_names": ["blue", "green", "red", "nir", "swir16", "scl"],
        "user_query": "where are the buildings?",
        "gsd_m": 10.0,
    })
    assert "ndbi/ndvi spectral index on sentinel-2 bands" in res["natural_language_answer"].lower()
    assert res["confidence"] <= 0.70
    assert 1 <= len(res["bounding_boxes"]) <= 20
    for b in res["bounding_boxes"]:
        x1, y1, x2, y2 = b["box"]
        assert (x2 - x1) * (y2 - y1) <= h * w * 0.05
        assert x1 >= 30 and y1 >= 30 and x2 <= 65 and y2 <= 65


def test_rgb_only_buildings_low_confidence_no_hectares_and_15pct_guard(tmp_path):
    """Plain RGB image (no raster_path, no GSD) caps conf <= 0.40, omits hectares, and suppresses >15% noisy detections."""
    # Case A: modest compact bright building block (~2.5% of 300x300)
    h, w = 300, 300
    img = np.full((h, w, 3), [35, 95, 35], dtype=np.uint8)  # forest/veg background
    img[120:165, 120:165] = [195, 195, 200]  # 45x45 = 2.25% concrete roof
    img[125:160:3, 125:160:3] = [85, 85, 90]
    p_ok = tmp_path / "rgb_modest.png"
    cv2.imwrite(str(p_ok), cv2.cvtColor(img, cv2.COLOR_RGB2BGR))

    res_ok = ObjectLocalizationAnalyzer().execute({
        "primary_image_path": str(p_ok),
        "user_query": "where are the buildings?",
    })
    assert res_ok["confidence"] <= 0.40
    assert len(res_ok["bounding_boxes"]) <= 10
    assert res_ok["statistics"]["hectares_available"] is False
    assert "target_area_hectares" not in res_ok["statistics"]
    assert "hectares unavailable: no ground resolution" in res_ok["natural_language_answer"].lower()
    assert "unreliable (no swir band)" in res_ok["natural_language_answer"].lower()

    # Case B: dense high-edge bright neutral concrete grid (>15% built-up fraction) -> suppressed with 0 boxes
    dense = np.full((h, w, 3), [35, 95, 35], dtype=np.uint8)
    dense[30:240, 30:240] = [195, 195, 200]
    dense[30:240:4, 30:240:4] = [80, 80, 85]
    p_noisy = tmp_path / "rgb_noisy.png"
    cv2.imwrite(str(p_noisy), cv2.cvtColor(dense, cv2.COLOR_RGB2BGR))
    res_noisy = ObjectLocalizationAnalyzer().execute({
        "primary_image_path": str(p_noisy),
        "user_query": "where are the buildings?",
    })
    assert res_noisy["bounding_boxes"] == []
    assert res_noisy["confidence"] <= 0.40
    assert "no reliable building detection on this image" in res_noisy["natural_language_answer"].lower()
