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


# Held-out 15-question evaluation split (unseen phrasings across all 5 categories)
HELD_OUT_ROUTER_BENCHMARK: List[Dict[str, Any]] = [
    {"query": "Measure vegetation greenness and NDVI across this farmland.", "has_secondary": False, "secondary_modality": None, "expected": {"SINGLE_IMAGE_ANALYSIS"}},
    {"query": "Which land cover classes dominate this satellite tile?", "has_secondary": False, "secondary_modality": None, "expected": {"VISUAL_QUESTION_ANSWERING", "SINGLE_IMAGE_ANALYSIS"}},
    {"query": "Outline the agricultural crop fields in this image.", "has_secondary": False, "secondary_modality": None, "expected": {"OBJECT_LOCALIZATION"}},
    {"query": "Find all rivers and lakes in the uploaded raster.", "has_secondary": False, "secondary_modality": None, "expected": {"OBJECT_LOCALIZATION"}},
    {"query": "Calculate surface water percentage using NDWI.", "has_secondary": False, "secondary_modality": None, "expected": {"SINGLE_IMAGE_ANALYSIS"}},
    {"query": "Fuse Sentinel-1 SAR backscatter with optical imagery for coastal flood mapping.", "has_secondary": True, "secondary_modality": "SAR", "expected": {"OPTICAL_SAR_ANALYSIS"}},
    {"query": "Highlight commercial buildings in this city scene.", "has_secondary": False, "secondary_modality": None, "expected": {"OBJECT_LOCALIZATION"}},
    {"query": "Are residential structures dense near the coast?", "has_secondary": False, "secondary_modality": None, "expected": {"VISUAL_QUESTION_ANSWERING"}},
    {"query": "Locate roads and urban blocks in this tile.", "has_secondary": False, "secondary_modality": None, "expected": {"OBJECT_LOCALIZATION"}},
    {"query": "Compare forest canopy before and after 2023.", "has_secondary": True, "secondary_modality": "OPTICAL", "expected": {"CHANGE_DETECTION"}},
    {"query": "Detect urban growth between the two satellite dates.", "has_secondary": True, "secondary_modality": "OPTICAL", "expected": {"CHANGE_DETECTION"}},
    {"query": "How much area changed between T1 and T2?", "has_secondary": True, "secondary_modality": "OPTICAL", "expected": {"CHANGE_DETECTION"}},
    {"query": "Recommend a good movie to watch tonight.", "has_secondary": False, "secondary_modality": None, "expected": {"UNSUPPORTED"}},
    {"query": "Debug my Python sorting algorithm.", "has_secondary": False, "secondary_modality": None, "expected": {"UNSUPPORTED"}},
    {"query": "What is the current stock price of Apple?", "has_secondary": False, "secondary_modality": None, "expected": {"UNSUPPORTED"}},
]


def _run_router_suite(items: List[Dict[str, Any]]) -> Dict[str, Any]:
    correct = 0
    details = []
    for item in items:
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

    total = len(items)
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


def evaluate_router() -> Dict[str, Any]:
    return _run_router_suite(ROUTER_BENCHMARK)


def evaluate_router_held_out() -> Dict[str, Any]:
    return _run_router_suite(HELD_OUT_ROUTER_BENCHMARK)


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


def _extract_patch_features(rgb: np.ndarray) -> np.ndarray:
    """Extract compact RGB + HSV + VARI + Canny edge features (no weights download needed)."""
    r = rgb[:, :, 0].astype(np.float32) / 255.0
    g = rgb[:, :, 1].astype(np.float32) / 255.0
    b = rgb[:, :, 2].astype(np.float32) / 255.0
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    hsv[:, :, 0] /= 180.0
    hsv[:, :, 1] /= 255.0
    hsv[:, :, 2] /= 255.0
    vari = np.clip((g - r) / (g + r - b + 1e-6), -1.0, 1.0)
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    edges = (cv2.Canny(gray, 50, 150) > 0).astype(np.float32)
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3) / 255.0
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3) / 255.0
    grad = np.sqrt(gx * gx + gy * gy)

    feats = []
    for ch in (r, g, b, hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2], vari, grad):
        feats.extend([float(np.mean(ch)), float(np.std(ch))])
    feats.append(float(np.mean(edges)))
    # Color histograms (4 bins per RGB channel = 12)
    for c_idx in range(3):
        hist = cv2.calcHist([rgb], [c_idx], None, [4], [0, 256]).flatten()
        hist = hist / max(float(hist.sum()), 1.0)
        feats.extend(hist.tolist())
    return np.array(feats, dtype=np.float32)


def evaluate_eurosat(eurosat_dir: Path, train_per_class: int = 80, test_per_class: int = 50) -> Dict[str, Any]:
    """
    Evaluate real EuroSAT land-cover classification on a strictly disjoint
    held-out test split (train_per_class train -> linear classifier -> test_per_class test).
    """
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
        }

    import torch
    import torch.nn as nn

    X_train, y_train = [], []
    X_test, y_test = [], []
    class_names = [c.name for c in class_dirs]

    for cls_idx, cdir in enumerate(class_dirs):
        imgs = [p for p in sorted(cdir.iterdir()) if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".tif", ".tiff")]
        need = train_per_class + test_per_class
        imgs = imgs[:need]
        for i, img_path in enumerate(imgs):
            bgr = cv2.imread(str(img_path))
            if bgr is None:
                continue
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            feat = _extract_patch_features(rgb)
            if i < train_per_class:
                X_train.append(feat)
                y_train.append(cls_idx)
            else:
                X_test.append(feat)
                y_test.append(cls_idx)

    if not X_train or not X_test:
        return {"status": "unavailable", "reason": "Insufficient readable EuroSAT images."}

    X_tr = np.stack(X_train)
    X_te = np.stack(X_test)
    mu = X_tr.mean(axis=0, keepdims=True)
    sigma = X_tr.std(axis=0, keepdims=True) + 1e-6
    X_tr_n = torch.tensor((X_tr - mu) / sigma, dtype=torch.float32)
    X_te_n = torch.tensor((X_te - mu) / sigma, dtype=torch.float32)
    y_tr_t = torch.tensor(y_train, dtype=torch.long)
    y_te_np = np.array(y_test, dtype=np.int64)

    torch.manual_seed(42)
    model = nn.Sequential(
        nn.Linear(X_tr_n.shape[1], 64),
        nn.ReLU(),
        nn.Linear(64, len(class_names)),
    )
    opt = torch.optim.Adam(model.parameters(), lr=0.02, weight_decay=1e-4)
    loss_fn = nn.CrossEntropyLoss()
    for _ in range(250):
        opt.zero_grad()
        loss = loss_fn(model(X_tr_n), y_tr_t)
        loss.backward()
        opt.step()

    with torch.no_grad():
        preds = model(X_te_n).argmax(dim=1).numpy()

    total = int(len(y_te_np))
    correct = int(np.sum(preds == y_te_np))
    acc = round(correct / max(total, 1), 4)
    per_class = {}
    for idx, cname in enumerate(class_names):
        mask = y_te_np == idx
        per_class[cname] = {
            "evaluated": int(np.sum(mask)),
            "correct": int(np.sum(preds[mask] == idx)),
        }

    return {
        "status": "evaluated",
        "dataset_path": str(eurosat_dir),
        "train_samples": int(len(y_train)),
        "samples_evaluated": total,
        "correct": correct,
        "accuracy": acc,
        "accuracy_pct": round(acc * 100.0, 2),
        "per_class": per_class,
    }


def evaluate_water_iou(water_dir: Path, max_samples: int = 50) -> Dict[str, Any]:
    """
    Evaluate real water segmentation IoU:
    - Prefers Sentinel-2 GeoTIFFs in water_dir/geotiffs/*.tif (bands: blue, green, red, nir, scl)
      comparing rasterio NDWI > 0.05 against official ESA Sen2Cor SCL Class 6 (Water).
    - Falls back to RGB images/ + masks/ if geotiffs/ is absent.
    """
    tif_dir = water_dir / "geotiffs"
    if tif_dir.exists() and any(tif_dir.glob("*.tif")):
        import rasterio

        ious: List[float] = []
        per_scene: Dict[str, float] = {}
        tif_files = sorted(tif_dir.glob("*.tif"))[:max_samples]
        tiled_mode = len(tif_files) < 10

        for tif_path in tif_files:
            with rasterio.open(str(tif_path)) as src:
                arr = src.read().astype(np.float32)
            if arr.shape[0] < 5:
                continue
            green, nir, scl = arr[1], arr[3], arr[4].astype(np.int32)
            # Mask Sentinel-2 SCL cloud/shadow classes {3, 8, 9, 10} matching SingleImageAnalyzer
            cloud_or_shadow = np.isin(scl, [3, 8, 9, 10])
            valid = np.isfinite(green) & np.isfinite(nir) & ((green + nir) > 0) & (scl > 0) & (~cloud_or_shadow)
            ndwi = np.zeros_like(green, dtype=np.float32)
            ndwi[valid] = (green[valid] - nir[valid]) / (green[valid] + nir[valid] + 1e-6)
            pred_mask = valid & (ndwi > 0.05)
            gt_mask = valid & (scl == 6)

            if tiled_mode:
                h, w = green.shape
                tile_sz = 160
                tile_idx = 0
                for y0 in range(0, h - tile_sz + 1, tile_sz):
                    for x0 in range(0, w - tile_sz + 1, tile_sz):
                        p_sub = pred_mask[y0:y0 + tile_sz, x0:x0 + tile_sz]
                        g_sub = gt_mask[y0:y0 + tile_sz, x0:x0 + tile_sz]
                        v_sub = valid[y0:y0 + tile_sz, x0:x0 + tile_sz]
                        # Evaluate tiles with at least 1% water or valid clear pixels
                        if np.sum(v_sub) < 100 or (np.sum(g_sub) < 50 and np.sum(p_sub) < 50):
                            continue
                        inter = int(np.sum(p_sub & g_sub))
                        union = int(np.sum(p_sub | g_sub))
                        if union > 0:
                            tile_idx += 1
                            iou = inter / union
                            ious.append(iou)
                            per_scene[f"{tif_path.stem}_tile_{tile_idx}"] = round(iou, 4)
            else:
                inter = int(np.sum(pred_mask & gt_mask))
                union = int(np.sum(pred_mask | gt_mask))
                if union > 0:
                    iou = inter / union
                    ious.append(iou)
                    per_scene[tif_path.stem] = round(iou, 4)

        if ious:
            mean_iou = round(float(np.mean(ious)), 4)
            res: Dict[str, Any] = {
                "status": "evaluated",
                "dataset_path": str(tif_dir),
                "ground_truth": "ESA Sentinel-2 SCL Class 6 (Water)",
                "method": "rasterio NDWI > 0.05",
                "samples_evaluated": len(ious),
                "per_scene_iou": per_scene,
                "mean_iou": mean_iou,
                "target_iou": 0.60,
                "passed": mean_iou >= 0.60,
            }
            if tiled_mode:
                res["note"] = f"Evaluated {len(ious)} non-overlapping 160x160 sub-tiles extracted from {len(tif_files)} real Sentinel-2 L2A scenes."
            return res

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
    held_out_res = evaluate_router_held_out()
    eurosat_res = evaluate_eurosat(args.eurosat_dir)
    water_res = evaluate_water_iou(args.water_dir)

    report = {
        "router_evaluation": router_res,
        "router_held_out_evaluation": held_out_res,
        "eurosat_evaluation": eurosat_res,
        "water_iou_evaluation": water_res,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print("\n=== SatQuery AI Benchmark Report ===")
    print(f"{'Metric':<32} | {'Result':<22} | {'Status'}")
    print("-" * 72)
    r_status = "PASS" if router_res["passed"] else "FAIL"
    h_status = "PASS" if held_out_res["passed"] else "FAIL"
    print(f"{'Question Router (30 Qs)':<32} | {router_res['correct']}/{router_res['total_questions']} ({router_res['accuracy_pct']}%){'':<4} | {r_status} (target >= 90%)")
    print(f"{'Router Held-Out (15 Qs)':<32} | {held_out_res['correct']}/{held_out_res['total_questions']} ({held_out_res['accuracy_pct']}%){'':<4} | {h_status} (target >= 90%)")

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
