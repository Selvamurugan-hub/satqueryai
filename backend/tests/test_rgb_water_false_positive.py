from pathlib import Path
import cv2
import numpy as np

from backend.app.agents.controller import agent_controller
from backend.app.utils.sample_generator import generate_sample_datasets


def _make_urban_forest_no_water_image(path: Path) -> str:
    """Create a synthetic RGB aerial image with urban buildings, dark forest canopy, and shadows (no water)."""
    h, w = 400, 400
    rng = np.random.default_rng(7)
    # Dark green textured forest canopy on left half
    img = np.zeros((h, w, 3), dtype=np.uint8)
    img[:, :200, 0] = rng.integers(15, 45, size=(h, 200))   # R
    img[:, :200, 1] = rng.integers(45, 95, size=(h, 200))   # G (green dominant)
    img[:, :200, 2] = rng.integers(15, 40, size=(h, 200))   # B
    # Dark shadows along building edges (low brightness, neutral gray/black)
    img[60:90, 220:360] = [14, 15, 18]
    # Bright concrete/roof urban buildings on right half
    img[90:180, 220:340] = [205, 200, 195]
    img[220:320, 240:360] = [180, 175, 170]
    cv2.imwrite(str(path), cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
    return str(path)


def test_urban_forest_no_water_false_positive(tmp_path: Path):
    img_path = _make_urban_forest_no_water_image(tmp_path / "urban_forest.png")
    res = agent_controller.process_query(
        query="Identify water bodies",
        primary_image_path=img_path,
    )
    assert res["task_type"] == "OBJECT_LOCALIZATION"
    ans_low = res["natural_language_answer"].lower()
    assert "no water found by the rgb colour check" in ans_low
    assert "no water" in ans_low
    assert "sentinel-2 geotiff (explore page)" in ans_low
    assert res["statistics"]["hectares_available"] is False
    assert "target_area_hectares" not in res["statistics"]
    assert res["statistics"]["total_coverage_pct"] == 0.0
    assert "hectares unavailable: no ground resolution" in ans_low
    assert res["bounding_boxes"] == []
    assert res["visual_evidences"] == []
    assert res["confidence"] <= 0.40
    assert "indicative only" in res["confidence_label"].lower()
    assert "rgb heuristic, no nir band, indicative only" in res["confidence_rationale"].lower()


def test_real_water_samples_still_detected():
    samples = generate_sample_datasets()
    for key, sub in [("coastal_harbor_sar", "optical"), ("disaster_flood", "after")]:
        res = agent_controller.process_query(
            query="Identify water bodies",
            primary_image_path=str(samples[key][sub]),
        )
        assert res["task_type"] == "OBJECT_LOCALIZATION"
        assert res["statistics"]["hectares_available"] is False
        assert "target_area_hectares" not in res["statistics"]
        assert res["statistics"]["total_coverage_pct"] > 0
        assert len(res["bounding_boxes"]) > 0
        assert res["confidence"] <= 0.60
        assert "rgb heuristic, no nir band, indicative only" in res["confidence_rationale"].lower()


def test_turbid_green_grey_elongated_river_detected(tmp_path: Path):
    """Smooth elongated green-grey turbid river should be detected (>5%) while forest/buildings stay excluded."""
    h, w = 400, 400
    rng = np.random.default_rng(19)
    img = np.zeros((h, w, 3), dtype=np.uint8)
    # Textured forest on left/right banks
    img[:, :, 0] = rng.integers(25, 55, size=(h, w))
    img[:, :, 1] = rng.integers(60, 110, size=(h, w))
    img[:, :, 2] = rng.integers(25, 50, size=(h, w))
    # Smooth elongated turbid green-grey river running vertically down the center (width=60 -> 15% of scene)
    img[:, 170:230, 0] = 115
    img[:, 170:230, 1] = 132
    img[:, 170:230, 2] = 128

    p = tmp_path / "turbid_river.png"
    cv2.imwrite(str(p), cv2.cvtColor(img, cv2.COLOR_RGB2BGR))

    res = agent_controller.process_query(
        query="identify water bodies",
        primary_image_path=str(p),
    )
    assert res["task_type"] == "OBJECT_LOCALIZATION"
    assert res["statistics"]["total_coverage_pct"] > 5.0
    assert res["confidence"] <= 0.60
    assert "indicative only" in res["confidence_rationale"].lower()


def test_false_colour_dark_river_detected_and_warned(tmp_path: Path):
    """False-colour Sentinel composite with dark navy/black winding river detects 'possible water (dark)' and warns."""
    h, w = 400, 400
    img = np.zeros((h, w, 3), dtype=np.uint8)
    # Bright magenta/red false-colour vegetation fields + cyan/purple bare fields
    img[:, :200] = [215, 35, 115]
    img[:, 200:] = [180, 40, 210]
    # Draw a winding dark navy/black river diagonally across the scene
    pts = np.array([[40, 20], [130, 110], [210, 210], [290, 310], [360, 385]], dtype=np.int32)
    cv2.polylines(img, [pts], isClosed=False, color=(14, 15, 16), thickness=28)

    p = tmp_path / "false_colour_dark_river.png"
    cv2.imwrite(str(p), cv2.cvtColor(img, cv2.COLOR_RGB2BGR))

    res = agent_controller.process_query(
        query="how much water area?",
        primary_image_path=str(p),
    )
    assert res["task_type"] == "VISUAL_QUESTION_ANSWERING"
    assert res["confidence"] <= 0.40
    assert "indicative only" in res["confidence_label"].lower()
    assert res["statistics"]["false_colour_warning"] is True
    ans_low = res["natural_language_answer"].lower()
    assert "possible water (dark)" in ans_low
    assert "colours look non-natural; colour-based results may be wrong" in ans_low
    assert len(res["bounding_boxes"]) >= 1
    assert any("possible water (dark)" in b["label"].lower() for b in res["bounding_boxes"])


def test_false_colour_no_water_gives_honest_rgb_disclaimer_and_warning(tmp_path: Path):
    """False-colour RGB without detectable water must not claim 'no water' and must warn about non-natural colours."""
    h, w = 300, 300
    img = np.zeros((h, w, 3), dtype=np.uint8)
    img[:, :150] = [220, 40, 120]  # magenta
    img[:, 150:] = [170, 30, 200]  # purple
    p = tmp_path / "false_colour_dry.png"
    cv2.imwrite(str(p), cv2.cvtColor(img, cv2.COLOR_RGB2BGR))

    res = agent_controller.process_query(
        query="how much water area?",
        primary_image_path=str(p),
    )
    assert res["confidence"] <= 0.40
    assert "indicative only" in res["confidence_label"].lower()
    ans_low = res["natural_language_answer"].lower()
    assert "no water found by the rgb colour check" in ans_low
    assert "colours look non-natural; colour-based results may be wrong" in ans_low
    assert res["bounding_boxes"] == []
