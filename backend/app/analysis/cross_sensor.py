import datetime
import os
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
import pyproj
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.warp import reproject
from scipy.ndimage import uniform_filter
from skimage.filters import threshold_multiotsu, threshold_otsu

from backend.app.analysis.base import AnalysisTool, tool_registry
from backend.app.core.config import settings

_GEOD = pyproj.Geod(ellps="WGS84")
SCL_CLOUD_SHADOW_CLASSES = {3, 8, 9, 10}
# Sentinel-1 IW GRD/RTC nominal Equivalent Number of Looks (ENL) for multiplicative speckle variance = mean^2 / ENL.
SENTINEL1_NOMINAL_ENL = 4.4


def lee_speckle_filter(linear_power: np.ndarray, window_size: int = 5, enl: float = SENTINEL1_NOMINAL_ENL) -> np.ndarray:
    """
    True adaptive Lee speckle filter applied in linear SAR power domain.
    Models multiplicative radar speckle noise variance sigma_n^2 = local_mean^2 / ENL.
    """
    arr = np.where(np.isfinite(linear_power) & (linear_power > 0), linear_power, 0.0).astype(np.float64)
    local_mean = uniform_filter(arr, size=window_size, mode="reflect")
    local_sq_mean = uniform_filter(arr * arr, size=window_size, mode="reflect")
    local_var = np.maximum(0.0, local_sq_mean - local_mean * local_mean)

    noise_var = (local_mean * local_mean) / max(enl, 1.0)
    signal_var = np.maximum(0.0, local_var - noise_var)
    weight = signal_var / (signal_var + noise_var + 1e-12)

    filtered = local_mean + weight * (arr - local_mean)
    return np.clip(filtered, 1e-6, None).astype(np.float32)


def compute_iou_and_kappa(mask_a: np.ndarray, mask_b: np.ndarray, valid: np.ndarray) -> Tuple[float, float]:
    """Compute Intersection-over-Union (IoU) and Cohen's kappa over valid pixels."""
    a = mask_a[valid].astype(bool)
    b = mask_b[valid].astype(bool)
    n = a.size
    if n == 0:
        return 0.0, 0.0

    tp = int(np.sum(a & b))
    fp = int(np.sum(~a & b))
    fn = int(np.sum(a & ~b))
    tn = int(np.sum(~a & ~b))

    union = tp + fp + fn
    iou = float(tp / union) if union > 0 else 0.0

    po = (tp + tn) / n
    p_a_pos = (tp + fp) / n
    p_b_pos = (tp + fn) / n
    p_a_neg = (fn + tn) / n
    p_b_neg = (fp + tn) / n
    pe = p_a_pos * p_b_pos + p_a_neg * p_b_neg
    denom = 1.0 - pe
    kappa = float((po - pe) / denom) if abs(denom) > 1e-12 else 0.0

    return round(iou, 4), round(kappa, 4)


def sar_otsu_thresholds(valid_db: np.ndarray) -> Tuple[float, float]:
    """
    Compute data-driven water (low-backscatter) and built-up (high-backscatter) thresholds
    on Sentinel-1 VV dB values using 3-class Otsu thresholding (with 2-class Otsu fallback).
    """
    if valid_db.size < 16 or float(np.ptp(valid_db)) < 1e-4:
        med = float(np.median(valid_db)) if valid_db.size else -15.0
        return med - 2.0, med + 2.0
    try:
        t_low, t_high = threshold_multiotsu(valid_db, classes=3)
        return float(t_low), float(t_high)
    except Exception:
        t = float(threshold_otsu(valid_db))
        return t, t


def compute_cross_sensor_confidence(
    water_kappa: float,
    built_kappa: float,
    gap_days: float,
    max_gap_days: float,
    optical_cloud_pct: float,
) -> Tuple[float, Dict[str, Any]]:
    """
    Documented confidence formula combining Cohen's kappa agreement, temporal gap penalty,
    and optical cloud penalty. Never constant.
    """
    kappa_mean = 0.5 * (max(0.0, water_kappa) + max(0.0, built_kappa))
    gap_penalty = max(0.4, 1.0 - (abs(gap_days) / max(max_gap_days, 1.0)) * 0.25)
    cloud_penalty = max(0.35, 1.0 - (max(0.0, min(100.0, optical_cloud_pct)) / 100.0) * 0.45)
    conf = round(max(0.15, min(0.98, (0.35 + 0.65 * kappa_mean) * gap_penalty * cloud_penalty)), 4)

    inputs = {
        "formula": "clip((0.35 + 0.65 * mean(max(0, kappa_water), max(0, kappa_built))) * gap_penalty * cloud_penalty, 0.15, 0.98)",
        "water_kappa": water_kappa,
        "built_kappa": built_kappa,
        "kappa_mean": round(kappa_mean, 4),
        "gap_days": round(float(gap_days), 2),
        "gap_penalty": round(gap_penalty, 4),
        "optical_cloud_pct": round(float(optical_cloud_pct), 2),
        "cloud_penalty": round(cloud_penalty, 4),
    }
    return conf, inputs


def _stretch_uint8(arr: np.ndarray, valid: np.ndarray) -> np.ndarray:
    vals = arr[valid]
    if vals.size == 0:
        return np.zeros(arr.shape, dtype=np.uint8)
    lo, hi = np.percentile(vals, (2, 98))
    if hi <= lo:
        return np.zeros(arr.shape, dtype=np.uint8)
    scaled = np.clip((arr - lo) / (hi - lo), 0.0, 1.0)
    out = (scaled * 255.0).astype(np.uint8)
    out[~valid] = 0
    return out


class CrossSensorAnalyzer(AnalysisTool):
    name = "CrossSensorAnalyzer"
    description = "Georeferenced Sentinel-2 Optical + Sentinel-1 SAR cross-sensor fusion, Lee speckle filtering, Otsu dB classification, and cloud-gap recovery."
    is_baseline = True

    def can_handle(self, task_type: str) -> bool:
        return task_type == "CROSS_SENSOR"

    def execute(self, inputs: Dict[str, Any], parameters: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        params = parameters or {}
        s2_raster = inputs.get("raster_path") or inputs.get("primary_raster_path")
        s1_raster = inputs.get("secondary_raster_path")
        s2_bands = inputs.get("band_names") or inputs.get("primary_band_names") or []
        s1_bands = inputs.get("secondary_band_names") or []

        if not s2_raster or not os.path.exists(s2_raster):
            raise ValueError("Georeferenced Sentinel-2 raster_path is required for Cross-Sensor Intelligence.")
        if not s1_raster or not os.path.exists(s1_raster):
            raise ValueError("Georeferenced Sentinel-1 raster_path is required for Cross-Sensor Intelligence.")

        with rasterio.open(str(s2_raster)) as s2_src:
            s2_data = s2_src.read().astype(np.float32)
            s2_crs = s2_src.crs
            s2_transform = s2_src.transform
            h, w = s2_src.height, s2_src.width
            s2_nodata = s2_src.nodata
            if not s2_bands:
                s2_bands = [s2_src.descriptions[i] or f"b{i+1}" for i in range(s2_src.count)]

            if s2_crs and not s2_crs.is_geographic:
                pixel_area_m2 = float(abs(s2_transform.a * s2_transform.e))
            else:
                left, bottom, right, top = rasterio.transform.array_bounds(h, w, s2_transform)
                mid_lat = (bottom + top) / 2.0
                mid_lon = (left + right) / 2.0
                _, _, w_m = _GEOD.inv(left, mid_lat, right, mid_lat)
                _, _, h_m = _GEOD.inv(mid_lon, bottom, mid_lon, top)
                pixel_area_m2 = float((w_m * h_m) / max(h * w, 1))

        # Reproject S1 VV (and VH if present) onto the S2 grid with bilinear resampling
        with rasterio.open(str(s1_raster)) as s1_src:
            if not s1_bands:
                s1_bands = [s1_src.descriptions[i] or f"b{i+1}" for i in range(s1_src.count)]
            vv_idx = s1_bands.index("vv") if "vv" in s1_bands else 0
            s1_vv_raw = s1_src.read(vv_idx + 1).astype(np.float32)

            vv_reproj = np.full((h, w), np.nan, dtype=np.float32)
            reproject(
                source=s1_vv_raw,
                destination=vv_reproj,
                src_transform=s1_src.transform,
                src_crs=s1_src.crs,
                dst_transform=s2_transform,
                dst_crs=s2_crs,
                src_nodata=s1_src.nodata,
                dst_nodata=np.nan,
                resampling=Resampling.bilinear,
            )

        valid_sar = np.isfinite(vv_reproj) & (vv_reproj > 0)
        vv_lee_linear = lee_speckle_filter(vv_reproj, window_size=5, enl=SENTINEL1_NOMINAL_ENL)
        vv_db = np.full((h, w), np.nan, dtype=np.float32)
        vv_db[valid_sar] = 10.0 * np.log10(np.clip(vv_lee_linear[valid_sar], 1e-6, None))

        # Optical masks from S2 (mask SCL classes 3, 8, 9, 10)
        def _band(name: str, fallback_idx: int) -> np.ndarray:
            idx = s2_bands.index(name) if name in s2_bands else min(fallback_idx, s2_data.shape[0] - 1)
            return s2_data[idx]

        red = _band("red", 2)
        green = _band("green", 1)
        blue = _band("blue", 0)
        nir = _band("nir", 3)
        swir16 = _band("swir16", 4)

        valid_opt = np.isfinite(red) & np.isfinite(green) & np.isfinite(nir) & ((red + nir) > 0)
        if s2_nodata is not None:
            valid_opt &= (red != s2_nodata) & (nir != s2_nodata)

        cloud_masked = np.zeros((h, w), dtype=bool)
        if "scl" in s2_bands:
            scl = s2_data[s2_bands.index("scl")].astype(np.int32)
            cloud_masked = np.isin(scl, list(SCL_CLOUD_SHADOW_CLASSES))
            valid_opt &= ~cloud_masked

        optical_cloud_pct = float(params.get("optical_cloud_pct") or (np.mean(cloud_masked) * 100.0))

        mndwi = (green - swir16) / (green + swir16 + 1e-6)
        ndvi = (nir - red) / (nir + red + 1e-6)
        ndbi = (swir16 - nir) / (swir16 + nir + 1e-6)

        opt_water = valid_opt & (mndwi > 0.0)
        opt_built = valid_opt & (ndbi > 0.0) & (ndvi < 0.2) & (~opt_water)

        # SAR masks using data-driven Otsu thresholds on VV dB
        t_low, t_high = sar_otsu_thresholds(vv_db[valid_sar])
        sar_water = valid_sar & (vv_db < t_low)
        sar_built = valid_sar & (vv_db > t_high)

        both_valid = valid_opt & valid_sar
        water_iou, water_kappa = compute_iou_and_kappa(opt_water, sar_water, both_valid)
        built_iou, built_kappa = compute_iou_and_kappa(opt_built, sar_built, both_valid)

        ha_per_px = pixel_area_m2 / 10_000.0

        def _class_areas(opt_m: np.ndarray, sar_m: np.ndarray) -> Dict[str, float]:
            confirmed = int(np.sum(opt_m & sar_m & both_valid))
            opt_only = int(np.sum(opt_m & ~sar_m & both_valid))
            sar_only_clear = int(np.sum(~opt_m & sar_m & both_valid))
            sar_under_cloud = int(np.sum(sar_m & cloud_masked & valid_sar))
            return {
                "confirmed_both_ha": round(confirmed * ha_per_px, 2),
                "optical_only_ha": round(opt_only * ha_per_px, 2),
                "sar_only_clear_ha": round(sar_only_clear * ha_per_px, 2),
                "sar_under_cloud_ha": round(sar_under_cloud * ha_per_px, 2),
            }

        water_areas = _class_areas(opt_water, sar_water)
        built_areas = _class_areas(opt_built, sar_built)

        confirmed_total_ha = round(water_areas["confirmed_both_ha"] + built_areas["confirmed_both_ha"], 2)
        optical_only_total_ha = round(water_areas["optical_only_ha"] + built_areas["optical_only_ha"], 2)
        sar_only_total_ha = round(water_areas["sar_only_clear_ha"] + built_areas["sar_only_clear_ha"], 2)
        sar_under_cloud_total_ha = round(water_areas["sar_under_cloud_ha"] + built_areas["sar_under_cloud_ha"], 2)

        gap_days = float(params.get("gap_days", 0.0))
        max_gap_days = float(params.get("max_gap_days", 3.0))
        confidence, conf_inputs = compute_cross_sensor_confidence(
            water_kappa=water_kappa,
            built_kappa=built_kappa,
            gap_days=gap_days,
            max_gap_days=max_gap_days,
            optical_cloud_pct=optical_cloud_pct,
        )

        # Generate output PNGs + GeoTIFFs
        out_id = str(uuid.uuid4())[:8]
        opt_rgb = np.stack(
            [
                _stretch_uint8(red, valid_opt),
                _stretch_uint8(green, valid_opt),
                _stretch_uint8(blue, valid_opt),
            ],
            axis=-1,
        )
        opt_png = f"cs_optical_{out_id}.png"
        Image.fromarray(opt_rgb, mode="RGB").save(str(settings.OUTPUTS_DIR / opt_png))

        sar_gray = _stretch_uint8(vv_db, valid_sar)
        sar_rgb = np.stack([sar_gray, sar_gray, sar_gray], axis=-1)
        sar_png = f"cs_sar_db_{out_id}.png"
        Image.fromarray(sar_rgb, mode="RGB").save(str(settings.OUTPUTS_DIR / sar_png))

        sar_tif = f"cs_sar_lee_db_{out_id}.tif"
        with rasterio.open(
            str(settings.OUTPUTS_DIR / sar_tif),
            "w",
            driver="GTiff",
            height=h,
            width=w,
            count=1,
            dtype="float32",
            crs=s2_crs,
            transform=s2_transform,
            nodata=np.nan,
        ) as dst:
            dst.write(vv_db, 1)

        # Agreement map:
        #   1 = confirmed by both (Green)
        #   2 = optical/SAR disagree (Red)
        #   3 = SAR-only under optical cloud (Amber)
        agree_class = np.zeros((h, w), dtype=np.uint8)
        both_agree = ((opt_water & sar_water) | (opt_built & sar_built)) & both_valid
        disagree = (((opt_water ^ sar_water) | (opt_built ^ sar_built)) & ~both_agree) & both_valid
        under_cloud = (sar_water | sar_built) & cloud_masked & valid_sar

        agree_class[both_agree] = 1
        agree_class[disagree] = 2
        agree_class[under_cloud] = 3

        agree_vis = opt_rgb.copy()
        agree_vis[agree_class == 1] = [16, 185, 129]   # Green
        agree_vis[agree_class == 2] = [239, 68, 68]    # Red
        agree_vis[agree_class == 3] = [245, 158, 11]   # Amber
        blended_agree = cv2.addWeighted(opt_rgb, 0.35, agree_vis, 0.65, 0)
        agree_png = f"cs_agreement_{out_id}.png"
        Image.fromarray(blended_agree, mode="RGB").save(str(settings.OUTPUTS_DIR / agree_png))

        agree_tif = f"cs_agreement_{out_id}.tif"
        with rasterio.open(
            str(settings.OUTPUTS_DIR / agree_tif),
            "w",
            driver="GTiff",
            height=h,
            width=w,
            count=1,
            dtype="uint8",
            crs=s2_crs,
            transform=s2_transform,
            nodata=0,
        ) as dst:
            dst.write(agree_class, 1)

        # HSV Fusion composite: Optical Hue/Saturation + SAR dB Value
        hsv_opt = cv2.cvtColor(opt_rgb, cv2.COLOR_RGB2HSV)
        fused_hsv = hsv_opt.copy()
        fused_hsv[:, :, 2] = cv2.addWeighted(hsv_opt[:, :, 2], 0.4, sar_gray, 0.6, 0)
        fused_rgb = cv2.cvtColor(fused_hsv, cv2.COLOR_HSV2RGB)
        fused_png = f"cs_fusion_{out_id}.png"
        Image.fromarray(fused_rgb, mode="RGB").save(str(settings.OUTPUTS_DIR / fused_png))

        visual_evidences = [
            {
                "title": "Cross-Sensor Agreement Map",
                "description": (
                    f"Green = confirmed by both ({confirmed_total_ha} ha), "
                    f"Red = sensor disagreement ({round(optical_only_total_ha + sar_only_total_ha, 2)} ha), "
                    f"Amber = SAR detection under optical clouds ({sar_under_cloud_total_ha} ha)."
                ),
                "image_url": f"/static/outputs/{agree_png}",
                "layer_type": "overlay",
                "metadata": {"geotiff_url": f"/static/outputs/{agree_tif}"},
            },
            {
                "title": "Optical-SAR HSV Fusion",
                "description": "Sentinel-2 spectral hue/saturation modulated by Lee-filtered Sentinel-1 VV dB intensity.",
                "image_url": f"/static/outputs/{fused_png}",
                "layer_type": "false_color",
            },
            {
                "title": "Optical True Color (Sentinel-2)",
                "description": f"Sentinel-2 B4-B3-B2 true color with {round(optical_cloud_pct, 2)}% SCL cloud/shadow mask.",
                "image_url": f"/static/outputs/{opt_png}",
                "layer_type": "overlay",
            },
            {
                "title": "SAR Lee-Filtered Backscatter (dB)",
                "description": f"Sentinel-1 VV dB grayscale (Otsu thresholds: water < {t_low:.2f} dB, built-up > {t_high:.2f} dB).",
                "image_url": f"/static/outputs/{sar_png}",
                "layer_type": "heatmap",
                "metadata": {"geotiff_url": f"/static/outputs/{sar_tif}"},
            },
        ]

        findings = [
            f"Temporal pair gap: {round(gap_days, 2)} days | Optical cloud cover (SCL): {round(optical_cloud_pct, 2)}%.",
            f"Water cross-sensor agreement: IoU {water_iou}, Cohen's kappa {water_kappa} (confirmed: {water_areas['confirmed_both_ha']} ha, SAR-under-cloud: {water_areas['sar_under_cloud_ha']} ha).",
            f"Built-up cross-sensor agreement: IoU {built_iou}, Cohen's kappa {built_kappa} (confirmed: {built_areas['confirmed_both_ha']} ha, SAR-under-cloud: {built_areas['sar_under_cloud_ha']} ha).",
            f"SAR speckle filter: adaptive Lee filter in linear power (5x5 window, ENL={SENTINEL1_NOMINAL_ENL}); Otsu dB cutoffs [{t_low:.2f}, {t_high:.2f}] dB.",
        ]

        nl_answer = (
            f"Cross-sensor analysis fused Sentinel-2 optical and Sentinel-1 SAR (gap {round(gap_days, 2)} days, "
            f"{round(optical_cloud_pct, 2)}% cloud cover). Confirmed water covers {water_areas['confirmed_both_ha']} ha "
            f"(IoU {water_iou}, kappa {water_kappa}); confirmed built-up covers {built_areas['confirmed_both_ha']} ha "
            f"(IoU {built_iou}, kappa {built_kappa}). SAR recovered {sar_under_cloud_total_ha} ha of features under optical clouds."
        )

        tools_invoked = [
            "RasterioReprojector_Bilinear",
            "LeeSpeckleFilter_LinearPower",
            "SCL_CloudMasker",
            "MNDWI_NDBI_OpticalClassifier",
            "OtsuSAR_dB_Classifier",
            "CohenKappa_IoU_AgreementEngine",
        ]

        provenance = {
            "s2_item_id": params.get("s2_item_id") or inputs.get("primary_stac_item_id"),
            "s1_item_id": params.get("s1_item_id") or inputs.get("secondary_stac_item_id"),
            "s2_acquired_at": params.get("s2_acquired_at"),
            "s1_acquired_at": params.get("s1_acquired_at"),
            "gap_days": round(gap_days, 2),
            "s2_bands_used": s2_bands,
            "s1_bands_used": s1_bands,
            "thresholds": {
                "mndwi_water": "> 0.0",
                "ndbi_built_up": "NDBI > 0.0 AND NDVI < 0.2",
                "scl_masked_classes": sorted(SCL_CLOUD_SHADOW_CLASSES),
                "sar_vv_db_water_otsu": round(t_low, 4),
                "sar_vv_db_built_otsu": round(t_high, 4),
                "lee_window": 5,
                "lee_enl": SENTINEL1_NOMINAL_ENL,
            },
            "confidence_inputs": conf_inputs,
            "tools_invoked": tools_invoked,
        }

        statistics = {
            "gap_days": round(gap_days, 2),
            "optical_cloud_pct": round(optical_cloud_pct, 2),
            "water_iou": water_iou,
            "water_kappa": water_kappa,
            "built_up_iou": built_iou,
            "built_up_kappa": built_kappa,
            "confirmed_both_ha": confirmed_total_ha,
            "optical_only_ha": optical_only_total_ha,
            "sar_only_clear_ha": sar_only_total_ha,
            "sar_under_cloud_ha": sar_under_cloud_total_ha,
            "water_breakdown_ha": water_areas,
            "built_up_breakdown_ha": built_areas,
            "sar_otsu_low_db": round(t_low, 2),
            "sar_otsu_high_db": round(t_high, 2),
        }

        return {
            "natural_language_answer": nl_answer,
            "key_findings": findings,
            "confidence": confidence,
            "confidence_label": f"Computed Kappa/Gap/Cloud Score ({round(confidence * 100, 1)}%)",
            "confidence_rationale": "Derived from Cohen's kappa agreement, acquisition gap days, and SCL cloud fraction.",
            "is_baseline": True,
            "visual_evidences": visual_evidences,
            "statistics": statistics,
            "provenance": provenance,
            "bounding_boxes": [],
            "tools_invoked": tools_invoked,
        }


tool_registry.register(CrossSensorAnalyzer())
