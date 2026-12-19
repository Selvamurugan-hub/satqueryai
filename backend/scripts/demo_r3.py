"""
End-to-end R3 real-data evidence script using CDSE Sentinel-2 L2A (UTM 10 m, single date per T1/T2).
Saves:
  docs/evidence/r3/change_export.geojson
  docs/evidence/r3/report.pdf
  docs/evidence/r3/summary.json
Never prints or writes credentials.
"""
import json
import time
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image

from backend.app.analysis.change_detection import ChangeDetectionAnalyzer, polygonize_change_class_raster
from backend.app.services import cdse_client
from backend.app.services.pdf_report import generate_pdf_report

OUT_DIR = Path("docs/evidence/r3")
BBOX = [76.95, 11.00, 76.98, 11.03]  # ~3.3 km x 3.3 km (Coimbatore, India)
DATE_1 = "2023-02-01"
DATE_2 = "2025-02-01"


def _make_preview_png(tif_path: Path, png_path: Path) -> None:
    """Create a false/true-colour 8-bit preview PNG from [B03, B04, B08, SCL] GeoTIFF."""
    with rasterio.open(str(tif_path)) as src:
        g, r, nir = src.read(1).astype(np.float32), src.read(2).astype(np.float32), src.read(3).astype(np.float32)

    def _stretch(arr: np.ndarray) -> np.ndarray:
        lo, hi = np.percentile(arr, [2, 98])
        if hi <= lo:
            return np.zeros_like(arr, dtype=np.uint8)
        return np.clip((arr - lo) / (hi - lo) * 255.0, 0, 255).astype(np.uint8)

    # Display NIR-Red-Green stretched preview if no blue band is present
    rgb = np.stack([_stretch(r), _stretch(g), _stretch(nir * 0.65)], axis=-1)
    Image.fromarray(rgb, mode="RGB").save(str(png_path), format="PNG")


def _fetch_with_retry(target_date: str, out_tif: Path, retries: int = 3) -> dict:
    last_exc = None
    for attempt in range(retries):
        try:
            return cdse_client.fetch_s2_for_date(
                bbox=BBOX,
                target_date=target_date,
                window_days=15,
                output_path=out_tif,
                max_cloud_cover=40.0,
            )
        except Exception as exc:
            last_exc = exc
            time.sleep(1.5 * (attempt + 1))
    raise last_exc


def run_demo() -> dict:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    t1_tif = OUT_DIR / "t1_s2_utm.tif"
    t2_tif = OUT_DIR / "t2_s2_utm.tif"
    t1_png = OUT_DIR / "t1_preview.png"
    t2_png = OUT_DIR / "t2_preview.png"

    meta1 = _fetch_with_retry(DATE_1, t1_tif)
    meta2 = _fetch_with_retry(DATE_2, t2_tif)
    _make_preview_png(t1_tif, t1_png)
    _make_preview_png(t2_tif, t2_png)

    res = ChangeDetectionAnalyzer().execute({
        "primary_image_path": str(t1_png),
        "secondary_image_path": str(t2_png),
        "raster_path": str(t1_tif),
        "secondary_raster_path": str(t2_tif),
        "band_names": meta1["band_names"],
        "secondary_band_names": meta2["band_names"],
        "gsd_m": meta1["gsd_m"],
        "user_query": "Compare vegetation and water change between 2023 and 2025",
    })

    stats = res["statistics"]
    analysis_id = "demo-r3-cdse"

    # Polygonize class raster to QGIS-ready GeoJSON
    fc = polygonize_change_class_raster(
        class_raster_path=stats["class_raster_path"],
        analysis_id=analysis_id,
        date_before=meta1["date"],
        date_after=meta2["date"],
        source="cdse",
    )
    geojson_path = OUT_DIR / "change_export.geojson"
    geojson_path.write_text(json.dumps(fc, indent=2), encoding="utf-8")

    # Generate PDF report
    analysis_payload = {
        "id": analysis_id,
        "task_type": "CHANGE_DETECTION",
        "user_query": "Compare vegetation and water change between 2023 and 2025",
        "created_at": f"{meta1['date']} -> {meta2['date']}",
        "confidence": res["confidence"],
        "confidence_label": res["confidence_label"],
        "confidence_rationale": res["confidence_rationale"],
        "is_baseline": True,
        "natural_language_answer": res["natural_language_answer"],
        "key_findings": res["key_findings"],
        "visual_evidences": res["visual_evidences"],
        "statistics": stats,
        "bounding_boxes": res["bounding_boxes"],
        "execution_summary": {"tools_invoked": res["tools_invoked"], "execution_time_seconds": 0.0},
    }
    pdf_src = Path(generate_pdf_report(analysis_payload, str(t1_png), str(t2_png)))
    pdf_dst = OUT_DIR / "report.pdf"
    pdf_dst.write_bytes(pdf_src.read_bytes())

    summary = {
        "aoi_bbox_4326": BBOX,
        "crs": meta1["crs"],
        "pixel_area_m2": stats.get("pixel_area_m2"),
        "t1": {"date": meta1["date"], "acquired_at": meta1["acquired_at"], "cloud_cover": meta1["cloud_cover"], "masked_pct": stats.get("cloud_masked_t1_pct")},
        "t2": {"date": meta2["date"], "acquired_at": meta2["acquired_at"], "cloud_cover": meta2["cloud_cover"], "masked_pct": stats.get("cloud_masked_t2_pct")},
        "mean_ndvi_t1": stats.get("mean_ndvi_t1"),
        "mean_ndvi_t2": stats.get("mean_ndvi_t2"),
        "ndvi_delta": stats.get("ndvi_delta"),
        "mean_ndwi_t1": stats.get("mean_ndwi_t1"),
        "mean_ndwi_t2": stats.get("mean_ndwi_t2"),
        "ndwi_delta": stats.get("ndwi_delta"),
        "vegetation_loss_hectares": stats.get("vegetation_loss_hectares"),
        "vegetation_gain_hectares": stats.get("vegetation_gain_hectares"),
        "water_gain_hectares": stats.get("water_gain_hectares"),
        "water_loss_hectares": stats.get("water_loss_hectares"),
        "geojson_feature_count": len(fc["features"]),
        "geojson_path": str(geojson_path),
        "pdf_path": str(pdf_dst),
        "pdf_size_bytes": pdf_dst.stat().st_size,
    }
    (OUT_DIR / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return summary


if __name__ == "__main__":
    run_demo()
