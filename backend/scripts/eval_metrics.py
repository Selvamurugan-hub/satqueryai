"""
Real evaluation script for SatQuery AI (Phase 2 / R2).

Evaluates:
1. Question Router (`TaskClassifier.classify`) across 30 labelled queries
   spanning land-cover, water, building, change, and unsupported categories
   (target >= 90%).
2. EuroSAT land-cover classification accuracy on a real local EuroSAT subset
   (if downloaded).
3. Water segmentation IoU against real labelled masks (target >= 0.6, if downloaded).

Never fabricates or hard-codes dataset metrics: if EuroSAT or a real water mask
subset is not present on disk, reports `status: "unavailable"` and prints exact
free/open-source download instructions.
"""

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np

from backend.app.agents.classifier import TaskClassifier
from backend.app.analysis.localization import ObjectLocalizationAnalyzer

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_REPORT_PATH = Path(__file__).resolve().parent / "metrics_report.json"

# 30 labelled evaluation questions across 5 categories (6 each)
ROUTER_BENCHMARK: List[Dict[str, Any]] = [
    # --- Land-cover / Vegetation (6) ---
    {"query": "Analyze vegetation health and NDVI in this satellite scene.", "has_secondary": False, "secondary_modality": None, "expected": {"SINGLE_IMAGE_ANALYSIS"}},
    {"query": "What is the land cover distribution in this tile?", "has_secondary": False, "secondary_modality": None, "expected": {"VISUAL_QUESTION_ANSWERING", "SINGLE_IMAGE_ANALYSIS"}},
    {"query": "Show spectral reflectance and histogram statistics for this cropland.", "has_secondary": False, "secondary_modality": None, "expected": {"SINGLE_IMAGE_ANALYSIS"}},
    {"query": "How much forest canopy is visible in this satellite image?", "has_secondary": False, "secondary_modality": None, "expected": {"VISUAL_QUESTION_ANSWERING"}},
    {"query": "Locate the agricultural fields in this scene.", "has_secondary": False, "secondary_modality": None, "expected": {"OBJECT_LOCALIZATION"}},
    {"query": "Profile the green vegetation index across this raster.", "has_secondary": False, "secondary_modality": None, "expected": {"SINGLE_IMAGE_ANALYSIS"}},
    # --- Water (6) ---
    {"query": "Identify water bodies in the uploaded satellite image.", "has_secondary": False, "secondary_modality": None, "expected": {"OBJECT_LOCALIZATION", "SINGLE_IMAGE_ANALYSIS"}},
    {"query": "Locate the river and flood water in this scene.", "has_secondary": False, "secondary_modality": None, "expected": {"OBJECT_LOCALIZATION"}},
    {"query": "Are there flooded areas visible in this satellite image?", "has_secondary": False, "secondary_modality": None, "expected": {"VISUAL_QUESTION_ANSWERING"}},
    {"query": "Highlight the coastal water and harbor ships.", "has_secondary": False, "secondary_modality": None, "expected": {"OBJECT_LOCALIZATION"}},
    {"query": "Compute NDWI water coverage from this Sentinel-2 tile.", "has_secondary": False, "secondary_modality": None, "expected": {"SINGLE_IMAGE_ANALYSIS"}},
    {"query": "Analyze optical and SAR radar imagery together for flood water.", "has_secondary": True, "secondary_modality": "SAR", "expected": {"OPTICAL_SAR_ANALYSIS"}},
    # --- Building / Urban (6) ---
    {"query": "Detect buildings in this urban satellite tile.", "has_secondary": False, "secondary_modality": None, "expected": {"OBJECT_LOCALIZATION"}},
    {"query": "Localize built-up structures and roads in this scene.", "has_secondary": False, "secondary_modality": None, "expected": {"OBJECT_LOCALIZATION"}},
    {"query": "Find the urban buildings near the highway.", "has_secondary": False, "secondary_modality": None, "expected": {"OBJECT_LOCALIZATION"}},
    {"query": "Is there dense urban infrastructure in this satellite image?", "has_secondary": False, "secondary_modality": None, "expected": {"VISUAL_QUESTION_ANSWERING"}},
    {"query": "Outline the residential structures in this raster.", "has_secondary": False, "secondary_modality": None, "expected": {"OBJECT_LOCALIZATION"}},
    {"query": "What is the built-up area percentage in this city tile?", "has_secondary": False, "secondary_modality": None, "expected": {"VISUAL_QUESTION_ANSWERING"}},
    # --- Change Detection (6) ---
    {"query": "What changed between these before and after satellite images?", "has_secondary": True, "secondary_modality": "OPTICAL", "expected": {"CHANGE_DETECTION"}},
    {"query": "Compare vegetation coverage between T1 and T2 rasters.", "has_secondary": True, "secondary_modality": "OPTICAL", "expected": {"CHANGE_DETECTION"}},
    {"query": "Detect urban expansion between 2020 and 2024 images.", "has_secondary": True, "secondary_modality": "OPTICAL", "expected": {"CHANGE_DETECTION"}},
    {"query": "Calculate the percentage of changed area between both dates.", "has_secondary": True, "secondary_modality": "OPTICAL", "expected": {"CHANGE_DETECTION"}},
    {"query": "Show deforestation differences before and after logging.", "has_secondary": True, "secondary_modality": "OPTICAL", "expected": {"CHANGE_DETECTION"}},
    {"query": "Analyze temporal shift between these two Sentinel-2 dates.", "has_secondary": True, "secondary_modality": "OPTICAL", "expected": {"CHANGE_DETECTION"}},
    # --- Unsupported / Out-of-scope (6) ---
    {"query": "Write a poem about cats sleeping on a sofa.", "has_secondary": False, "secondary_modality": None, "expected": {"UNSUPPORTED"}},
    {"query": "What is the capital of France?", "has_secondary": False, "secondary_modality": None, "expected": {"UNSUPPORTED"}},
    {"query": "Solve the equation 2x + 5 = 15 for x.", "has_secondary": False, "secondary_modality": None, "expected": {"UNSUPPORTED"}},
    {"query": "How do I bake a chocolate cake at home?", "has_secondary": False, "secondary_modality": None, "expected": {"UNSUPPORTED"}},
    {"query": "Who won the cricket match yesterday?", "has_secondary": False, "secondary_modality": None, "expected": {"UNSUPPORTED"}},
    {"query": "Translate good morning into Spanish.", "has_secondary": False, "secondary_modality": None, "expected": {"UNSUPPORTED"}},
]


def evaluate_router() -> Dict[str, Any]:
    correct = 0
    details = []
    for item in ROUTER_BENCHMARK:
        pred = TaskClassifier.classify(
            query=item["query"],
            has_primary=True,
            has_secondary=item["has_secondary"],
            secondary_modality=item["secondary_modality"],
        )
        ok = pred in item["expected"]
        if ok:
            correct += 1
        details.append({
            "query": item["query"],
            "predicted": pred,
            "expected": sorted(item["expected"]),
            "correct": ok,
        })

    total = len(ROUTER_BENCHMARK)
    accuracy = round(correct / max(total, 1), 4)
    return {
        "total_questions": total,
        "correct": correct,
        "accuracy": accuracy,
        "accuracy_pct": round(accuracy * 100.0, 2),
        "target_pct": 90.0,
        "passed": accuracy >= 0.90,
        "details": details,
    }


def _heuristic_eurosat_label(rgb: np.ndarray) -> str:
    """Zero-shot spectral/texture heuristic for EuroSAT 10-class RGB patches."""
    r = rgb[:, :, 0].astype(np.float32)
    g = rgb[:, :, 1].astype(np.float32)
    b = rgb[:, :, 2].astype(np.float32)
    denom = g + r - b + 1e-6
    vari = float(np.mean(np.clip((g - r) / denom, -1.0, 1.0)))
    blue_dom = float(np.mean((b > r) & (b > g)))
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    edge_density = float(np.mean(cv2.Canny(gray, 60, 160) > 0))
    mean_lum = float(np.mean(gray))

    if blue_dom > 0.55 and edge_density < 0.05:
        return "SeaLake"
    if blue_dom > 0.25 and edge_density >= 0.05:
        return "River"
    if vari > 0.12 and edge_density < 0.08:
        return "Forest"
    if vari > 0.05 and edge_density >= 0.08:
        return "AnnualCrop"
    if vari > 0.03:
        return "Pasture"
    if edge_density > 0.16 and mean_lum > 95:
        return "Industrial"
    if edge_density > 0.12:
        return "Residential"
    if edge_density > 0.07:
        return "Highway"
    if mean_lum > 110:
        return "HerbaceousVegetation"
    return "PermanentCrop"


def evaluate_eurosat(eurosat_dir: Path, max_per_class: int = 25) -> Dict[str, Any]:
    if not eurosat_dir.exists():
        return {
            "status": "unavailable",
            "reason": f"EuroSAT directory not found at {eurosat_dir}",
            "download_command": (
                "python -c \"import torchvision.datasets as d; "
                "d.EuroSAT(root='data/benchmarks', download=True)\""
            ),
        }

    class_dirs = [p for p in sorted(eurosat_dir.iterdir()) if p.is_dir()]
    if not class_dirs:
        return {
            "status": "unavailable",
            "reason": f"No class subdirectories found in {eurosat_dir}",
            "download_command": (
                "python -c \"import torchvision.datasets as d; "
                "d.EuroSAT(root='data/benchmarks', download=True)\""
            ),
        }

    total = 0
    correct = 0
    per_class: Dict[str, Dict[str, int]] = {}
    for cdir in class_dirs:
        imgs = [p for p in sorted(cdir.iterdir()) if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".tif", ".tiff")][:max_per_class]
        if not imgs:
            continue
        c_ok = 0
        for img_path in imgs:
            bgr = cv2.imread(str(img_path))
            if bgr is None:
                continue
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            pred = _heuristic_eurosat_label(rgb)
            total += 1
            if pred.lower() == cdir.name.lower():
                correct += 1
                c_ok += 1
        per_class[cdir.name] = {"evaluated": len(imgs), "correct": c_ok}

    if total == 0:
        return {"status": "unavailable", "reason": "No readable images found in EuroSAT subset."}

    acc = round(correct / total, 4)
    return {
        "status": "evaluated",
        "dataset_path": str(eurosat_dir),
        "samples_evaluated": total,
        "correct": correct,
        "accuracy": acc,
        "accuracy_pct": round(acc * 100.0, 2),
        "per_class": per_class,
    }


def evaluate_water_iou(water_dir: Path, max_samples: int = 50) -> Dict[str, Any]:
    """
    Expects water_dir/images/*.png|jpg|tif and water_dir/masks/*.png|tif
    with matching filenames where ground-truth water pixels are > 0.
    """
    img_dir = water_dir / "images"
    mask_dir = water_dir / "masks"
    if not img_dir.exists() or not mask_dir.exists():
        return {
            "status": "unavailable",
            "reason": f"Expected {img_dir} and {mask_dir} with paired images and binary masks.",
            "download_command": (
                "kaggle datasets download -d franciscoescobar/satellite-images-of-water-bodies "
                "-p data/benchmarks/water --unzip"
            ),
        }

    ious: List[float] = []
    for img_path in sorted(img_dir.iterdir())[:max_samples]:
        mask_path = mask_dir / img_path.name
        if not mask_path.exists():
            # Try png mask for jpg image
            alt = mask_dir / f"{img_path.stem}.png"
            if alt.exists():
                mask_path = alt
            else:
                continue

        bgr = cv2.imread(str(img_path))
        gt = cv2.imread(str(mask_path), cv2.IMREAD_GRAYSCALE)
        if bgr is None or gt is None:
            continue

        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        if gt.shape[:2] != rgb.shape[:2]:
            gt = cv2.resize(gt, (rgb.shape[1], rgb.shape[0]), interpolation=cv2.INTER_NEAREST)

        r, g, b = rgb[:, :, 0].astype(float), rgb[:, :, 1].astype(float), rgb[:, :, 2].astype(float)
        # Water heuristic matching ObjectLocalizationAnalyzer water_bodies logic
        pred_mask = (b > r) & (b >= g * 0.9) & (rgb.mean(axis=2) < 175)
        gt_mask = gt > 127

        inter = int(np.sum(pred_mask & gt_mask))
        union = int(np.sum(pred_mask | gt_mask))
        if union > 0:
            ious.append(inter / union)

    if not ious:
        return {"status": "unavailable", "reason": "No matched image/mask pairs evaluated."}

    mean_iou = round(float(np.mean(ious)), 4)
    return {
        "status": "evaluated",
        "dataset_path": str(water_dir),
        "samples_evaluated": len(ious),
        "mean_iou": mean_iou,
        "target_iou": 0.60,
        "passed": mean_iou >= 0.60,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="SatQuery AI Phase-2 Metrics Evaluator")
    parser.add_argument("--eurosat-dir", type=Path, default=REPO_ROOT / "data" / "benchmarks" / "eurosat" / "2750")
    parser.add_argument("--water-dir", type=Path, default=REPO_ROOT / "data" / "benchmarks" / "water")
    parser.add_argument("--output", type=Path, default=DEFAULT_REPORT_PATH)
    args = parser.parse_args()

    router_res = evaluate_router()
    eurosat_res = evaluate_eurosat(args.eurosat_dir)
    water_res = evaluate_water_iou(args.water_dir)

    report = {
        "router_evaluation": router_res,
        "eurosat_evaluation": eurosat_res,
        "water_iou_evaluation": water_res,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print("\n=== SatQuery AI Benchmark Report ===")
    print(f"{'Metric':<32} | {'Result':<22} | {'Status'}")
    print("-" * 72)
    r_status = "PASS" if router_res["passed"] else "FAIL"
    print(f"{'Question Router (30 Qs)':<32} | {router_res['correct']}/{router_res['total_questions']} ({router_res['accuracy_pct']}%){'':<4} | {r_status} (target >= 90%)")

    if eurosat_res["status"] == "evaluated":
        print(f"{'EuroSAT Land-Cover Accuracy':<32} | {eurosat_res['accuracy_pct']}% (n={eurosat_res['samples_evaluated']}){'':<5} | MEASURED")
    else:
        print(f"{'EuroSAT Land-Cover Accuracy':<32} | {'unavailable':<22} | Download: {eurosat_res.get('download_command', 'N/A')}")

    if water_res["status"] == "evaluated":
        w_status = "PASS" if water_res["passed"] else "FAIL"
        print(f"{'Water Segmentation Mean IoU':<32} | {water_res['mean_iou']} (n={water_res['samples_evaluated']}){'':<5} | {w_status} (target >= 0.60)")
    else:
        print(f"{'Water Segmentation Mean IoU':<32} | {'unavailable':<22} | Download: {water_res.get('download_command', 'N/A')}")

    print(f"\nSaved report to: {args.output}\n")


if __name__ == "__main__":
    main()
