from pathlib import Path

import cv2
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
    assert stats["total_changed_hectares"] <= stats["scene_area_hectares"]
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


def test_change_detection_four_intents_produce_distinct_answers_and_overlays(tmp_path: Path):
    from backend.app.utils.sample_generator import generate_sample_datasets
    samples = generate_sample_datasets()
    t1 = str(samples["urban_expansion"]["before"])
    t2 = str(samples["urban_expansion"]["after"])

    analyzer = ChangeDetectionAnalyzer()
    r_gen = analyzer.execute({"primary_image_path": t1, "secondary_image_path": t2, "user_query": "what changed?"})
    r_area = analyzer.execute({"primary_image_path": t1, "secondary_image_path": t2, "user_query": "Calculate changed area"})
    r_urb = analyzer.execute({"primary_image_path": t1, "secondary_image_path": t2, "user_query": "Detect urban expansion"})
    r_veg = analyzer.execute({"primary_image_path": t1, "secondary_image_path": t2, "user_query": "Compare vegetation coverage"})

    # Distinct leading sentences and overlay titles
    leads = {
        r_gen["natural_language_answer"].split(".")[0],
        r_area["natural_language_answer"].split(".")[0],
        r_urb["natural_language_answer"].split(".")[0],
        r_veg["natural_language_answer"].split(".")[0],
    }
    assert len(leads) == 4
    assert "structural-change class, not a verified building count" in r_urb["natural_language_answer"].lower()
    assert r_veg["visual_evidences"][0]["title"] != r_urb["visual_evidences"][0]["title"]
    assert r_gen["visual_evidences"][0]["image_url"] != r_urb["visual_evidences"][0]["image_url"]

    # Underlying totals stay consistent across all 4 questions
    totals = {r["statistics"]["total_change_percentage"] for r in (r_gen, r_area, r_urb, r_veg)}
    assert len(totals) == 1
    assert any("difference map" in ev["title"].lower() and ev["layer_type"] == "heatmap" for ev in r_gen["visual_evidences"])
    for r in (r_gen, r_area, r_urb, r_veg):
        assert "area in hectares unavailable" in r["natural_language_answer"].lower()


def test_radiometric_normalization_suppresses_exposure_drift(tmp_path: Path):
    """Uniform brightness/exposure shift between T1 and T2 should not trigger false change."""
    h, w = 80, 80
    rng = np.random.default_rng(11)
    t1 = rng.integers(50, 140, size=(h, w, 3), dtype=np.uint8)
    # Apply global brightness & contrast shift to T2 (no real land-cover change)
    t2 = np.clip(t1.astype(np.float32) * 0.78 - 12.0, 0, 255).astype(np.uint8)
    p1 = tmp_path / "t1_exp.png"
    p2 = tmp_path / "t2_exp.png"
    Image.fromarray(t1).save(str(p1))
    Image.fromarray(t2).save(str(p2))

    res = ChangeDetectionAnalyzer().execute({
        "primary_image_path": str(p1),
        "secondary_image_path": str(p2),
        "user_query": "Calculate changed area",
        "gsd_m": 10.0,
    })
    assert res["statistics"]["total_changed_hectares"] <= res["statistics"]["scene_area_hectares"]
    assert res["statistics"]["total_change_percentage"] < 2.0
    assert 0.20 <= res["confidence"] <= 0.80
    assert "detection strength" in res["confidence_label"].lower()


def test_pasted_building_block_detected_and_misaligned_coregistered(tmp_path: Path):
    """Pasted building block under lighting shift + misalignment is co-registered and detected."""
    h, w = 240, 240
    rng = np.random.default_rng(42)
    t1 = np.zeros((h, w, 3), dtype=np.uint8)
    # Dry open land + textured forest on left + road
    t1[:, :, 0] = rng.integers(120, 140, size=(h, w))
    t1[:, :, 1] = rng.integers(105, 125, size=(h, w))
    t1[:, :, 2] = rng.integers(80, 100, size=(h, w))
    t1[:100, :80] = [35, 90, 35]  # unchanged forest
    t1[180:200, :] = [95, 95, 98]  # unchanged road

    t2 = t1.copy()
    # Paste dense textured building block in T2 on dry land
    t2[50:110, 120:185] = [210, 208, 205]
    t2[54:106:5, 124:181:5] = [65, 70, 80]

    # Apply lighting drift + 4px translation misalignment
    t2_shift = np.clip(t2.astype(np.float32) * 1.18 - 10.0, 0, 255).astype(np.uint8)
    M = np.float32([[1, 0, 4.0], [0, 1, -3.0]])
    t2_misaligned = cv2.warpAffine(t2_shift, M, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

    p1 = tmp_path / "t1_urb.png"
    p2 = tmp_path / "t2_urb.png"
    Image.fromarray(t1).save(str(p1))
    Image.fromarray(t2_misaligned).save(str(p2))

    res = ChangeDetectionAnalyzer().execute({
        "primary_image_path": str(p1),
        "secondary_image_path": str(p2),
        "user_query": "Detect urban expansion",
    })
    assert res["statistics"]["coregistered"] is True
    assert res["statistics"]["breakdown"]["structural_or_urban_change_pct"] > 1.0
    assert len(res["bounding_boxes"]) >= 1
    assert len(res["bounding_boxes"]) <= 15
    assert 0.20 <= res["confidence"] <= 0.80
    assert "not an accuracy" in res["confidence_rationale"].lower()
    assert "total change:" in res["natural_language_answer"].lower()
