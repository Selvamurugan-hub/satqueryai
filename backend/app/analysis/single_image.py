import os
import uuid
from typing import Any, Dict, List, Optional
import cv2
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
import pyproj
import rasterio
from rasterio.warp import transform as warp_transform

from backend.app.analysis.base import AnalysisTool, tool_registry
from backend.app.analysis.vqa import detect_rgb_water_mask
from backend.app.core.config import settings
from backend.app.utils.geo import get_pixel_area_m2, pixels_to_hectares

_GEOD = pyproj.Geod(ellps="WGS84")
SCL_CLOUD_SHADOW_CLASSES = {3, 8, 9, 10}


class SingleImageAnalyzer(AnalysisTool):
    name = "SingleImageAnalyzer"
    description = "Comprehensive spatial, spectral, edge, and statistical analysis of satellite rasters."
    is_baseline = True

    def can_handle(self, task_type: str) -> bool:
        return task_type in ["SINGLE_IMAGE_ANALYSIS", "GENERAL_IMAGE_ANALYSIS"]

    def _compute_multispectral_indices(
        self,
        raster_path: str,
        band_names: List[str],
        preview_rgb: np.ndarray,
        edge_density: float,
        stats: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        if not raster_path or not os.path.exists(raster_path) or not band_names:
            return None
        if "nir" not in band_names or "red" not in band_names:
            return None

        with rasterio.open(str(raster_path)) as src:
            data = src.read().astype(np.float32)
            nodata = src.nodata
            crs = src.crs
            transform = src.transform
            r_h, r_w = src.height, src.width

            cx_map, cy_map = src.xy(r_h / 2.0, r_w / 2.0)
            if crs:
                lons, lats = warp_transform(crs, "EPSG:4326", [cx_map], [cy_map])
                centroid_lon = round(float(lons[0]), 6)
                centroid_lat = round(float(lats[0]), 6)
            else:
                centroid_lon, centroid_lat = 0.0, 0.0

            if crs and not crs.is_geographic:
                pixel_area_m2 = float(abs(transform.a * transform.e))
            else:
                left, bottom, right, top = rasterio.transform.array_bounds(r_h, r_w, transform)
                mid_lat = (bottom + top) / 2.0
                mid_lon = (left + right) / 2.0
                _, _, w_m = _GEOD.inv(left, mid_lat, right, mid_lat)
                _, _, h_m = _GEOD.inv(mid_lon, bottom, mid_lon, top)
                pixel_area_m2 = float((w_m * h_m) / max(r_h * r_w, 1))

        nir = data[band_names.index("nir")]
        red = data[band_names.index("red")]

        valid = np.isfinite(nir) & np.isfinite(red) & ((nir + red) > 0)
        if nodata is not None:
            valid &= (nir != nodata) & (red != nodata)

        cloud_masked_pct = 0.0
        if "scl" in band_names:
            scl = data[band_names.index("scl")].astype(np.int32)
            cloud_mask = np.isin(scl, list(SCL_CLOUD_SHADOW_CLASSES))
            cloud_masked_pct = round(float(np.mean(cloud_mask) * 100.0), 2)
            valid &= ~cloud_mask

        valid_count = int(np.sum(valid))
        total_pixels = r_h * r_w
        total_area_ha = pixels_to_hectares(total_pixels, pixel_area_m2)
        total_area_km2 = round((total_pixels * pixel_area_m2) / 1_000_000.0, 4)

        ndvi = np.zeros_like(nir, dtype=np.float32)
        ndvi[valid] = np.clip((nir[valid] - red[valid]) / (nir[valid] + red[valid] + 1e-6), -1.0, 1.0)

        veg_mask = valid & (ndvi > 0.2)
        veg_pixels = int(np.sum(veg_mask))
        veg_pct = round((veg_pixels / max(valid_count, 1)) * 100.0, 2)
        veg_area_ha = pixels_to_hectares(veg_pixels, pixel_area_m2)
        veg_area_km2 = round((veg_pixels * pixel_area_m2) / 1_000_000.0, 4)
        mean_ndvi = round(float(np.mean(ndvi[valid])) if valid_count > 0 else 0.0, 4)

        stats.update({
            "spectral_source": "Multi-Band GeoTIFF (Sentinel-2)",
            "mean_ndvi": mean_ndvi,
            "estimated_vegetation_coverage_pct": veg_pct,
            "vegetation_area_hectares": veg_area_ha,
            "vegetation_area_km2": veg_area_km2,
            "total_area_hectares": total_area_ha,
            "total_area_km2": total_area_km2,
            "cloud_masked_pct": cloud_masked_pct,
            "centroid_lat": centroid_lat,
            "centroid_lon": centroid_lon,
        })

        water_pct = 0.0
        water_area_ha = 0.0
        if "green" in band_names:
            green = data[band_names.index("green")]
            ndwi = np.zeros_like(nir, dtype=np.float32)
            g_valid = valid & np.isfinite(green) & ((green + nir) > 0)
            ndwi[g_valid] = np.clip((green[g_valid] - nir[g_valid]) / (green[g_valid] + nir[g_valid] + 1e-6), -1.0, 1.0)
            water_mask = g_valid & (ndwi > 0.1)
            water_pixels = int(np.sum(water_mask))
            water_pct = round((water_pixels / max(valid_count, 1)) * 100.0, 2)
            water_area_ha = round((water_pixels * pixel_area_m2) / 10_000.0, 2)
            stats["mean_ndwi"] = round(float(np.mean(ndwi[g_valid])) if np.any(g_valid) else 0.0, 4)
            stats["water_area_hectares"] = water_area_ha
        stats["estimated_water_coverage_pct"] = water_pct

        swir_band = "swir16" if "swir16" in band_names else ("swir22" if "swir22" in band_names else None)
        if swir_band:
            swir = data[band_names.index(swir_band)]
            ndbi = np.zeros_like(nir, dtype=np.float32)
            s_valid = valid & np.isfinite(swir) & ((swir + nir) > 0)
            ndbi[s_valid] = np.clip((swir[s_valid] - nir[s_valid]) / (swir[s_valid] + nir[s_valid] + 1e-6), -1.0, 1.0)
            built_pixels = int(np.sum(s_valid & (ndbi > 0.0)))
            stats["mean_ndbi"] = round(float(np.mean(ndbi[s_valid])) if np.any(s_valid) else 0.0, 4)
            stats["built_up_area_hectares"] = round((built_pixels * pixel_area_m2) / 10_000.0, 2)

        # Render NDVI visual overlay matched to preview dimensions
        ndvi_norm = ((ndvi + 1.0) / 2.0 * 255.0).astype(np.uint8)
        if ndvi_norm.shape[:2] != preview_rgb.shape[:2]:
            ndvi_norm = cv2.resize(ndvi_norm, (preview_rgb.shape[1], preview_rgb.shape[0]), interpolation=cv2.INTER_NEAREST)
        ndvi_colormap = cv2.applyColorMap(ndvi_norm, cv2.COLORMAP_SUMMER)
        blended_ndvi = cv2.addWeighted(cv2.cvtColor(preview_rgb, cv2.COLOR_RGB2BGR), 0.45, ndvi_colormap, 0.55, 0)

        out_id = str(uuid.uuid4())[:8]
        ndvi_filename = f"ndvi_{out_id}.png"
        cv2.imwrite(str(settings.OUTPUTS_DIR / ndvi_filename), blended_ndvi)

        tools = ["GeoTIFF_RasterReader"]
        if "scl" in band_names:
            tools.append("SCL_CloudMasker")
        tools.extend(["NDVI_NDWI_NDBI_Calculator", "CannyEdgeAnalyzer", "HistogramEngine"])

        findings = [
            f"Scene footprint: {total_area_ha} hectares ({total_area_km2} km²) centered at ({centroid_lat}°, {centroid_lon}°).",
            f"Mean NDVI: {mean_ndvi} with healthy vegetation (NDVI > 0.2) covering {veg_area_ha} ha ({veg_pct}%).",
            f"Open water (NDWI > 0.1): {water_area_ha} ha ({water_pct}%).",
            f"SCL cloud/shadow pixels masked: {cloud_masked_pct}% | Structural edge density: {edge_density}%.",
        ]
        if "built_up_area_hectares" in stats:
            findings.append(f"Built-up / bare surface proxy (NDBI > 0): {stats['built_up_area_hectares']} ha (mean NDBI {stats['mean_ndbi']}).")

        nl_answer = (
            f"Multispectral GeoTIFF analysis completed over {total_area_ha} ha ({total_area_km2} km²) "
            f"centered at ({centroid_lat}° N, {centroid_lon}° E). "
            f"Computed NDVI (mean {mean_ndvi}) shows {veg_area_ha} hectares ({veg_pct}%) of active vegetation "
            f"and {water_area_ha} hectares ({water_pct}%) of surface water (NDWI), with {cloud_masked_pct}% cloud/shadow masked via SCL."
        )

        return {
            "ndvi_evidence": {
                "title": "Multispectral NDVI Vegetation Health",
                "description": f"Real NIR/Red NDVI overlay ({veg_area_ha} ha vegetation, {cloud_masked_pct}% SCL cloud-masked).",
                "image_url": f"/static/outputs/{ndvi_filename}",
                "layer_type": "overlay",
                "metadata": {"mean_ndvi": mean_ndvi, "vegetation_area_hectares": veg_area_ha},
            },
            "findings": findings,
            "nl_answer": nl_answer,
            "tools_invoked": tools,
            "confidence_rationale": "Computed directly from calibrated multi-band GeoTIFF reflectance (NIR, Red, Green, SWIR) with SCL cloud masking and CRS pixel area.",
        }

    def execute(self, inputs: Dict[str, Any], parameters: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        image_path = inputs.get("primary_image_path")
        if not image_path or not os.path.exists(image_path):
            raise ValueError(f"Primary image path '{image_path}' not found.")

        # Read preview image
        bgr = cv2.imread(str(image_path), cv2.IMREAD_UNCHANGED)
        if bgr is None:
            raise ValueError("Could not decode image file.")

        h, w = bgr.shape[:2]
        channels = 1 if len(bgr.shape) == 2 else bgr.shape[2]

        if channels == 1:
            rgb = cv2.cvtColor(bgr, cv2.COLOR_GRAY2RGB)
        elif channels >= 3:
            rgb = cv2.cvtColor(bgr[:, :, :3], cv2.COLOR_BGR2RGB)
        else:
            rgb = bgr

        # 1. Band & Color Statistics
        r_chan = rgb[:, :, 0].astype(np.float32)
        g_chan = rgb[:, :, 1].astype(np.float32)
        b_chan = rgb[:, :, 2].astype(np.float32)

        stats: Dict[str, Any] = {
            "dimensions": {"width": w, "height": h, "total_pixels": w * h},
            "channels": channels,
            "mean_brightness": round(float(np.mean(rgb)), 2),
            "std_dev_brightness": round(float(np.std(rgb)), 2),
            "dynamic_range": {"min": int(np.min(rgb)), "max": int(np.max(rgb))},
            "channel_means": {
                "red": round(float(np.mean(r_chan)), 2),
                "green": round(float(np.mean(g_chan)), 2),
                "blue": round(float(np.mean(b_chan)), 2),
            },
            "channel_std": {
                "red": round(float(np.std(r_chan)), 2),
                "green": round(float(np.std(g_chan)), 2),
                "blue": round(float(np.std(b_chan)), 2),
            },
        }

        # 2. Structural & Edge Analysis (Canny)
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
        edges = cv2.Canny(gray, 50, 150)
        edge_pixel_count = int(np.sum(edges > 0))
        edge_density = round(float((edge_pixel_count / (w * h)) * 100), 2)
        stats["edge_density_pct"] = edge_density
        stats["structural_complexity"] = (
            "High (Urban/Rugged)" if edge_density > 8.0 else ("Moderate" if edge_density > 3.0 else "Low (Smooth/Water/Uniform)")
        )

        out_id = str(uuid.uuid4())[:8]
        visual_evidences: List[Dict[str, Any]] = []

        # 3. Try real multispectral GeoTIFF computation when raster_path + NIR/Red exist
        raster_path = inputs.get("raster_path")
        band_names = inputs.get("band_names") or []
        ms_result = self._compute_multispectral_indices(
            raster_path=raster_path,
            band_names=band_names,
            preview_rgb=rgb,
            edge_density=edge_density,
            stats=stats,
        )

        if ms_result:
            visual_evidences.append(ms_result["ndvi_evidence"])
            findings = ms_result["findings"]
            nl_answer = ms_result["nl_answer"]
            tools_invoked = ms_result["tools_invoked"]
            confidence_rationale = ms_result["confidence_rationale"]
        else:
            # Fallback to RGB VARI index when no multispectral raster_path is available
            denom_vari = g_chan + r_chan - b_chan
            denom_vari[denom_vari == 0] = 1e-6
            vari = (g_chan - r_chan) / denom_vari
            vari_clipped = np.clip(vari, -1.0, 1.0)

            veg_mask = (vari_clipped > 0.1).astype(np.uint8) * 255
            veg_percentage = round(float((np.sum(veg_mask > 0) / (w * h)) * 100), 2)
            stats["estimated_vegetation_coverage_pct"] = veg_percentage

            water_mask = detect_rgb_water_mask(rgb)
            water_percentage = round(float((np.sum(water_mask) / (w * h)) * 100), 2)
            if water_percentage < 1.0:
                water_percentage = 0.0
            stats["estimated_water_coverage_pct"] = water_percentage

            vari_norm = ((vari_clipped + 1.0) / 2.0 * 255).astype(np.uint8)
            vari_colormap = cv2.applyColorMap(vari_norm, cv2.COLORMAP_SUMMER)
            blended_vari = cv2.addWeighted(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), 0.5, vari_colormap, 0.5, 0)
            vari_vis_filename = f"vari_{out_id}.png"
            cv2.imwrite(str(settings.OUTPUTS_DIR / vari_vis_filename), blended_vari)
            visual_evidences.append({
                "title": "Visible Spectral Vegetation Index (VARI)",
                "description": f"Visible Atmospherically Resistant Index overlay delineating canopy and green biomass ({veg_percentage}% green cover).",
                "image_url": f"/static/outputs/{vari_vis_filename}",
                "layer_type": "overlay",
                "metadata": {"veg_percentage": veg_percentage},
            })

            findings = [
                f"Image dimensions: {w} × {h} pixels across {channels} spectral channel(s).",
                f"Mean scene radiometric brightness is {stats['mean_brightness']} with std dev {stats['std_dev_brightness']}.",
                f"Estimated green biomass / vegetation coverage: {veg_percentage}% of scene.",
                f"Structural edge density: {edge_density}% ({stats['structural_complexity']} complexity).",
            ]
            if water_percentage >= 1.0:
                findings.append(f"Water-hue smooth surface (RGB heuristic): {water_percentage}%.")
                water_summary = f"and {water_percentage}% water-hue smooth surface (RGB heuristic)"
            else:
                findings.append("No significant water bodies detected (< 1% water-hue smooth surface).")
                water_summary = "and no significant water bodies detected (0%)"

            nl_answer = (
                f"Single-image remote sensing analysis completed for the {w}×{h} scene. "
                f"The image exhibits a mean radiometric brightness of {stats['mean_brightness']} "
                f"and an edge complexity of {edge_density}% ({stats['structural_complexity']}). "
                f"Spectral vegetation analysis (VARI) indicates approximately {veg_percentage}% green biomass cover "
                f"{water_summary}."
            )
            tools_invoked = ["RadiometricProfiler", "VARI_IndexCalculator", "CannyEdgeAnalyzer", "HistogramEngine"]
            confidence_rationale = (
                "RGB heuristic, no NIR band, indicative only; computed from RGB VARI and Canny edge density."
            )

        # Edge Detection Visualization
        edge_vis_filename = f"edge_{out_id}.png"
        edge_rgb = np.zeros_like(rgb)
        edge_rgb[edges > 0] = [6, 182, 212]
        cv2.imwrite(str(settings.OUTPUTS_DIR / edge_vis_filename), cv2.cvtColor(edge_rgb, cv2.COLOR_RGB2BGR))
        visual_evidences.append({
            "title": "Structural Edge & Boundary Map",
            "description": f"Canny edge extraction highlighting structural features, roads, and land boundaries ({edge_density}% edge density).",
            "image_url": f"/static/outputs/{edge_vis_filename}",
            "layer_type": "edges",
            "metadata": {"edge_density": edge_density},
        })

        # Spectral Channel Histogram
        hist_filename = f"hist_{out_id}.png"
        hist_path = settings.OUTPUTS_DIR / hist_filename
        fig, ax = plt.subplots(figsize=(6, 3.5), facecolor='#0B132B')
        ax.set_facecolor('#1C2541')
        colors = ('#EF4444', '#10B981', '#3B82F6')
        labels = ('Red Band', 'Green Band', 'Blue Band')
        for i, col in enumerate(colors):
            hist = cv2.calcHist([rgb], [i], None, [256], [0, 256])
            ax.plot(hist, color=col, label=labels[i], alpha=0.85, linewidth=1.5)
        ax.set_title("Radiometric Band Histograms", color='#E2E8F0', fontsize=11, fontweight='bold')
        ax.set_xlabel("Digital Number (DN) / Reflectance (0-255)", color='#94A3B8', fontsize=9)
        ax.set_ylabel("Pixel Frequency", color='#94A3B8', fontsize=9)
        ax.tick_params(colors='#94A3B8', labelsize=8)
        for spine in ax.spines.values():
            spine.set_color('#334155')
        ax.legend(facecolor='#1C2541', edgecolor='#334155', labelcolor='#E2E8F0', fontsize=8)
        plt.tight_layout()
        plt.savefig(str(hist_path), dpi=150, facecolor=fig.get_facecolor())
        plt.close(fig)
        visual_evidences.append({
            "title": "Radiometric Histogram",
            "description": "Multi-band radiometric reflectance distribution indicating dynamic range, contrast, and sensor saturation.",
            "image_url": f"/static/outputs/{hist_filename}",
            "layer_type": "histogram",
            "metadata": {"mean_brightness": stats["mean_brightness"]},
        })

        return {
            "natural_language_answer": nl_answer,
            "key_findings": findings,
            "confidence": 0.90 if ms_result else 0.58,
            "confidence_label": "Baseline Metric (Sentinel-2 Multispectral)" if ms_result else "RGB Heuristic (indicative only)",
            "confidence_rationale": confidence_rationale,
            "is_baseline": True,
            "visual_evidences": visual_evidences,
            "statistics": stats,
            "bounding_boxes": [],
            "tools_invoked": tools_invoked,
        }


tool_registry.register(SingleImageAnalyzer())
