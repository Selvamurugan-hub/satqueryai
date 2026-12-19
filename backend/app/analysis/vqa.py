import os
import uuid
import re
from typing import Dict, Any, List, Optional, Tuple
from pathlib import Path
import numpy as np
import cv2
import rasterio

from backend.app.core.config import settings
from backend.app.analysis.base import AnalysisTool, tool_registry
from backend.app.utils.geo import get_pixel_area_m2, pixels_to_hectares

SCL_CLOUD_SHADOW_CLASSES = [3, 8, 9, 10]
NDWI_WATER_THRESHOLD = 0.05  # Matches backend/scripts/eval_metrics.py
NDVI_VEG_THRESHOLD = 0.2


def detect_false_colour_rgb(rgb: np.ndarray) -> bool:
    """
    Detect false-colour or non-natural-colour RGB uploads (e.g., NIR-R-G or SWIR composites):
    high fraction of saturated unnatural hues (magenta/pink/purple/crimson) or high colour variance
    without a dominant natural green/brown/blue/neutral distribution.
    """
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    hue = hsv[:, :, 0]
    sat = hsv[:, :, 1]

    # Magenta / purple / hot-pink / neon-red hues rarely dominate natural Earth RGB scenes
    unnatural_hue = (sat >= 50) & ((hue >= 132) | (hue <= 7))
    unnatural_frac = float(np.mean(unnatural_hue))

    natural_or_neutral = (sat < 40) | ((hue >= 8) & (hue <= 130))
    natural_frac = float(np.mean(natural_or_neutral))

    rgb_std = float(np.std(rgb.astype(np.float32)))
    return bool(unnatural_frac >= 0.12 or (natural_frac < 0.78 and rgb_std > 48.0))


def detect_rgb_water_components(rgb: np.ndarray) -> Tuple[np.ndarray, np.ndarray, bool]:
    """
    RGB-only water heuristic (used only when no multispectral raster_path exists).
    Returns (standard_water_mask, dark_water_candidate_mask, is_false_colour).
    - Pass A (blue/clear water): B >= R, B >= G * 0.95, Hue 170-260 deg (H 85..130), S >= 35, V >= 25, local std < 18.
    - Pass B (turbid green-grey river water): smooth texture (local std < 11), non-shadow brightness (V 60..215),
      pale green-grey/cyan hue (H 45..130, S 12..110), distinct from bright green vegetation and warm soil,
      plus elongated river shape (aspect >= 2.2) or large >= 1.5% extent.
    - Pass C (conservative dark-water candidates): very dark (V 5..65), low-saturation (S <= 85),
      smooth (local std < 5.5), not dark green canopy, large (>= 1.5% of image) and either >= 4% extent
      or elongated winding river (aspect >= 2.2, bbox fill_ratio < 0.85) so rectangular building shadows
      and textured canopy stay excluded.
    """
    h, w = rgb.shape[:2]
    total_px = max(h * w, 1)
    r = rgb[:, :, 0].astype(np.float32)
    g = rgb[:, :, 1].astype(np.float32)
    b = rgb[:, :, 2].astype(np.float32)

    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    hue = hsv[:, :, 0]
    sat = hsv[:, :, 1]
    val = hsv[:, :, 2]

    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)
    local_mean = cv2.blur(gray, (7, 7))
    local_sq_mean = cv2.blur(gray * gray, (7, 7))
    local_std = np.sqrt(np.maximum(0.0, local_sq_mean - local_mean * local_mean))

    vari = (g - r) / (g + r - b + 1e-6)

    # Pass A: classic blue water
    blue_raw = (
        (b >= r)
        & (b >= g * 0.95)
        & (hue >= 85)
        & (hue <= 130)
        & (sat >= 35)
        & (val >= 25)
        & (local_std < 18.0)
    ).astype(np.uint8) * 255
    blue_raw = cv2.morphologyEx(blue_raw, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))

    # Pass B: turbid green-grey smooth river water
    turbid_raw = (
        (local_std < 11.0)
        & (val >= 60)
        & (val <= 215)
        & (hue >= 45)
        & (hue <= 130)
        & (sat >= 12)
        & (sat <= 110)
        & (vari < 0.22)
        & (b >= r * 0.85)
    ).astype(np.uint8) * 255
    turbid_raw = cv2.morphologyEx(turbid_raw, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))

    min_cc_area = max(50, int(total_px * 0.002))
    standard_mask = np.zeros((h, w), dtype=bool)

    n_b, lbl_b, st_b, _ = cv2.connectedComponentsWithStats(blue_raw, connectivity=8)
    for lbl in range(1, n_b):
        if st_b[lbl, cv2.CC_STAT_AREA] >= min_cc_area:
            standard_mask[lbl_b == lbl] = True

    n_t, lbl_t, st_t, _ = cv2.connectedComponentsWithStats(turbid_raw, connectivity=8)
    for lbl in range(1, n_t):
        area = int(st_t[lbl, cv2.CC_STAT_AREA])
        if area < min_cc_area:
            continue
        bw = max(int(st_t[lbl, cv2.CC_STAT_WIDTH]), 1)
        bh = max(int(st_t[lbl, cv2.CC_STAT_HEIGHT]), 1)
        aspect = max(bw, bh) / min(bw, bh)
        if aspect >= 2.2 or area >= int(total_px * 0.015):
            standard_mask[lbl_t == lbl] = True

    # Pass C: conservative dark-water candidate rule (exclude shadows & dark canopy)
    not_dark_green_canopy = ~((g > r + 10.0) & (g > b + 10.0))
    dark_raw = (
        (val >= 5)
        & (val <= 65)
        & (sat <= 85)
        & (local_std < 5.5)
        & not_dark_green_canopy
        & (~standard_mask)
    ).astype(np.uint8) * 255
    dark_raw = cv2.morphologyEx(dark_raw, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))

    dark_mask = np.zeros((h, w), dtype=bool)
    min_dark_area = max(600, int(total_px * 0.015))
    n_d, lbl_d, st_d, _ = cv2.connectedComponentsWithStats(dark_raw, connectivity=8)
    for lbl in range(1, n_d):
        area = int(st_d[lbl, cv2.CC_STAT_AREA])
        if area < min_dark_area:
            continue
        bw = max(int(st_d[lbl, cv2.CC_STAT_WIDTH]), 1)
        bh = max(int(st_d[lbl, cv2.CC_STAT_HEIGHT]), 1)
        aspect = max(bw, bh) / min(bw, bh)
        fill_ratio = area / max(float(bw * bh), 1.0)
        if area >= int(total_px * 0.04) or (aspect >= 2.2 and fill_ratio < 0.85):
            dark_mask[lbl_d == lbl] = True

    return standard_mask, dark_mask, detect_false_colour_rgb(rgb)


def detect_rgb_water_mask(rgb: np.ndarray) -> np.ndarray:
    """Backwards-compatible wrapper returning combined RGB standard + dark-water candidate mask."""
    standard_mask, dark_mask, _ = detect_rgb_water_components(rgb)
    return standard_mask | dark_mask


def _read_s2_spectral_masks(
    raster_path: Optional[str],
    band_names: Optional[List[str]],
) -> Optional[Dict[str, Any]]:
    """
    Read real Sentinel-2 bands via rasterio, mask SCL cloud/shadow classes {3,8,9,10},
    and compute NDWI (water > 0.05), NDVI (vegetation > 0.2), and optional NDBI (built-up > 0.0) masks.
    Returns None if raster_path is missing or lacks required bands.
    """
    if not raster_path or not os.path.exists(raster_path):
        return None
    try:
        with rasterio.open(str(raster_path)) as src:
            arr = src.read().astype(np.float32)
            nodata = src.nodata
    except Exception:
        return None

    names = [str(n).lower() for n in (band_names or [])]
    if not names and arr.shape[0] >= 5:
        names = ["blue", "green", "red", "nir", "scl"]
    if len(names) < arr.shape[0]:
        return None
    if "green" not in names or "nir" not in names:
        return None

    green = arr[names.index("green")]
    nir = arr[names.index("nir")]
    r_h, r_w = green.shape
    total_px = r_h * r_w

    base_valid = np.isfinite(green) & np.isfinite(nir)
    if nodata is not None:
        base_valid &= (green != nodata) & (nir != nodata)

    cloud_masked_pct = 0.0
    scl_excluded_mask = np.zeros((r_h, r_w), dtype=bool)
    if "scl" in names:
        scl = arr[names.index("scl")].astype(np.int32)
        cloud_or_shadow = np.isin(scl, SCL_CLOUD_SHADOW_CLASSES)
        scl_excluded_mask = cloud_or_shadow | (scl <= 0)
        cloud_masked_pct = round(float(np.mean(cloud_or_shadow) * 100.0), 2)
        base_valid &= (scl > 0) & (~cloud_or_shadow)

    valid_w = base_valid & ((green + nir) > 0)
    ndwi = np.zeros((r_h, r_w), dtype=np.float32)
    ndwi[valid_w] = (green[valid_w] - nir[valid_w]) / (green[valid_w] + nir[valid_w] + 1e-6)
    water_mask = valid_w & (ndwi > NDWI_WATER_THRESHOLD)

    veg_mask = None
    mean_ndvi = None
    if "red" in names:
        red = arr[names.index("red")]
        valid_v = base_valid & np.isfinite(red) & ((nir + red) > 0)
        if nodata is not None:
            valid_v &= (red != nodata)
        ndvi = np.zeros((r_h, r_w), dtype=np.float32)
        ndvi[valid_v] = (nir[valid_v] - red[valid_v]) / (nir[valid_v] + red[valid_v] + 1e-6)
        veg_mask = valid_v & (ndvi > NDVI_VEG_THRESHOLD)
        mean_ndvi = round(float(np.mean(ndvi[valid_v])) if np.any(valid_v) else 0.0, 4)

    built_mask = None
    mean_ndbi = None
    swir_name = "swir16" if "swir16" in names else ("swir22" if "swir22" in names else None)
    if swir_name is not None:
        swir = arr[names.index(swir_name)]
        valid_b = base_valid & np.isfinite(swir) & ((swir + nir) > 0)
        if nodata is not None:
            valid_b &= (swir != nodata)
        ndbi = np.zeros((r_h, r_w), dtype=np.float32)
        ndbi[valid_b] = (swir[valid_b] - nir[valid_b]) / (swir[valid_b] + nir[valid_b] + 1e-6)
        built_mask = valid_b & (ndbi > 0.0)
        mean_ndbi = round(float(np.mean(ndbi[valid_b])) if np.any(valid_b) else 0.0, 4)

    return {
        "water_mask": water_mask,
        "veg_mask": veg_mask,
        "built_mask": built_mask,
        "scl_excluded_mask": scl_excluded_mask,
        "mean_ndwi": round(float(np.mean(ndwi[valid_w])) if np.any(valid_w) else 0.0, 4),
        "mean_ndvi": mean_ndvi,
        "mean_ndbi": mean_ndbi,
        "cloud_masked_pct": cloud_masked_pct,
        "valid_pixels": int(np.sum(base_valid)),
        "total_pixels": total_px,
        "shape": (r_h, r_w),
    }

class VQAAnalyzer(AnalysisTool):
    name = "VQAAnalyzer"
    description = "Visual Question Answering (VQA) engine for remote sensing rasters combining spatial query parsing, radiometric feature extraction, and visual reasoning."
    is_baseline = True

    def can_handle(self, task_type: str) -> bool:
        return task_type == "VISUAL_QUESTION_ANSWERING"

    def execute(self, inputs: Dict[str, Any], parameters: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        image_path = inputs.get("primary_image_path")
        user_query = (inputs.get("user_query") or "").strip()

        if not image_path or not os.path.exists(image_path):
            raise ValueError("Primary image is required for Visual Question Answering.")

        img = cv2.imread(str(image_path))
        if img is None:
            raise ValueError("Could not decode image file.")

        h, w = img.shape[:2]
        total_pixels = w * h
        rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

        r = rgb[:, :, 0].astype(float)
        g = rgb[:, :, 1].astype(float)
        b = rgb[:, :, 2].astype(float)

        # 1. Feature Metrics Extraction (prefer real Sentinel-2 GeoTIFF bands via rasterio)
        raster_path = inputs.get("raster_path")
        band_names = inputs.get("band_names")
        s2 = _read_s2_spectral_masks(raster_path, band_names)
        pixel_area_m2 = get_pixel_area_m2(raster_path, inputs.get("gsd_m"))
        using_raster = s2 is not None

        # RGB fallback metrics (always computed for bare soil & fallback classes)
        denom_vari = g + r - b
        denom_vari[denom_vari == 0] = 1e-6
        vari = (g - r) / denom_vari
        edges = cv2.Canny(gray, 50, 150)
        edge_pct = round(float((np.sum(edges > 0) / total_pixels) * 100), 2)
        soil_mask = (r > g) & (g > b) & (gray > 100)
        soil_pct = round(float((np.sum(soil_mask) / total_pixels) * 100), 2)

        def _resize_mask_to_preview(m: np.ndarray) -> np.ndarray:
            m_u8 = m.astype(np.uint8)
            if m_u8.shape[:2] != (h, w):
                m_u8 = cv2.resize(m_u8, (w, h), interpolation=cv2.INTER_NEAREST)
            return m_u8.astype(bool)

        water_method = "RGB blue-dominance heuristic"
        veg_method = "RGB VARI heuristic"
        built_method = "edge and brightness heuristic"
        denom_px = total_pixels

        if using_raster:
            denom_px = max(s2["valid_pixels"], 1)
            total_ha = pixels_to_hectares(s2["total_pixels"], pixel_area_m2)

            water_mask_r = s2["water_mask"]
            water_ha = pixels_to_hectares(int(np.sum(water_mask_r)), pixel_area_m2)
            water_pct = round(float((np.sum(water_mask_r) / denom_px) * 100), 2)
            water_mask = _resize_mask_to_preview(water_mask_r)
            water_method = f"NDWI > {NDWI_WATER_THRESHOLD} (Sentinel-2 rasterio, SCL-masked)"

            if s2["veg_mask"] is not None:
                veg_mask_r = s2["veg_mask"]
                veg_ha = pixels_to_hectares(int(np.sum(veg_mask_r)), pixel_area_m2)
                veg_pct = round(float((np.sum(veg_mask_r) / denom_px) * 100), 2)
                veg_mask = _resize_mask_to_preview(veg_mask_r)
                veg_method = f"NDVI > {NDVI_VEG_THRESHOLD} (Sentinel-2 rasterio, SCL-masked)"
            else:
                veg_mask = (vari > 0.08)
                veg_ha = pixels_to_hectares(int(np.sum(veg_mask)), pixel_area_m2)
                veg_pct = round(float((np.sum(veg_mask) / total_pixels) * 100), 2)

            if s2["built_mask"] is not None:
                built_mask_r = s2["built_mask"]
                urban_ha = pixels_to_hectares(int(np.sum(built_mask_r)), pixel_area_m2)
                urban_pct = round(float((np.sum(built_mask_r) / denom_px) * 100), 2)
                bright_built_mask = _resize_mask_to_preview(built_mask_r)
                built_method = "NDBI > 0.0 (Sentinel-2 rasterio, SCL-masked)"
            else:
                bright_built_mask = (gray > 130) & (np.abs(r - b) > 15)
                urban_ha = pixels_to_hectares(int(np.sum(bright_built_mask)), pixel_area_m2)
                urban_pct = round(float((np.sum(bright_built_mask) / total_pixels) * 100), 2)
        else:
            veg_mask = (vari > 0.08)
            veg_pct = round(float((np.sum(veg_mask) / total_pixels) * 100), 2)
            std_water_mask, dark_water_mask, is_false_colour = detect_rgb_water_components(rgb)
            water_mask = std_water_mask | dark_water_mask
            water_pct = round(float((np.sum(water_mask) / total_pixels) * 100), 2)
            dark_water_pct = round(float((np.sum(dark_water_mask) / total_pixels) * 100), 2)
            bright_built_mask = (gray > 130) & (np.abs(r - b) > 15)
            urban_pct = round(float((np.sum(bright_built_mask) / total_pixels) * 100), 2)

            veg_ha = pixels_to_hectares(int(np.sum(veg_mask)), pixel_area_m2)
            water_ha = pixels_to_hectares(int(np.sum(water_mask)), pixel_area_m2)
            urban_ha = pixels_to_hectares(int(np.sum(bright_built_mask)), pixel_area_m2)
            total_ha = pixels_to_hectares(total_pixels, pixel_area_m2)

        if not using_raster:
            pass
        else:
            is_false_colour = False
            dark_water_mask = np.zeros((h, w), dtype=bool)
            dark_water_pct = 0.0

        # 2. Query Reasoning & Answering Logic
        q_lower = user_query.lower()

        answer = ""
        findings = []
        confidence = 0.85
        confidence_label = f"Baseline Metric ({'Sentinel-2 spectral threshold' if using_raster else 'RGB heuristic'})"
        focus_mask = np.zeros((h, w), dtype=np.uint8)
        tools_invoked = ["SpatialQueryParser", "VQA_ReasoningEngine", "AttentionEvidenceVisualizer"]
        if using_raster:
            tools_invoked.insert(0, "GeoTIFF_RasterReader")

        if any(w_word in q_lower for w_word in ["water", "river", "lake", "ocean", "sea", "flood", "pond", "paani", "neeru", "neru", "jal"]):
            if water_pct >= 1.0:
                if not using_raster and np.any(dark_water_mask) and not np.any(std_water_mask):
                    answer = (
                        f"Possible water (dark) candidates detected covering approximately {water_pct}% of the scene "
                        f"({water_ha} ha at nominal scale) using {water_method}, indicative only."
                    )
                    findings.append(f"Detected possible water (dark) candidates via {water_method}: {water_pct}%.")
                    confidence = 0.38
                    confidence_label = "Indicative only (possible water (dark) RGB candidate)"
                elif not using_raster and np.any(dark_water_mask):
                    answer = (
                        f"Water and possible water (dark) candidates detected, covering approximately "
                        f"{water_pct}% of the scene ({water_ha} ha) using {water_method}."
                    )
                    findings.append(f"Identified water ({water_pct}%, including {dark_water_pct}% possible water (dark)) via {water_method}.")
                    confidence = 0.55
                    confidence_label = f"Indicative only ({water_method})"
                else:
                    answer = (
                        f"Yes, distinct water bodies are visible in this scene, covering approximately "
                        f"{water_ha} hectares ({water_pct}% of the {total_ha} ha analyzed area) using {water_method}."
                    )
                    findings.append(f"Identified open water via {water_method}: {water_ha} ha ({water_pct}%).")
                    confidence = 0.88 if using_raster else 0.58
                    confidence_label = f"Baseline Metric ({water_method})"
                focus_mask = water_mask.astype(np.uint8) * 255
            else:
                water_ha = 0.0
                water_pct = 0.0
                if using_raster:
                    answer = "No significant water bodies detected in this image (0.0 ha, 0 regions)."
                    confidence = 0.82
                    confidence_label = f"Baseline Metric ({water_method})"
                else:
                    answer = (
                        "No water found by the RGB colour check. This is unreliable for images without spectral bands "
                        "(false-colour or dark water can be missed). For a measured result, import the scene as a Sentinel-2 GeoTIFF (Explore page)."
                    )
                    confidence = 0.35
                    confidence_label = "Indicative only (RGB colour check)"
                findings.append(f"No contiguous water signature detected via {water_method} (< 1% coverage).")
                focus_mask = np.zeros((h, w), dtype=np.uint8)

        elif any(b_word in q_lower for b_word in ["building", "bilding", "builing", "structure", "house", "urban", "city", "built", "imarat"]):
            if urban_pct > 3.0 or edge_pct > 5.0:
                answer = (
                    f"Yes, built-up surfaces are detected using {built_method}. Edge density is {edge_pct}% "
                    f"and candidate built surfaces occupy ~{urban_ha} hectares ({urban_pct}% of the scene)."
                )
                findings.append(f"Detected built-up proxy via {built_method}: {urban_ha} ha ({urban_pct}%).")
                confidence = 0.80 if (using_raster and s2["built_mask"] is not None) else 0.68
            else:
                answer = f"No dense built-up clusters detected via {built_method} ({urban_ha} ha, {edge_pct}% edge density)."
                findings.append(f"Low structural complexity ({edge_pct}%).")
                confidence = 0.75 if (using_raster and s2["built_mask"] is not None) else 0.65
            confidence_label = f"Baseline Metric ({built_method})"
            focus_mask = bright_built_mask.astype(np.uint8) * 255 if (using_raster and s2["built_mask"] is not None) else (edges > 0).astype(np.uint8) * 255

        elif any(v_word in q_lower for v_word in ["vegetation", "tree", "forest", "green", "agriculture", "crop", "plant", "khet", "panta", "pachha", "chettu"]):
            answer = (
                f"The satellite image contains approximately {veg_ha} hectares ({veg_pct}%) of vegetation "
                f"and green canopy cover using {veg_method}."
            )
            findings.append(f"Vegetation detected via {veg_method}: {veg_ha} ha ({veg_pct}%).")
            confidence = 0.86 if (using_raster and s2["veg_mask"] is not None) else 0.72
            confidence_label = f"Baseline Metric ({veg_method})"
            focus_mask = veg_mask.astype(np.uint8) * 255

        elif any(d_word in q_lower for d_word in ["dominant", "what kind of land", "land cover", "what is this", "type of terrain"]):
            # Determine dominant class
            classes = [("Vegetation/Canopy", veg_pct, veg_ha), ("Built-up/Urban", urban_pct, urban_ha), ("Open Water", water_pct, water_ha), ("Bare Soil/Dryland", soil_pct, pixels_to_hectares(int(np.sum(soil_mask)), pixel_area_m2))]
            classes.sort(key=lambda x: x[1], reverse=True)
            dominant = classes[0]
            answer = (
                f"The dominant land cover in this {total_ha} ha scene is {dominant[0]} ({dominant[2]} ha, {dominant[1]}%), "
                f"followed by {classes[1][0]} ({classes[1][2]} ha, {classes[1][1]}%)."
            )
            findings.extend([f"{c[0]}: {c[2]} ha ({c[1]}%)" for c in classes])
            confidence = 0.82 if using_raster else 0.68
            confidence_label = f"Baseline Metric ({'Sentinel-2 spectral thresholds' if using_raster else 'RGB heuristic'})"
            focus_mask = (veg_mask | (gray > 120)).astype(np.uint8) * 255

        else:
            # General query answering
            answer = (
                f"Based on baseline remote sensing inspection ({total_ha} ha scene), the image has "
                f"{veg_ha} ha ({veg_pct}%) vegetation ({veg_method}), "
                f"{urban_ha} ha ({urban_pct}%) built-up proxy ({built_method}), and "
                f"{water_ha} ha ({water_pct}%) water ({water_method})."
            )
            findings.append(f"Scene composition ({total_ha} ha): {veg_ha} ha vegetation, {urban_ha} ha built-up, {water_ha} ha water, {edge_pct}% edge complexity.")
            confidence = 0.78 if using_raster else 0.65
            confidence_label = f"Baseline Metric ({'Sentinel-2 spectral thresholds' if using_raster else 'RGB heuristic'})"
            focus_mask = cv2.Canny(gray, 50, 150)

        # 3. Visual Evidence Generation (Attention / Evidence Heatmap) - only when focus_mask is non-empty
        visual_evidences = []
        vqa_boxes = []
        if np.any(focus_mask > 0):
            out_id = str(uuid.uuid4())[:8]
            focus_blurred = cv2.GaussianBlur(focus_mask, (21, 21), 0)
            heatmap_roi = cv2.applyColorMap(focus_blurred, cv2.COLORMAP_TURBO)
            blended_roi = cv2.addWeighted(rgb, 0.5, cv2.cvtColor(heatmap_roi, cv2.COLOR_BGR2RGB), 0.5, 0)

            vqa_roi_filename = f"vqa_roi_{out_id}.png"
            vqa_roi_path = settings.OUTPUTS_DIR / vqa_roi_filename
            cv2.imwrite(str(vqa_roi_path), cv2.cvtColor(blended_roi, cv2.COLOR_RGB2BGR))

            visual_evidences.append({
                "title": "Visual Evidence & Query Attention map",
                "description": f"Spatial activation map highlighting areas directly supporting the answer for '{user_query}'.",
                "image_url": f"/static/outputs/{vqa_roi_filename}",
                "layer_type": "heatmap",
                "metadata": {"query": user_query}
            })

            # Extract top highlight regions from focus_mask for map overlay
            contours, _ = cv2.findContours(focus_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            min_box_area = max(60, int(total_pixels * 0.001))
            for idx, cnt in enumerate(sorted(contours, key=cv2.contourArea, reverse=True)[:10], start=1):
                area = cv2.contourArea(cnt)
                if area < min_box_area:
                    continue
                x, y, bw, bh = cv2.boundingRect(cnt)
                is_dark_cand = (not using_raster) and bool(np.any(dark_water_mask[y:y + bh, x:x + bw])) and not bool(np.any(std_water_mask[y:y + bh, x:x + bw]))
                box_label = f"Possible water (dark) #{idx}" if is_dark_cand else f"Focus Region #{idx}"
                box_cap = 0.40 if is_dark_cand else 0.60
                vqa_boxes.append({
                    "label": box_label,
                    "confidence": round(min(confidence, box_cap) if not using_raster else confidence, 2),
                    "box": [int(x), int(y), int(x + bw), int(y + bh)],
                    "area_pixels": int(area),
                })

        if is_false_colour and not using_raster:
            fc_warn = "colours look non-natural; colour-based results may be wrong."
            answer = f"{answer} Warning: {fc_warn}"
            findings.append(f"Warning: {fc_warn}")

        if not using_raster:
            cap_val = 0.40 if ("water" in q_lower and (water_pct < 1.0 or (np.any(dark_water_mask) and not np.any(std_water_mask)))) else 0.60
            confidence = round(min(confidence, cap_val), 2)
            if "Indicative only" not in confidence_label:
                confidence_label = f"Indicative only ({water_method if 'water' in q_lower else 'RGB heuristic'})"

        stats = {
            "query": user_query,
            "spectral_source": "Sentinel-2 GeoTIFF (rasterio)" if using_raster else "RGB Preview (cv2 heuristic)",
            "water_method": water_method,
            "vegetation_method": veg_method,
            "built_up_method": built_method,
            "vegetation_pct": veg_pct,
            "vegetation_area_hectares": veg_ha,
            "urban_structures_pct": urban_pct,
            "urban_area_hectares": urban_ha,
            "water_bodies_pct": water_pct,
            "water_area_hectares": water_ha,
            "total_area_hectares": total_ha,
            "structural_edge_density_pct": edge_pct,
            "false_colour_warning": is_false_colour,
            "dark_water_candidates_pct": dark_water_pct,
        }
        if using_raster:
            stats["mean_ndwi"] = s2["mean_ndwi"]
            stats["cloud_masked_pct"] = s2["cloud_masked_pct"]
            if s2["mean_ndvi"] is not None:
                stats["mean_ndvi"] = s2["mean_ndvi"]
            if s2["mean_ndbi"] is not None:
                stats["mean_ndbi"] = s2["mean_ndbi"]

        confidence_rationale = (
            "Computed from Sentinel-2 GeoTIFF bands via rasterio spectral thresholds (NDWI/NDVI/NDBI) with SCL cloud masking (baseline, not a neural model)."
            if using_raster
            else "RGB heuristic, no NIR band, indicative only; baseline method, not a trained neural model."
        )

        return {
            "natural_language_answer": answer,
            "key_findings": findings,
            "confidence": confidence,
            "confidence_label": confidence_label,
            "confidence_rationale": confidence_rationale,
            "is_baseline": True,
            "visual_evidences": visual_evidences,
            "statistics": stats,
            "bounding_boxes": vqa_boxes,
            "tools_invoked": tools_invoked,
        }

tool_registry.register(VQAAnalyzer())
