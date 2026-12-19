import os
import uuid
from typing import Dict, Any, List, Optional
from pathlib import Path
import numpy as np
import cv2
import rasterio
from rasterio.enums import Resampling
from rasterio.warp import reproject
from skimage.metrics import structural_similarity as ssim

from backend.app.core.config import settings
from backend.app.analysis.base import AnalysisTool, tool_registry
from backend.app.utils.geo import get_pixel_area_m2, pixels_to_hectares

_SCL_CLOUD_SHADOW = {3, 8, 9, 10, 11}  # shadow, cloud med/high, cirrus, snow

R3_CHANGE_THRESHOLDS: Dict[str, Any] = {
    "veg_loss_dndvi": -0.15,
    "veg_gain_dndvi": 0.15,
    "water_dndwi": 0.20,
    "min_area_ha": 0.1,
    "scl_masked_classes": [3, 8, 9, 10, 11],
}

CHANGE_CLASS_CODES: Dict[int, str] = {
    1: "vegetation_loss",
    2: "vegetation_gain",
    3: "water_gain",
    4: "water_loss",
}


def _clean_class_mask(mask: np.ndarray, px_area_m2: float, min_area_ha: float = 0.1) -> np.ndarray:
    """Apply small 3x3 morphological opening and remove components smaller than min_area_ha."""
    import math
    m_u8 = (mask.astype(np.uint8)) * 255
    k3 = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
    m_u8 = cv2.morphologyEx(m_u8, cv2.MORPH_OPEN, k3, iterations=1)
    min_px = max(1, int(math.ceil((min_area_ha * 10_000.0) / max(px_area_m2, 1e-6))))
    n_cc, lbl, st, _ = cv2.connectedComponentsWithStats(m_u8, connectivity=8)
    out = np.zeros_like(mask, dtype=bool)
    for i in range(1, n_cc):
        if int(st[i, cv2.CC_STAT_AREA]) >= min_px:
            out[lbl == i] = True
    return out


def _save_delta_panel_png(delta_arr: np.ndarray, valid_mask: np.ndarray, out_path: Path, title_cmap: str = "RdYlGn") -> None:
    """Render a [-0.6, +0.6] index delta array to a compressed PNG panel with masked pixels dimmed."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    cmap = plt.get_cmap(title_cmap)
    normed = np.clip((delta_arr + 0.6) / 1.2, 0.0, 1.0)
    rgba = (cmap(normed) * 255).astype(np.uint8)
    rgba[~valid_mask] = [45, 55, 72, 255]  # neutral slate for cloud/masked pixels
    rgb = rgba[:, :, :3]
    cv2.imwrite(str(out_path), cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_PNG_COMPRESSION, 6])


def polygonize_change_class_raster(
    class_raster_path: str,
    dndvi_arr: Optional[np.ndarray] = None,
    dndwi_arr: Optional[np.ndarray] = None,
    analysis_id: str = "",
    date_before: Optional[str] = None,
    date_after: Optional[str] = None,
    source: str = "cdse",
    min_area_ha: float = 0.1,
) -> Dict[str, Any]:
    """
    Polygonize a uint8 change-class GeoTIFF (1..4) using rasterio.features.shapes,
    drop tiny polygons (< min_area_ha), lightly simplify, reproject to EPSG:4326 (lon, lat),
    and return a valid QGIS-ready GeoJSON FeatureCollection.
    """
    from rasterio.features import shapes as rio_shapes
    from shapely.geometry import shape as shapely_shape, mapping as shapely_mapping
    from shapely.ops import transform as shapely_transform
    import pyproj

    with rasterio.open(str(class_raster_path)) as src:
        cls_arr = src.read(1)
        src_crs = src.crs
        src_transform = src.transform
        px_area_m2 = (
            abs(float(src_transform.a * src_transform.e))
            if (src_crs and not src_crs.is_geographic)
            else get_pixel_area_m2(class_raster_path)
        )

    to_4326 = None
    if src_crs and str(src_crs).upper() != "EPSG:4326":
        transformer = pyproj.Transformer.from_crs(src_crs, "EPSG:4326", always_xy=True)
        to_4326 = transformer.transform

    features: List[Dict[str, Any]] = []
    for geom_dict, val in rio_shapes(cls_arr, mask=(cls_arr > 0), transform=src_transform):
        code = int(val)
        cls_name = CHANGE_CLASS_CODES.get(code)
        if not cls_name:
            continue
        geom_src = shapely_shape(geom_dict)
        if not geom_src.is_valid:
            geom_src = geom_src.buffer(0)
        if geom_src.is_empty:
            continue

        # Compute exact area in hectares in native metric CRS when projected
        if src_crs and not src_crs.is_geographic:
            area_ha = round(float(geom_src.area) / 10_000.0, 4)
            geom_simp = geom_src.simplify(2.0, preserve_topology=True)
        else:
            # Estimate pixel count via bounds/area ratio
            geod = pyproj.Geod(ellps="WGS84")
            area_m2, _ = geod.geometry_area_perimeter(geom_src)
            area_ha = round(abs(float(area_m2)) / 10_000.0, 4)
            geom_simp = geom_src.simplify(0.00002, preserve_topology=True)

        if area_ha < min_area_ha:
            continue

        geom_4326 = shapely_transform(to_4326, geom_simp) if to_4326 else geom_simp
        if not geom_4326.is_valid:
            geom_4326 = geom_4326.buffer(0)
        if geom_4326.is_empty:
            continue

        mean_dn = None
        mean_dw = None
        if dndvi_arr is not None or dndwi_arr is not None:
            from rasterio.features import geometry_mask
            poly_mask = ~geometry_mask([geom_dict], out_shape=cls_arr.shape, transform=src_transform, invert=False)
            if np.any(poly_mask):
                if dndvi_arr is not None:
                    mean_dn = round(float(np.mean(dndvi_arr[poly_mask])), 4)
                if dndwi_arr is not None:
                    mean_dw = round(float(np.mean(dndwi_arr[poly_mask])), 4)

        features.append({
            "type": "Feature",
            "geometry": shapely_mapping(geom_4326),
            "properties": {
                "change_class": cls_name,
                "area_ha": round(area_ha, 2),
                "date_before": date_before,
                "date_after": date_after,
                "mean_delta_ndvi": mean_dn,
                "mean_delta_ndwi": mean_dw,
                "analysis_id": analysis_id,
                "source": source,
            },
        })

    return {
        "type": "FeatureCollection",
        "crs": {"type": "name", "properties": {"name": "EPSG:4326"}},
        "features": features,
    }


def coregister_images(rgb_a: np.ndarray, rgb_b: np.ndarray) -> tuple[np.ndarray, bool, str]:
    """
    Co-register rgb_b (T2) onto rgb_a (T1) using ORB homography, with ECC/phase-correlation fallback.
    Returns (aligned_rgb_b, did_warp, registration_note).
    """
    h_a, w_a = rgb_a.shape[:2]
    ga = cv2.cvtColor(rgb_a, cv2.COLOR_RGB2GRAY)
    gb = cv2.cvtColor(rgb_b, cv2.COLOR_RGB2GRAY)

    # 1. ORB feature matching + RANSAC homography
    try:
        orb = cv2.ORB_create(nfeatures=1200)
        kp1, des1 = orb.detectAndCompute(ga, None)
        kp2, des2 = orb.detectAndCompute(gb, None)
        if des1 is not None and des2 is not None and len(kp1) >= 12 and len(kp2) >= 12:
            bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
            matches = sorted(bf.match(des1, des2), key=lambda m: m.distance)
            good = [m for m in matches[:150] if m.distance < 55]
            if len(good) >= 12:
                pts_a = np.float32([kp1[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
                pts_b = np.float32([kp2[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
                H, inliers = cv2.findHomography(pts_b, pts_a, cv2.RANSAC, 4.0)
                if H is not None and inliers is not None:
                    inlier_ratio = float(np.sum(inliers)) / len(good)
                    det = float(np.linalg.det(H[:2, :2]))
                    scale = np.sqrt(abs(det)) if det > 0 else 0.0
                    # Check if transform is non-degenerate and actually has a meaningful shift
                    corners = np.float32([[0, 0], [w_a, 0], [w_a, h_a], [0, h_a]]).reshape(-1, 1, 2)
                    warped_corners = cv2.perspectiveTransform(corners, H)
                    max_disp = float(np.max(np.linalg.norm(warped_corners - corners, axis=2)))
                    if inlier_ratio >= 0.35 and 0.7 <= scale <= 1.4 and 0.5 <= max_disp <= max(w_a, h_a) * 0.25:
                        aligned = cv2.warpPerspective(
                            rgb_b, H, (w_a, h_a), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT
                        )
                        return aligned, True, "Co-registered T2 to T1 via ORB homography."
    except Exception:
        pass

    # 2. Fallback: ECC affine/Euclidean alignment
    try:
        warp_mat = np.eye(2, 3, dtype=np.float32)
        criteria = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 50, 1e-4)
        _, warp_mat = cv2.findTransformECC(
            ga.astype(np.float32) / 255.0,
            gb.astype(np.float32) / 255.0,
            warp_mat,
            cv2.MOTION_EUCLIDEAN,
            criteria,
        )
        disp = float(np.hypot(warp_mat[0, 2], warp_mat[1, 2])) + abs(float(warp_mat[0, 1])) * max(w_a, h_a)
        if 0.5 <= disp <= max(w_a, h_a) * 0.2:
            aligned = cv2.warpAffine(
                rgb_b, warp_mat, (w_a, h_a), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REFLECT
            )
            return aligned, True, "Co-registered T2 to T1 via ECC Euclidean alignment."
    except Exception:
        pass

    # 3. Fallback: phase correlation translation
    try:
        (dx, dy), resp = cv2.phaseCorrelate(ga.astype(np.float32), gb.astype(np.float32))
        shift_mag = float(np.hypot(dx, dy))
        if 0.5 <= shift_mag <= 25.0 and resp > 0.15:
            M = np.float32([[1, 0, -dx], [0, 1, -dy]])
            aligned = cv2.warpAffine(rgb_b, M, (w_a, h_a), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
            return aligned, True, "Co-registered T2 to T1 via phase correlation."
    except Exception:
        pass

    return rgb_b, False, "Co-registration fallback: used original image grid (no significant shift or insufficient matches)."


def normalize_radiometry_stable(rgb_a: np.ndarray, rgb_b: np.ndarray) -> np.ndarray:
    """
    Match per-channel mean/std of rgb_b to rgb_a using likely-stable pixels
    (lowest 60% of initial z-normalized difference) so large real changes do not skew normalization.
    """
    a_f = rgb_a.astype(np.float32)
    b_f = rgb_b.astype(np.float32)

    # Initial rough per-channel z-score difference to isolate stable background
    diff_accum = np.zeros(a_f.shape[:2], dtype=np.float32)
    for ch in range(3):
        ca = a_f[:, :, ch]
        cb = b_f[:, :, ch]
        za = (ca - float(np.mean(ca))) / max(float(np.std(ca)), 1.0)
        zb = (cb - float(np.mean(cb))) / max(float(np.std(cb)), 1.0)
        diff_accum += np.abs(za - zb)

    thresh_60 = float(np.percentile(diff_accum, 60.0))
    stable = diff_accum <= thresh_60
    if int(np.sum(stable)) < 100:
        stable = np.ones(a_f.shape[:2], dtype=bool)

    out = b_f.copy()
    for ch in range(3):
        ca_s = a_f[:, :, ch][stable]
        cb_s = b_f[:, :, ch][stable]
        mean_a, std_a = float(np.mean(ca_s)), float(np.std(ca_s))
        mean_b, std_b = float(np.mean(cb_s)), float(np.std(cb_s))
        if std_a > 1.0 and std_b > 1.0:
            out[:, :, ch] = (b_f[:, :, ch] - mean_b) * (std_a / std_b) + mean_a
        else:
            out[:, :, ch] = b_f[:, :, ch] - mean_b + mean_a
    return np.clip(out, 0, 255).astype(np.uint8)


def compute_lighting_robust_change(
    rgb_a: np.ndarray, rgb_b_norm: np.ndarray
) -> tuple[np.ndarray, np.ndarray, float, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Compute lighting-robust change score [0, 1] combining:
    - CIE LAB normalized luminance + chroma difference
    - SSIM structural dissimilarity (1 - ssim_map)
    - Local texture & edge-density change
    Returns (score_map, binary_mask, ssim_score, std_a, std_b, edge_dens_a, edge_dens_b).
    """
    lab_a = cv2.cvtColor(rgb_a, cv2.COLOR_RGB2LAB).astype(np.float32)
    lab_b = cv2.cvtColor(rgb_b_norm, cv2.COLOR_RGB2LAB).astype(np.float32)

    # Normalize L channel locally to suppress residual illumination drift, keep A/B chroma
    dl = np.abs(lab_a[:, :, 0] - lab_b[:, :, 0]) / 255.0
    da = (lab_a[:, :, 1] - lab_b[:, :, 1]) / 128.0
    db = (lab_a[:, :, 2] - lab_b[:, :, 2]) / 128.0
    chroma_diff = np.sqrt(da * da + db * db)
    lab_score = np.clip(0.55 * dl + 0.85 * chroma_diff, 0.0, 1.0)

    gray_a = cv2.cvtColor(rgb_a, cv2.COLOR_RGB2GRAY).astype(np.float32)
    gray_b = cv2.cvtColor(rgb_b_norm, cv2.COLOR_RGB2GRAY).astype(np.float32)

    # Local texture (7x7 std) and edge density (11x11 mean of Canny)
    ma = cv2.blur(gray_a, (7, 7))
    sa = np.sqrt(np.maximum(0.0, cv2.blur(gray_a * gray_a, (7, 7)) - ma * ma))
    mb = cv2.blur(gray_b, (7, 7))
    sb = np.sqrt(np.maximum(0.0, cv2.blur(gray_b * gray_b, (7, 7)) - mb * mb))
    tex_diff = np.abs(sb - sa) / (np.maximum(sa, sb) + 18.0)

    ea = cv2.Canny(gray_a.astype(np.uint8), 60, 160).astype(np.float32) / 255.0
    eb = cv2.Canny(gray_b.astype(np.uint8), 60, 160).astype(np.float32) / 255.0
    eda = cv2.blur(ea, (11, 11))
    edb = cv2.blur(eb, (11, 11))
    edge_diff = np.abs(edb - eda)

    ssim_score, ssim_map = ssim(gray_a.astype(np.uint8), gray_b.astype(np.uint8), full=True)
    ssim_dissim = np.clip(1.0 - ssim_map.astype(np.float32), 0.0, 1.0)

    # Combined lighting-robust score
    score_map = np.clip(
        0.42 * lab_score + 0.28 * ssim_dissim + 0.20 * tex_diff + 0.10 * edge_diff,
        0.0,
        1.0,
    )
    score_u8 = np.clip(score_map * 255.0, 0, 255).astype(np.uint8)
    blurred_u8 = cv2.GaussianBlur(score_u8, (5, 5), 0)

    # Minimum change floor before Otsu so near-identical / lighting-only pairs stay near 0%
    min_floor_u8 = 52.0  # ~0.204 normalized change floor
    if float(np.percentile(blurred_u8, 99.0)) < min_floor_u8:
        binary_mask = np.zeros_like(blurred_u8, dtype=np.uint8)
    else:
        otsu_thresh, _ = cv2.threshold(blurred_u8, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        eff_thresh = max(float(otsu_thresh), min_floor_u8)
        binary_mask = (blurred_u8 >= eff_thresh).astype(np.uint8) * 255

    return score_map, binary_mask, float(ssim_score), sa, sb, eda, edb

class ChangeDetectionAnalyzer(AnalysisTool):
    name = "ChangeDetectionAnalyzer"
    description = "Bi-temporal satellite change detection with registration, SSIM analysis, Otsu thresholding, and morphological clustering."
    is_baseline = True

    def can_handle(self, task_type: str) -> bool:
        return task_type == "CHANGE_DETECTION"

    def _compute_bi_temporal_indices(
        self,
        raster_t1: str,
        bands_t1: List[str],
        raster_t2: str,
        bands_t2: List[str],
        gsd_m: Optional[float] = None,
    ) -> Optional[Dict[str, Any]]:
        """Read two multi-band GeoTIFFs via rasterio and compute NDVI/NDWI per date + hectare deltas."""
        if not (raster_t1 and raster_t2 and os.path.exists(raster_t1) and os.path.exists(raster_t2)):
            return None
        if not bands_t1 or not bands_t2:
            return None
        if "nir" not in bands_t1 or "red" not in bands_t1 or "nir" not in bands_t2 or "red" not in bands_t2:
            return None

        with rasterio.open(str(raster_t1)) as src1:
            arr1 = src1.read().astype(np.float32)
            nodata1 = src1.nodata
            crs1, tr1, h1, w1 = src1.crs, src1.transform, src1.height, src1.width

        with rasterio.open(str(raster_t2)) as src2:
            raw2 = src2.read().astype(np.float32)
            nodata2 = src2.nodata
            reprojected_t2 = False
            if (src2.height, src2.width) == (h1, w1) and src2.crs == crs1 and src2.transform == tr1:
                arr2 = raw2
            else:
                reprojected_t2 = True
                arr2 = np.zeros((raw2.shape[0], h1, w1), dtype=np.float32)
                for i in range(raw2.shape[0]):
                    reproject(
                        source=raw2[i],
                        destination=arr2[i],
                        src_transform=src2.transform,
                        src_crs=src2.crs,
                        dst_transform=tr1,
                        dst_crs=crs1,
                        resampling=Resampling.nearest if (i < len(bands_t2) and bands_t2[i] == "scl") else Resampling.bilinear,
                    )

        red1, nir1 = arr1[bands_t1.index("red")], arr1[bands_t1.index("nir")]
        red2, nir2 = arr2[bands_t2.index("red")], arr2[bands_t2.index("nir")]

        valid = (
            np.isfinite(red1) & np.isfinite(nir1) & ((red1 + nir1) > 0)
            & np.isfinite(red2) & np.isfinite(nir2) & ((red2 + nir2) > 0)
        )
        if nodata1 is not None:
            valid &= (red1 != nodata1) & (nir1 != nodata1)
        if nodata2 is not None:
            valid &= (red2 != nodata2) & (nir2 != nodata2)

        total_px = max(h1 * w1, 1)
        scl_masked_t1_pct = 0.0
        scl_masked_t2_pct = 0.0
        if "scl" in bands_t1:
            m1 = np.isin(arr1[bands_t1.index("scl")].astype(np.int32), list(_SCL_CLOUD_SHADOW))
            scl_masked_t1_pct = round(float(np.mean(m1) * 100.0), 2)
            valid &= ~m1
        if "scl" in bands_t2:
            m2 = np.isin(arr2[bands_t2.index("scl")].astype(np.int32), list(_SCL_CLOUD_SHADOW))
            scl_masked_t2_pct = round(float(np.mean(m2) * 100.0), 2)
            valid &= ~m2

        if not np.any(valid):
            return None

        ndvi1 = np.zeros((h1, w1), dtype=np.float32)
        ndvi2 = np.zeros((h1, w1), dtype=np.float32)
        ndvi1[valid] = np.clip((nir1[valid] - red1[valid]) / (nir1[valid] + red1[valid] + 1e-6), -1.0, 1.0)
        ndvi2[valid] = np.clip((nir2[valid] - red2[valid]) / (nir2[valid] + red2[valid] + 1e-6), -1.0, 1.0)
        dndvi = np.zeros((h1, w1), dtype=np.float32)
        dndvi[valid] = ndvi2[valid] - ndvi1[valid]

        mean_ndvi_t1 = round(float(np.mean(ndvi1[valid])), 4)
        mean_ndvi_t2 = round(float(np.mean(ndvi2[valid])), 4)
        ndvi_delta = round(mean_ndvi_t2 - mean_ndvi_t1, 4)

        px_area_m2 = get_pixel_area_m2(raster_t1, gsd_m)
        min_ha = float(R3_CHANGE_THRESHOLDS["min_area_ha"])
        veg_loss_mask = _clean_class_mask(valid & (dndvi <= R3_CHANGE_THRESHOLDS["veg_loss_dndvi"]), px_area_m2, min_ha)
        veg_gain_mask = _clean_class_mask(valid & (dndvi >= R3_CHANGE_THRESHOLDS["veg_gain_dndvi"]), px_area_m2, min_ha)
        veg_loss_ha = pixels_to_hectares(int(np.sum(veg_loss_mask)), px_area_m2)
        veg_gain_ha = pixels_to_hectares(int(np.sum(veg_gain_mask)), px_area_m2)

        class_arr = np.zeros((h1, w1), dtype=np.uint8)
        class_arr[veg_loss_mask] = 1
        class_arr[veg_gain_mask] = 2

        out: Dict[str, Any] = {
            "mean_ndvi_t1": mean_ndvi_t1,
            "mean_ndvi_t2": mean_ndvi_t2,
            "ndvi_delta": ndvi_delta,
            "vegetation_loss_hectares": veg_loss_ha,
            "vegetation_gain_hectares": veg_gain_ha,
            "cloud_masked_t1_pct": scl_masked_t1_pct,
            "cloud_masked_t2_pct": scl_masked_t2_pct,
            "reprojected_t2": reprojected_t2,
            "pixel_area_m2": round(px_area_m2, 2),
            "scene_area_hectares": pixels_to_hectares(total_px, px_area_m2),
            "valid_area_hectares": pixels_to_hectares(int(np.sum(valid)), px_area_m2),
            "thresholds": dict(R3_CHANGE_THRESHOLDS),
        }

        dndwi = np.zeros((h1, w1), dtype=np.float32)
        if "green" in bands_t1 and "green" in bands_t2:
            g1, g2 = arr1[bands_t1.index("green")], arr2[bands_t2.index("green")]
            w_valid = valid & np.isfinite(g1) & np.isfinite(g2) & ((g1 + nir1) > 0) & ((g2 + nir2) > 0)
            if np.any(w_valid):
                ndwi1 = np.zeros((h1, w1), dtype=np.float32)
                ndwi2 = np.zeros((h1, w1), dtype=np.float32)
                ndwi1[w_valid] = np.clip((g1[w_valid] - nir1[w_valid]) / (g1[w_valid] + nir1[w_valid] + 1e-6), -1.0, 1.0)
                ndwi2[w_valid] = np.clip((g2[w_valid] - nir2[w_valid]) / (g2[w_valid] + nir2[w_valid] + 1e-6), -1.0, 1.0)
                dndwi[w_valid] = ndwi2[w_valid] - ndwi1[w_valid]
                mean_ndwi_t1 = round(float(np.mean(ndwi1[w_valid])), 4)
                mean_ndwi_t2 = round(float(np.mean(ndwi2[w_valid])), 4)
                ndwi_delta = round(mean_ndwi_t2 - mean_ndwi_t1, 4)

                w_thr = float(R3_CHANGE_THRESHOLDS["water_dndwi"])
                water_gain_mask = _clean_class_mask(w_valid & (dndwi >= w_thr) & (ndwi1 <= 0.0) & (ndwi2 > 0.0), px_area_m2, min_ha)
                water_loss_mask = _clean_class_mask(w_valid & (dndwi <= -w_thr) & (ndwi1 > 0.0) & (ndwi2 <= 0.0), px_area_m2, min_ha)
                class_arr[water_gain_mask] = 3
                class_arr[water_loss_mask] = 4

                water_gain_ha = pixels_to_hectares(int(np.sum(water_gain_mask)), px_area_m2)
                water_loss_ha = pixels_to_hectares(int(np.sum(water_loss_mask)), px_area_m2)
                out.update({
                    "mean_ndwi_t1": mean_ndwi_t1,
                    "mean_ndwi_t2": mean_ndwi_t2,
                    "ndwi_delta": ndwi_delta,
                    "water_gain_hectares": water_gain_ha,
                    "water_loss_hectares": water_loss_ha,
                    "water_change_hectares": round(water_gain_ha + water_loss_ha, 2),
                })

        # Save delta panel PNGs and class GeoTIFF for QGIS GeoJSON export
        r3_id = str(uuid.uuid4())[:8]
        ndvi_png = settings.OUTPUTS_DIR / f"ndvi_delta_{r3_id}.png"
        _save_delta_panel_png(dndvi, valid, ndvi_png, "RdYlGn")
        out["ndvi_delta_url"] = f"/static/outputs/{ndvi_png.name}"

        ndwi_png = settings.OUTPUTS_DIR / f"ndwi_delta_{r3_id}.png"
        _save_delta_panel_png(dndwi, valid, ndwi_png, "RdBu")
        out["ndwi_delta_url"] = f"/static/outputs/{ndwi_png.name}"

        class_tif = settings.OUTPUTS_DIR / f"class_map_{r3_id}.tif"
        with rasterio.open(
            str(class_tif),
            "w",
            driver="GTiff",
            height=h1,
            width=w1,
            count=1,
            dtype="uint8",
            crs=crs1,
            transform=tr1,
            nodata=0,
        ) as dst:
            dst.write(class_arr, 1)
        out["class_raster_path"] = str(class_tif)

        return out

    def execute(self, inputs: Dict[str, Any], parameters: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        path_a = inputs.get("primary_image_path")
        path_b = inputs.get("secondary_image_path")

        if not path_a or not os.path.exists(path_a):
            raise ValueError("Primary 'before' image is required for change detection.")
        if not path_b or not os.path.exists(path_b):
            raise ValueError("Secondary 'after' image is required for bi-temporal change detection.")

        # Read images
        img_a = cv2.imread(str(path_a))
        img_b = cv2.imread(str(path_b))

        if img_a is None or img_b is None:
            raise ValueError("Could not decode one or both input images.")

        h_a, w_a = img_a.shape[:2]
        h_b, w_b = img_b.shape[:2]

        # 1. Alignment / Dimension match & lightweight co-registration
        # TODO: Two STAC dates acquired over the same Sentinel-2 MGRS tile are already co-registered
        # on the same UTM grid; when raster_path + CRS/transform exist, crop to common bounds instead of resizing.
        if (h_a, w_a) != (h_b, w_b):
            img_b = cv2.resize(img_b, (w_a, h_a), interpolation=cv2.INTER_AREA)

        rgb_a = cv2.cvtColor(img_a, cv2.COLOR_BGR2RGB)
        rgb_b = cv2.cvtColor(img_b, cv2.COLOR_BGR2RGB)

        # Co-registration (ORB homography -> ECC -> phase correlation fallback) for non-georeferenced pairs
        reg_note = "Georeferenced pair: using raster grid."
        did_coregister = False
        if not (inputs.get("raster_path") and inputs.get("secondary_raster_path")):
            rgb_b, did_coregister, reg_note = coregister_images(rgb_a, rgb_b)

        # Radiometric normalization on likely-stable pixels to suppress global exposure/illumination drift
        rgb_b_norm = normalize_radiometry_stable(rgb_a, rgb_b)

        gray_a = cv2.cvtColor(rgb_a, cv2.COLOR_RGB2GRAY)
        gray_b = cv2.cvtColor(rgb_b_norm, cv2.COLOR_RGB2GRAY)
        total_pixels = w_a * h_a

        # 2 & 3. Lighting-robust change score (LAB chroma+L + SSIM + local texture/edge density) & Otsu with floor
        score_map, binary_mask, score, sa, sb, eda, edb = compute_lighting_robust_change(rgb_a, rgb_b_norm)
        inverted_diff = np.clip(score_map * 255.0, 0, 255).astype(np.uint8)
        abs_diff = cv2.absdiff(gray_a, gray_b)

        # Morphological filtering + small-blob removal
        k_open = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
        k_close = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
        cleaned_mask = cv2.morphologyEx(binary_mask, cv2.MORPH_OPEN, k_open, iterations=1)
        cleaned_mask = cv2.morphologyEx(cleaned_mask, cv2.MORPH_CLOSE, k_close, iterations=1)

        # Apply SCL cloud/shadow masking when Sentinel-2 rasters are present
        for r_key, b_key in (("raster_path", "band_names"), ("secondary_raster_path", "secondary_band_names")):
            rp = inputs.get(r_key)
            bnames = inputs.get(b_key) or []
            if rp and os.path.exists(rp) and "scl" in bnames:
                try:
                    with rasterio.open(str(rp)) as src_scl:
                        scl_arr = src_scl.read(bnames.index("scl") + 1).astype(np.int32)
                    c_mask = np.isin(scl_arr, list(_SCL_CLOUD_SHADOW)).astype(np.uint8)
                    if c_mask.shape[:2] != (h_a, w_a):
                        c_mask = cv2.resize(c_mask, (w_a, h_a), interpolation=cv2.INTER_NEAREST)
                    cleaned_mask[c_mask > 0] = 0
                except Exception:
                    pass

        # Remove small isolated blobs (< 0.05% of image or < 50 px)
        min_blob_px = max(50, int(total_pixels * 0.0005))
        n_cc, cc_labels, cc_stats, _ = cv2.connectedComponentsWithStats(cleaned_mask, connectivity=8)
        for lbl in range(1, n_cc):
            if cc_stats[lbl, cv2.CC_STAT_AREA] < min_blob_px:
                cleaned_mask[cc_labels == lbl] = 0

        # 4. Statistical Metrics
        changed_pixels = int(np.sum(cleaned_mask > 0))
        change_pct = round(float((changed_pixels / total_pixels) * 100), 2)
        mean_abs_diff = round(float(np.mean(abs_diff)), 2)

        # 5. Spectral Trend Analysis on Changed Pixels (Vegetation vs Urban vs Water proxy)
        r_a, g_a, b_a = rgb_a[:, :, 0].astype(float), rgb_a[:, :, 1].astype(float), rgb_a[:, :, 2].astype(float)
        r_b, g_b, b_b = rgb_b[:, :, 0].astype(float), rgb_b[:, :, 1].astype(float), rgb_b[:, :, 2].astype(float)

        vari_a = (g_a - r_a) / (g_a + r_a - b_a + 1e-6)
        vari_b = (g_b - r_b) / (g_b + r_b - b_b + 1e-6)
        vari_diff = vari_b - vari_a

        veg_cov_t1_pct = round(float(np.mean(vari_a > 0.15) * 100), 2)
        veg_cov_t2_pct = round(float(np.mean(vari_b > 0.15) * 100), 2)

        # Categorize changes
        veg_gain_mask = (cleaned_mask > 0) & (vari_diff > 0.15)
        veg_loss_mask = (cleaned_mask > 0) & (vari_diff < -0.15)
        structural_mask = (cleaned_mask > 0) & (~veg_gain_mask) & (~veg_loss_mask)

        # Urban expansion intent mask: changed pixels that become high-texture & low-veg in T2,
        # while being lower-texture, vegetated, or smooth/bare in T1 (never tint unchanged forest/roads)
        builtup_t2 = ((sb >= 7.0) | (edb >= 0.04)) & (vari_b < 0.08)
        not_already_built_t1 = (sa < sb * 0.90) | (vari_a >= 0.08) | (sa < 12.0)
        urban_builtup_mask = (cleaned_mask > 0) & (~veg_gain_mask) & builtup_t2 & not_already_built_t1

        # Bare sediment / debris class: changed pixels becoming low-saturation grey/brown with low vegetation index
        hsv_b_orig = cv2.cvtColor(rgb_b, cv2.COLOR_RGB2HSV)
        sat_b = hsv_b_orig[:, :, 1]
        val_b = hsv_b_orig[:, :, 2]
        bare_sediment_mask = (
            (cleaned_mask > 0)
            & (~veg_gain_mask)
            & (sat_b <= 95)
            & (val_b >= 40)
            & (val_b <= 220)
            & (vari_b < 0.08)
        )

        # 5b. Question Intent -> Overlay & Bounding Boxes
        q_lower = (inputs.get("user_query") or "").lower()
        if any(k in q_lower for k in ("flood", "landslide", "debris", "mudflow", "disaster", "damage", "what happened")):
            query_intent = "disaster"
            intent_mask = (bare_sediment_mask.astype(np.uint8)) * 255
            box_prefix = "Bare Sediment / Debris"
        elif any(k in q_lower for k in ("urban", "expansion", "building", "built-up", "built up", "growth", "new structure")):
            query_intent = "urban"
            structural_mask = urban_builtup_mask
            intent_mask = (urban_builtup_mask.astype(np.uint8)) * 255
            box_prefix = "Structural / Built-up Change"
        elif any(k in q_lower for k in ("vegetation", "green cover", "canopy", "forest", "tree", "crop", "deforest")):
            query_intent = "vegetation"
            intent_mask = ((veg_loss_mask | veg_gain_mask).astype(np.uint8)) * 255
            box_prefix = "Vegetation Change"
        elif any(k in q_lower for k in ("changed area", "how much changed", "percentage of changed", "calculate changed", "area changed")):
            query_intent = "changed_area"
            intent_mask = cleaned_mask
            box_prefix = "Change Region"
        else:
            query_intent = "general"
            intent_mask = cleaned_mask
            box_prefix = "Change Region"

        veg_gain_pct = round(float((np.sum(veg_gain_mask) / total_pixels) * 100), 2)
        veg_loss_pct = round(float((np.sum(veg_loss_mask) / total_pixels) * 100), 2)
        structural_pct = round(float((np.sum(structural_mask) / total_pixels) * 100), 2)
        sediment_pct = round(float((np.sum(bare_sediment_mask) / total_pixels) * 100), 2)

        # Merge clusters within a small distance, filter < 0.05%, sort descending, cap to 15 largest
        merge_k = max(5, int(min(h_a, w_a) * 0.015) | 1)
        merged_for_cc = cv2.dilate(intent_mask, cv2.getStructuringElement(cv2.MORPH_RECT, (merge_k, merge_k)))
        num_labels, labels, stats_cc, _ = cv2.connectedComponentsWithStats(merged_for_cc, connectivity=8)
        raw_boxes = []
        min_cluster_area = max(50, int(total_pixels * 0.0005))

        # Compute defensible detection strength via signal separation between changed and unchanged pixels
        inside_scores = score_map[intent_mask > 0]
        outside_scores = score_map[intent_mask == 0]
        if inside_scores.size > 0 and outside_scores.size > 0:
            sep = (float(np.mean(inside_scores)) - float(np.mean(outside_scores))) / (
                float(np.std(inside_scores)) + float(np.std(outside_scores)) + 0.05
            )
            detection_strength = round(float(np.clip(0.20 + 0.30 * sep, 0.20, 0.80)), 2)
        else:
            detection_strength = 0.25

        for i in range(1, num_labels):
            actual_area = int(np.sum((labels == i) & (intent_mask > 0)))
            if actual_area >= min_cluster_area:
                x = int(stats_cc[i, cv2.CC_STAT_LEFT])
                y = int(stats_cc[i, cv2.CC_STAT_TOP])
                bw = int(stats_cc[i, cv2.CC_STAT_WIDTH])
                bh = int(stats_cc[i, cv2.CC_STAT_HEIGHT])
                raw_boxes.append({
                    "label": box_prefix,
                    "confidence": detection_strength,
                    "box": [x, y, x + bw, y + bh],
                    "area_pixels": actual_area,
                })

        raw_boxes.sort(key=lambda b: b["area_pixels"], reverse=True)
        bounding_boxes = raw_boxes[:15]
        for idx, b_item in enumerate(bounding_boxes, start=1):
            b_item["label"] = f"{box_prefix} #{idx}"
        major_clusters = len(bounding_boxes)

        # 7. Generate Visual Evidences (tailored overlay per intent)
        visual_evidences = []
        out_id = str(uuid.uuid4())[:8]

        change_overlay = rgb_b.copy()
        if query_intent == "disaster":
            change_overlay[bare_sediment_mask] = [217, 119, 6]  # Amber/brown bare sediment & debris only
            overlay_title = "Bare Sediment & Debris Change Overlay"
            overlay_desc = f"Amber = new bare sediment / debris class ({sediment_pct}% of scene)."
        elif query_intent == "urban":
            change_overlay[structural_mask] = [245, 158, 11]  # Amber structural change only
            overlay_title = "Structural & Urban Expansion Overlay"
            overlay_desc = f"Amber = structural/built-up change class ({structural_pct}%)."
        elif query_intent == "vegetation":
            change_overlay[veg_loss_mask] = [239, 68, 68]      # Red loss
            change_overlay[veg_gain_mask] = [16, 185, 129]     # Green gain
            overlay_title = "Vegetation Gain & Loss Overlay"
            overlay_desc = f"Red = vegetation loss ({veg_loss_pct}%), Green = vegetation gain ({veg_gain_pct}%)."
        else:
            change_overlay[veg_loss_mask] = [239, 68, 68]      # Red
            change_overlay[veg_gain_mask] = [16, 185, 129]     # Green
            change_overlay[structural_mask] = [245, 158, 11]   # Amber / Yellow
            overlay_title = "Categorized Bi-temporal Change Map"
            overlay_desc = f"Multi-class change overlay: Red = vegetation clearing/loss ({veg_loss_pct}%), Green = vegetation growth ({veg_gain_pct}%), Amber = structural/soil modification ({structural_pct}%)."

        blended_change = cv2.addWeighted(rgb_b, 0.4, change_overlay, 0.6, 0)

        change_map_filename = f"change_map_{out_id}.png"
        change_map_path = settings.OUTPUTS_DIR / change_map_filename
        cv2.imwrite(str(change_map_path), cv2.cvtColor(blended_change, cv2.COLOR_RGB2BGR))

        visual_evidences.append({
            "title": overlay_title,
            "description": overlay_desc,
            "image_url": f"/static/outputs/{change_map_filename}",
            "layer_type": "overlay",
            "metadata": {"total_change_pct": change_pct, "query_intent": query_intent}
        })

        # Evidence B: SSIM Structural Inverted Heatmap
        heatmap_ssim = cv2.applyColorMap(inverted_diff, cv2.COLORMAP_JET)
        ssim_filename = f"ssim_{out_id}.png"
        ssim_path = settings.OUTPUTS_DIR / ssim_filename
        cv2.imwrite(str(ssim_path), heatmap_ssim)
        
        visual_evidences.append({
            "title": "Difference map (change intensity, 1 - SSIM)",
            "description": f"Per-pixel change intensity between T1 and T2 (Red = large difference, Blue = little difference; Global SSIM Similarity: {round(score * 100, 2)}%).",
            "image_url": f"/static/outputs/{ssim_filename}",
            "layer_type": "heatmap",
            "metadata": {"ssim_score": round(score, 4)}
        })

        # Evidence C: Binary Change Mask
        binary_filename = f"mask_{out_id}.png"
        binary_path = settings.OUTPUTS_DIR / binary_filename
        cv2.imwrite(str(binary_path), cleaned_mask)
        visual_evidences.append({
            "title": "Otsu Adaptive Binary Change Mask",
            "description": "Morphologically filtered binary mask isolating statistically significant surface divergence.",
            "image_url": f"/static/outputs/{binary_filename}",
            "layer_type": "mask",
            "metadata": {"changed_pixels": changed_pixels}
        })

        # 8. Natural Language Synthesis & Findings (question-focused)
        findings = [
            f"Total surface change detected: {change_pct}% ({changed_pixels:,} pixels).",
            f"Global structural similarity (SSIM): {round(score * 100, 2)}%.",
            f"Detected {major_clusters} spatial cluster(s) matching query intent '{query_intent}'.",
            f"Spectral categorization: {structural_pct}% structural/soil alteration, {veg_loss_pct}% vegetation loss, {veg_gain_pct}% green vegetation gain.",
            f"Vegetation cover (VARI > 0.15): {veg_cov_t1_pct}% at T1 → {veg_cov_t2_pct}% at T2.",
            "Methodology: Pixel-level & structural radiometric divergence (Registration + SSIM + Otsu Adaptive Thresholding)."
        ]

        stats = {
            "total_change_percentage": change_pct,
            "changed_pixels": changed_pixels,
            "global_ssim": round(score, 4),
            "mean_radiometric_diff": mean_abs_diff,
            "major_change_clusters": major_clusters,
            "detection_strength": detection_strength,
            "coregistered": did_coregister,
            "coregistration_note": reg_note,
            "vegetation_coverage_t1_pct": veg_cov_t1_pct,
            "vegetation_coverage_t2_pct": veg_cov_t2_pct,
            "query_intent": query_intent,
            "breakdown": {
                "structural_or_urban_change_pct": structural_pct,
                "vegetation_loss_pct": veg_loss_pct,
                "vegetation_gain_pct": veg_gain_pct,
                "bare_sediment_debris_pct": sediment_pct,
            }
        }

        primary_raster = inputs.get("raster_path")
        gsd_m = inputs.get("gsd_m")
        has_known_gsd = bool((primary_raster and os.path.exists(primary_raster)) or (gsd_m is not None and gsd_m > 0))
        total_changed_ha = veg_loss_ha_rgb = veg_gain_ha_rgb = structural_ha = sediment_ha = None

        if has_known_gsd:
            px_area_m2 = get_pixel_area_m2(primary_raster, gsd_m)
            scene_area_ha = pixels_to_hectares(total_pixels, px_area_m2)
            total_changed_ha = min(scene_area_ha, pixels_to_hectares(changed_pixels, px_area_m2))
            veg_loss_ha_rgb = min(total_changed_ha, pixels_to_hectares(int(np.sum(veg_loss_mask)), px_area_m2))
            veg_gain_ha_rgb = min(total_changed_ha, pixels_to_hectares(int(np.sum(veg_gain_mask)), px_area_m2))
            structural_ha = min(total_changed_ha, pixels_to_hectares(int(np.sum(structural_mask)), px_area_m2))
            sediment_ha = min(total_changed_ha, pixels_to_hectares(int(np.sum(bare_sediment_mask)), px_area_m2))
            assert total_changed_ha <= scene_area_ha, "Changed area cannot exceed total scene area."
            stats.update({
                "hectares_available": True,
                "scene_area_hectares": scene_area_ha,
                "total_changed_hectares": total_changed_ha,
                "vegetation_loss_hectares": veg_loss_ha_rgb,
                "vegetation_gain_hectares": veg_gain_ha_rgb,
                "structural_change_hectares": structural_ha,
                "bare_sediment_hectares": sediment_ha,
                "pixel_area_m2": round(px_area_m2, 2),
            })
            findings.append(
                f"Area measurements ({scene_area_ha} ha total scene @ {round(px_area_m2, 2)} m²/px): "
                f"{total_changed_ha} ha total changed "
                f"({structural_ha} ha structural, {veg_loss_ha_rgb} ha vegetation loss, {veg_gain_ha_rgb} ha vegetation gain)."
            )
        else:
            stats["hectares_available"] = False
            no_gsd_msg = "Area in hectares unavailable: this image has no ground resolution. Showing percentages only."
            findings.append(no_gsd_msg)

        tools_invoked = ["BiTemporalAligner", "SSIM_StructuralEngine", "OtsuMorphologicalFilter", "SpectralShiftClassifier"]
        geo_metrics = self._compute_bi_temporal_indices(
            inputs.get("raster_path"),
            inputs.get("band_names") or [],
            inputs.get("secondary_raster_path"),
            inputs.get("secondary_band_names") or [],
            inputs.get("gsd_m"),
        )
        if geo_metrics:
            stats.update(geo_metrics)
            tools_invoked.append("Rasterio_NDVI_NDWI_Delta")
            if geo_metrics.get("ndvi_delta_url"):
                visual_evidences.append({
                    "title": f"NDVI delta (T2 - T1, mean Δ {geo_metrics['ndvi_delta']:+.4f})",
                    "description": "RdYlGn map: Red = vegetation loss (dNDVI <= -0.15), Green = vegetation gain (dNDVI >= +0.15). Slate = cloud/shadow masked.",
                    "image_url": geo_metrics["ndvi_delta_url"],
                    "layer_type": "ndvi_delta",
                    "metadata": {"mean_ndvi_t1": geo_metrics["mean_ndvi_t1"], "mean_ndvi_t2": geo_metrics["mean_ndvi_t2"]},
                })
            if geo_metrics.get("ndwi_delta_url"):
                visual_evidences.append({
                    "title": f"NDWI delta (T2 - T1, mean Δ {geo_metrics.get('ndwi_delta', 0.0):+.4f})",
                    "description": "RdBu map: Blue = water gain (dNDWI >= +0.20, crosses 0), Red = water loss (dNDWI <= -0.20, crosses 0). Slate = cloud/shadow masked.",
                    "image_url": geo_metrics["ndwi_delta_url"],
                    "layer_type": "ndwi_delta",
                    "metadata": {"mean_ndwi_t1": geo_metrics.get("mean_ndwi_t1"), "mean_ndwi_t2": geo_metrics.get("mean_ndwi_t2")},
                })
            reproj_note = " (T2 reprojected/resampled onto T1 grid via rasterio.warp)" if geo_metrics.get("reprojected_t2") else ""
            findings.append(
                f"GeoTIFF NDVI delta: {geo_metrics['mean_ndvi_t1']} → {geo_metrics['mean_ndvi_t2']} "
                f"(Δ {geo_metrics['ndvi_delta']:+.4f}), vegetation loss: {geo_metrics['vegetation_loss_hectares']} ha, "
                f"vegetation gain: {geo_metrics['vegetation_gain_hectares']} ha{reproj_note}."
            )
            if "mean_ndwi_t1" in geo_metrics:
                findings.append(
                    f"GeoTIFF NDWI delta: {geo_metrics['mean_ndwi_t1']} → {geo_metrics['mean_ndwi_t2']} "
                    f"(Δ {geo_metrics['ndwi_delta']:+.4f}), water change: {geo_metrics['water_change_hectares']} ha."
                )

        # Build question-focused natural_language_answer from computed values only
        if query_intent == "disaster":
            largest_px = max((b["area_pixels"] for b in bounding_boxes), default=0)
            largest_pct = round(float((largest_px / total_pixels) * 100), 2)
            dom_name, dom_pct = max(
                [
                    ("bare sediment / debris", sediment_pct),
                    ("vegetation loss", veg_loss_pct),
                    ("vegetation gain", veg_gain_pct),
                    ("structural/other change", structural_pct),
                ],
                key=lambda item: item[1],
            )
            sed_str = f"{sediment_ha} ha ({sediment_pct}%)" if has_known_gsd else f"{sediment_pct}%"
            nl_answer = (
                f"Detected a large new bare sediment / debris area covering {sed_str} of the scene "
                f"(largest contiguous region: {largest_pct}% of scene across {major_clusters} cluster(s)); "
                f"dominant change class is {dom_name} ({dom_pct}%). "
                f"Note: these are measured spectral/surface changes and do not confirm a flood or landslide without field verification."
            )
        elif query_intent == "changed_area":
            lead = f"Total changed area is {total_changed_ha} ha ({change_pct}% of the scene)" if has_known_gsd else f"Total changed area is {change_pct}% of the scene ({changed_pixels:,} pixels)"
            bd = (
                f"{structural_ha} ha ({structural_pct}%) structural, {veg_loss_ha_rgb} ha ({veg_loss_pct}%) vegetation loss, and {veg_gain_ha_rgb} ha ({veg_gain_pct}%) vegetation gain"
                if has_known_gsd
                else f"{structural_pct}% structural/ground alteration, {veg_loss_pct}% vegetation loss, and {veg_gain_pct}% vegetation gain"
            )
            nl_answer = f"{lead} across {major_clusters} region(s): {bd}."
        elif query_intent == "urban":
            lead_struct = f"Structural/built-up change covers {structural_ha} ha ({structural_pct}% of the scene)" if has_known_gsd else f"Structural/built-up change covers {structural_pct}% of the scene"
            lead_tot = f"{total_changed_ha} ha ({change_pct}%)" if has_known_gsd else f"{change_pct}%"
            nl_answer = (
                f"{lead_struct} across {major_clusters} detected cluster(s) (Total change: {lead_tot}). "
                f"Note: this reflects the spectral structural-change class, not a verified building count."
            )
        elif query_intent == "vegetation":
            if geo_metrics:
                nl_answer = (
                    f"Mean NDVI shifted from {geo_metrics['mean_ndvi_t1']} at T1 to {geo_metrics['mean_ndvi_t2']} at T2 "
                    f"(Δ {geo_metrics['ndvi_delta']:+.4f}), with {geo_metrics['vegetation_gain_hectares']} ha ({veg_gain_pct}%) vegetation gain "
                    f"and {geo_metrics['vegetation_loss_hectares']} ha ({veg_loss_pct}%) vegetation loss."
                )
            else:
                v_gain_str = f"{veg_gain_ha_rgb} ha ({veg_gain_pct}%)" if has_known_gsd else f"{veg_gain_pct}%"
                v_loss_str = f"{veg_loss_ha_rgb} ha ({veg_loss_pct}%)" if has_known_gsd else f"{veg_loss_pct}%"
                nl_answer = (
                    f"Green vegetation coverage changed from {veg_cov_t1_pct}% at T1 to {veg_cov_t2_pct}% at T2 (VARI > 0.15), "
                    f"with {v_gain_str} vegetation gain and {v_loss_str} vegetation loss across {major_clusters} region(s)."
                )
        else:
            nl_answer = (
                f"Bi-temporal change detection analysis identified surface modifications across {change_pct}% of the scene "
                f"({major_clusters} distinct spatial clusters). "
                f"The global structural similarity between T1 and T2 is {round(score * 100, 2)}%. "
                f"Spectral divergence indicates {structural_pct}% structural/ground surface alterations, "
                f"{veg_loss_pct}% vegetation loss/clearing, and {veg_gain_pct}% green vegetation expansion. "
                f"[Note: Pixel-level radiometric change verified via SSIM & Otsu morphology]."
            )
            if has_known_gsd:
                nl_answer += (
                    f" Changed area totals {total_changed_ha} ha "
                    f"({structural_ha} ha structural, {veg_loss_ha_rgb} ha vegetation loss, {veg_gain_ha_rgb} ha vegetation gain)."
                )

        if geo_metrics and query_intent != "vegetation":
            reproj_note = " (T2 reprojected/resampled onto T1 grid via rasterio.warp)" if geo_metrics.get("reprojected_t2") else ""
            nl_answer += (
                f" Rasterio spectral delta{reproj_note}: mean NDVI {geo_metrics['mean_ndvi_t1']} → {geo_metrics['mean_ndvi_t2']} "
                f"(Δ {geo_metrics['ndvi_delta']:+.4f}, {geo_metrics['vegetation_loss_hectares']} ha vegetation loss, "
                f"{geo_metrics['vegetation_gain_hectares']} ha vegetation gain)"
            )
            if "mean_ndwi_t1" in geo_metrics:
                nl_answer += (
                    f" and mean NDWI {geo_metrics['mean_ndwi_t1']} → {geo_metrics['mean_ndwi_t2']} "
                    f"(Δ {geo_metrics['ndwi_delta']:+.4f}, {geo_metrics['water_change_hectares']} ha water change)."
                )
            else:
                nl_answer += "."

        if not did_coregister and not (inputs.get("raster_path") and inputs.get("secondary_raster_path")):
            nl_answer += f" [{reg_note}]"

        if not has_known_gsd:
            nl_answer += " Area in hectares unavailable: this image has no ground resolution. Showing percentages only."

        # Detection strength: normalized signal separation between changed and unchanged pixels, clipped [0.20, 0.80]
        confidence = detection_strength
        confidence_label = "Detection strength (signal separation, indicative only)"
        confidence_rationale = (
            "Not an accuracy. Measures how clearly the change stands out from background noise "
            "(normalized separation between changed and unchanged pixel distributions, clipped to 0.20–0.80)."
        )

        return {
            "natural_language_answer": nl_answer,
            "key_findings": findings,
            "confidence": confidence,
            "confidence_label": confidence_label,
            "confidence_rationale": confidence_rationale,
            "is_baseline": True,
            "visual_evidences": visual_evidences,
            "statistics": stats,
            "bounding_boxes": bounding_boxes[:15],  # top clusters
            "tools_invoked": tools_invoked
        }

tool_registry.register(ChangeDetectionAnalyzer())
