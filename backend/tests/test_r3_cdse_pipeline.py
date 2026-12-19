from pathlib import Path
from unittest.mock import MagicMock, patch

import numpy as np
import rasterio
from PIL import Image
from rasterio.transform import from_origin
from shapely.geometry import shape

from backend.app.analysis.change_detection import ChangeDetectionAnalyzer, polygonize_change_class_raster
from backend.app.core.config import settings
from backend.app.services import cdse_client
from backend.app.services.pdf_report import generate_pdf_report
from backend.app.utils.geo import get_pixel_area_m2, pixels_to_hectares


def _write_utm_4band(path: Path, g: np.ndarray, r: np.ndarray, nir: np.ndarray, scl: np.ndarray) -> None:
    h, w = g.shape
    with rasterio.open(
        str(path),
        "w",
        driver="GTiff",
        height=h,
        width=w,
        count=4,
        dtype="uint16",
        crs="EPSG:32643",
        transform=from_origin(713000.0, 1220000.0, 10.0, 10.0),
    ) as dst:
        dst.write(np.stack([g, r, nir, scl], axis=0).astype(np.uint16))


def test_r3_ndvi_ndwi_scl_snow_mask_and_area_roundtrip(tmp_path: Path):
    h, w = 60, 60  # 3600 px @ 100 m^2 = 36 ha
    g1 = np.full((h, w), 800, dtype=np.uint16)
    r1 = np.full((h, w), 600, dtype=np.uint16)
    nir1 = np.full((h, w), 3000, dtype=np.uint16)  # healthy veg (NDVI = 0.67, NDWI = -0.58)
    scl1 = np.full((h, w), 4, dtype=np.uint16)

    g2, r2, nir2, scl2 = g1.copy(), r1.copy(), nir1.copy(), scl1.copy()
    # Known 20x20 = 400 px = 4.00 ha vegetation-loss block (cleared to bare soil)
    r2[10:30, 10:30] = 2200
    nir2[10:30, 10:30] = 2000
    # Known 10x10 = 100 px = 1.00 ha snow/cloud SCL=11 masked region (must be excluded)
    r2[40:50, 40:50] = 4500
    nir2[40:50, 40:50] = 500
    scl2[40:50, 40:50] = 11  # snow

    t1 = tmp_path / "t1.tif"
    t2 = tmp_path / "t2.tif"
    _write_utm_4band(t1, g1, r1, nir1, scl1)
    _write_utm_4band(t2, g2, r2, nir2, scl2)

    p1 = tmp_path / "p1.png"
    p2 = tmp_path / "p2.png"
    Image.fromarray(np.full((h, w, 3), 100, dtype=np.uint8)).save(str(p1))
    Image.fromarray(np.full((h, w, 3), 100, dtype=np.uint8)).save(str(p2))

    # True UTM pixel area must be exactly 100.0 m^2
    assert get_pixel_area_m2(str(t1)) == 100.0
    assert pixels_to_hectares(400, 100.0) == 4.0

    res = ChangeDetectionAnalyzer().execute({
        "primary_image_path": str(p1),
        "secondary_image_path": str(p2),
        "raster_path": str(t1),
        "secondary_raster_path": str(t2),
        "band_names": ["green", "red", "nir", "scl"],
        "secondary_band_names": ["green", "red", "nir", "scl"],
        "gsd_m": 10.0,
        "user_query": "Compare vegetation and water change",
    })
    st = res["statistics"]
    assert st["cloud_masked_t2_pct"] > 2.0  # 100/3600 = 2.78%
    assert abs(st["vegetation_loss_hectares"] - 4.0) <= 0.1  # within 2.5% of exact 4.00 ha

    # GeoJSON round-trip with shapely: valid EPSG:4326 geometries & summed area within 2%
    fc = polygonize_change_class_raster(
        class_raster_path=st["class_raster_path"],
        analysis_id="test-r3-id",
        date_before="2023-02-01",
        date_after="2025-02-01",
        source="cdse",
    )
    assert fc["type"] == "FeatureCollection"
    assert len(fc["features"]) >= 1
    veg_feats = [f for f in fc["features"] if f["properties"]["change_class"] == "vegetation_loss"]
    sum_ha = sum(f["properties"]["area_ha"] for f in veg_feats)
    assert abs(sum_ha - 4.0) / 4.0 <= 0.02
    for f in veg_feats:
        g = shape(f["geometry"])
        assert g.is_valid
        minx, miny, maxx, maxy = g.bounds
        assert 68.0 <= minx <= 98.0 and 6.0 <= miny <= 37.0
        for req_k in ("change_class", "area_ha", "date_before", "date_after", "analysis_id", "source"):
            assert req_k in f["properties"]

    # PDF generation is non-empty
    pdf_path = Path(generate_pdf_report({
        "id": "test-r3-pdf",
        "task_type": "CHANGE_DETECTION",
        "user_query": "Compare vegetation change",
        "confidence": res["confidence"],
        "confidence_label": res["confidence_label"],
        "confidence_rationale": res["confidence_rationale"],
        "natural_language_answer": res["natural_language_answer"],
        "key_findings": res["key_findings"],
        "visual_evidences": res["visual_evidences"],
        "statistics": st,
        "bounding_boxes": res["bounding_boxes"],
    }, str(p1), str(p2)))
    assert pdf_path.exists() and pdf_path.stat().st_size > 1000
    pdf_path.unlink(missing_ok=True)


def test_mocked_cdse_fetch_s2_for_date_utm_single_day(monkeypatch, tmp_path: Path):
    monkeypatch.setattr(settings, "CDSE_CLIENT_ID", "fake-id")
    monkeypatch.setattr(settings, "CDSE_CLIENT_SECRET", "fake-secret")
    monkeypatch.setattr(settings, "STAC_RASTERS_DIR", tmp_path)
    cdse_client.clear_token_cache()

    tif_src = tmp_path / "src_utm.tif"
    z = np.full((20, 20), 1000, dtype=np.uint16)
    _write_utm_4band(tif_src, z, z, z, np.full((20, 20), 4, dtype=np.uint16))
    tif_bytes = tif_src.read_bytes()

    fake_scene = {"item_id": "S2A_ONE", "datetime": "2023-02-04T05:12:00Z", "date": "2023-02-04", "cloud_cover": 2.5}
    mock_resp = MagicMock(status_code=200, content=tif_bytes, headers={})
    mock_http = MagicMock()
    mock_http.__enter__.return_value.post.return_value = mock_resp

    with patch("backend.app.services.cdse_client.find_least_cloudy_scene_for_date", return_value=fake_scene), \
         patch("backend.app.services.cdse_client.get_token", return_value="tok"), \
         patch("backend.app.services.cdse_client.httpx.Client", return_value=mock_http):
        meta = cdse_client.fetch_s2_for_date(
            bbox=[76.95, 11.00, 76.97, 11.02],
            target_date="2023-02-01",
            window_days=10,
            output_path=tmp_path / "out_utm.tif",
        )
        assert meta["date"] == "2023-02-04"
        assert meta["cloud_cover"] == 2.5
        assert meta["crs"] == "EPSG:32643"
        assert meta["pixel_area_m2"] == 100.0
        assert meta["reflectance_scale"] == 10000.0
