import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import numpy as np
import pytest
import rasterio
from fastapi.testclient import TestClient
from rasterio.transform import from_origin

from backend.app.analysis.cross_sensor import (
    CrossSensorAnalyzer,
    compute_cross_sensor_confidence,
    compute_iou_and_kappa,
    lee_speckle_filter,
)
from backend.app.core.config import settings
from backend.app.main import app
from backend.app.services import stac_service
from backend.tests.conftest import get_auth_headers

client = TestClient(app)

COIMBATORE_BBOX = [76.92, 10.98, 76.98, 11.04]


def _write_band(path: Path, arr: np.ndarray, dtype: str, res=10.0):
    transform = from_origin(709000.0, 1222000.0, res, res)
    with rasterio.open(
        str(path),
        "w",
        driver="GTiff",
        height=arr.shape[0],
        width=arr.shape[1],
        count=1,
        dtype=dtype,
        crs="EPSG:32643",
        transform=transform,
    ) as dst:
        dst.write(arr.astype(dtype), 1)


def test_lee_speckle_filter_reduces_variance_on_noisy_flat_patch():
    rng = np.random.default_rng(7)
    # Gamma speckle noise on flat mean=0.25 patch
    noisy = 0.25 * rng.gamma(shape=4.4, scale=1.0 / 4.4, size=(128, 128)).astype(np.float32)
    filtered = lee_speckle_filter(noisy, window_size=5, enl=4.4)
    assert float(np.var(filtered)) < float(np.var(noisy)) * 0.4


def test_iou_and_kappa_known_masks():
    a = np.array([[1, 1, 0, 0], [1, 0, 0, 0]], dtype=bool)
    b = np.array([[1, 1, 0, 0], [0, 0, 1, 0]], dtype=bool)
    valid = np.ones_like(a, dtype=bool)
    iou, kappa = compute_iou_and_kappa(a, b, valid)
    # intersection=2, union=4 -> IoU=0.5; p_o=6/8=0.75, p_e=(3/8)*(3/8)+(5/8)*(5/8)=34/64=0.53125 -> kappa=0.4667
    assert iou == pytest.approx(0.5, abs=1e-4)
    assert kappa == pytest.approx(0.4667, abs=1e-3)


def test_cross_sensor_analyzer_agreement_and_under_cloud(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "OUTPUTS_DIR", tmp_path / "outputs")
    settings.OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)

    h, w = 128, 128
    # S2 synthetic stack (6 bands: blue, green, red, nir, swir16, scl)
    blue = np.full((h, w), 800, dtype=np.uint16)
    green = np.full((h, w), 1000, dtype=np.uint16)
    red = np.full((h, w), 900, dtype=np.uint16)
    nir = np.full((h, w), 2800, dtype=np.uint16)  # vegetation background
    swir16 = np.full((h, w), 1200, dtype=np.uint16)
    scl = np.full((h, w), 4, dtype=np.uint16)

    # Water region (rows 10..40, cols 10..40): green > swir16
    green[10:40, 10:40] = 2000
    swir16[10:40, 10:40] = 300
    nir[10:40, 10:40] = 350

    # Built-up region (rows 60..90, cols 60..90): swir16 > nir, low NDVI
    swir16[60:90, 60:90] = 3500
    nir[60:90, 60:90] = 1500
    red[60:90, 60:90] = 1400

    # Cloud-covered water region (rows 10..40, cols 80..110): SCL=9 (cloud), optical masked, SAR detects water!
    scl[10:40, 80:110] = 9

    s2_path = tmp_path / "s2.tif"
    transform = from_origin(709000.0, 1222000.0, 10.0, 10.0)
    with rasterio.open(
        str(s2_path), "w", driver="GTiff", height=h, width=w, count=6, dtype="uint16", crs="EPSG:32643", transform=transform
    ) as dst:
        for i, arr in enumerate((blue, green, red, nir, swir16, scl), start=1):
            dst.write(arr, i)

    # S1 VV linear power: water low (0.005), background mid (0.08), built-up high (1.8)
    vv = np.full((h, w), 0.08, dtype=np.float32)
    vv[10:40, 10:40] = 0.005
    vv[10:40, 80:110] = 0.005  # under optical cloud!
    vv[60:90, 60:90] = 1.8
    s1_path = tmp_path / "s1.tif"
    with rasterio.open(
        str(s1_path), "w", driver="GTiff", height=h, width=w, count=1, dtype="float32", crs="EPSG:32643", transform=transform
    ) as dst:
        dst.write(vv, 1)

    analyzer = CrossSensorAnalyzer()
    res = analyzer.execute(
        inputs={
            "raster_path": str(s2_path),
            "band_names": ["blue", "green", "red", "nir", "swir16", "scl"],
            "secondary_raster_path": str(s1_path),
            "secondary_band_names": ["vv"],
        },
        parameters={"gap_days": 1.0, "max_gap_days": 3, "s2_item_id": "S2_MOCK", "s1_item_id": "S1_MOCK"},
    )

    stats = res["statistics"]
    assert stats["water_iou"] > 0.85
    assert stats["water_kappa"] > 0.85
    assert stats["built_up_iou"] > 0.85
    assert stats["confirmed_both_ha"] > 10.0
    # 30x30 pixels * 100 m2 = 90000 m2 = 9.0 ha of SAR water under cloud
    assert stats["sar_under_cloud_ha"] >= 7.0
    assert res["provenance"]["s2_item_id"] == "S2_MOCK"
    assert res["provenance"]["s1_item_id"] == "S1_MOCK"
    assert "confidence_inputs" in res["provenance"]

    # Confidence varies with inputs (not constant)
    c_worse, _ = compute_cross_sensor_confidence(0.2, 0.2, 3.0, 3.0, 60.0)
    assert res["confidence"] > c_worse


def test_cross_sensor_endpoint_missing_side_returns_404(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOADS_DIR", tmp_path / "uploads")
    monkeypatch.setattr(settings, "STAC_RASTERS_DIR", tmp_path / "rasters")
    settings.UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    settings.STAC_RASTERS_DIR.mkdir(parents=True, exist_ok=True)
    stac_service._SEARCH_CACHE.clear()

    # Case 1: S2 missing
    mock_empty = MagicMock()
    mock_empty.items.return_value = []
    mock_client = MagicMock()
    mock_client.search.return_value = mock_empty
    monkeypatch.setattr(stac_service.pystac_client.Client, "open", MagicMock(return_value=mock_client))

    today = datetime.datetime.now(datetime.timezone.utc).date()
    target = (today - datetime.timedelta(days=5)).isoformat()
    resp_s2_missing = client.post(
        "/api/intelligence/cross-sensor",
        json={"bbox": COIMBATORE_BBOX, "target_date": target, "max_gap_days": 3, "cloud_max": 20},
    )
    assert resp_s2_missing.status_code == 404
    assert "Sentinel-2" in resp_s2_missing.json()["detail"]

    # Case 2: S2 present, S1 missing
    s2_item = SimpleNamespace(
        id="S2_PRESENT",
        datetime=datetime.datetime.combine(today - datetime.timedelta(days=5), datetime.time(5, 0), tzinfo=datetime.timezone.utc),
        properties={"eo:cloud_cover": 5.0},
        bbox=[76.8, 10.8, 77.2, 11.2],
        assets={"red": SimpleNamespace(href="x"), "nir": SimpleNamespace(href="y")},
    )

    def fake_search_s2_only(**kwargs):
        res_mock = MagicMock()
        if kwargs.get("collections") == ["sentinel-2-l2a"]:
            res_mock.items.return_value = [s2_item]
        else:
            res_mock.items.return_value = []
        return res_mock

    mock_client.search.side_effect = fake_search_s2_only
    stac_service._SEARCH_CACHE.clear()
    resp_s1_missing = client.post(
        "/api/intelligence/cross-sensor",
        json={"bbox": COIMBATORE_BBOX, "target_date": target, "max_gap_days": 3, "cloud_max": 20},
    )
    assert resp_s1_missing.status_code == 404
    assert "Sentinel-1" in resp_s1_missing.json()["detail"]


def test_cross_sensor_endpoint_end_to_end_and_pdf(tmp_path, monkeypatch):
    uploads = tmp_path / "uploads"
    rasters = tmp_path / "rasters"
    outputs = tmp_path / "outputs"
    reports = tmp_path / "reports"
    for p in (uploads, rasters, outputs, reports):
        p.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(settings, "UPLOADS_DIR", uploads)
    monkeypatch.setattr(settings, "STAC_RASTERS_DIR", rasters)
    monkeypatch.setattr(settings, "OUTPUTS_DIR", outputs)
    monkeypatch.setattr(settings, "REPORTS_DIR", reports)
    stac_service._SEARCH_CACHE.clear()

    h, w = 640, 640
    blue = np.full((h, w), 700, dtype=np.uint16)
    green = np.full((h, w), 1000, dtype=np.uint16)
    red = np.full((h, w), 900, dtype=np.uint16)
    nir = np.full((h, w), 2900, dtype=np.uint16)
    swir16 = np.full((h, w), 1100, dtype=np.uint16)
    swir22 = np.full((h, w), 900, dtype=np.uint16)
    scl = np.full((h, w), 4, dtype=np.uint16)
    green[120:200, 120:200] = 2000
    swir16[120:200, 120:200] = 300
    nir[120:200, 120:200] = 350

    s2_assets = {}
    for name, arr in (("blue", blue), ("green", green), ("red", red), ("nir", nir), ("swir16", swir16), ("swir22", swir22), ("scl", scl)):
        p = tmp_path / f"cs_s2_{name}.tif"
        _write_band(p, arr, "uint16", res=10.0)
        s2_assets[name] = SimpleNamespace(href=str(p))

    vv = np.full((320, 320), 0.08, dtype=np.float32)
    vv[60:100, 60:100] = 0.004
    vh = np.full((320, 320), 0.02, dtype=np.float32)
    p_vv = tmp_path / "cs_s1_vv.tif"
    p_vh = tmp_path / "cs_s1_vh.tif"
    _write_band(p_vv, vv, "float32", res=20.0)
    _write_band(p_vh, vh, "float32", res=20.0)

    today = datetime.datetime.now(datetime.timezone.utc).date()
    d_s2 = datetime.datetime.combine(today - datetime.timedelta(days=5), datetime.time(5, 0), tzinfo=datetime.timezone.utc)
    d_s1 = datetime.datetime.combine(today - datetime.timedelta(days=4), datetime.time(1, 0), tzinfo=datetime.timezone.utc)

    s2_item = SimpleNamespace(id="S2_COIMB_1", datetime=d_s2, properties={"eo:cloud_cover": 4.2}, bbox=[76.8, 10.8, 77.2, 11.2], assets=s2_assets)
    s1_item = SimpleNamespace(id="S1_COIMB_1", datetime=d_s1, properties={}, bbox=[76.8, 10.8, 77.2, 11.2], assets={"vv": SimpleNamespace(href=str(p_vv)), "vh": SimpleNamespace(href=str(p_vh))})

    def fake_search(**kwargs):
        res_mock = MagicMock()
        if kwargs.get("collections") == ["sentinel-2-l2a"]:
            res_mock.items.return_value = [s2_item]
        else:
            res_mock.items.return_value = [s1_item]
        return res_mock

    mock_client = MagicMock()
    mock_client.search.side_effect = fake_search
    monkeypatch.setattr(stac_service.pystac_client.Client, "open", MagicMock(return_value=mock_client))
    monkeypatch.setattr(stac_service.planetary_computer, "sign", lambda item: item)

    resp = client.post(
        "/api/intelligence/cross-sensor",
        json={"bbox": COIMBATORE_BBOX, "target_date": (today - datetime.timedelta(days=5)).isoformat(), "max_gap_days": 3, "cloud_max": 30},
        headers=get_auth_headers(client),
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["task_type"] == "CROSS_SENSOR"
    assert body["provenance"]["s2_item_id"] == "S2_COIMB_1"
    assert body["provenance"]["s1_item_id"] == "S1_COIMB_1"
    assert body["statistics"]["gap_days"] == pytest.approx(0.83, abs=0.05)

    pdf_resp = client.get(f"/api/analyses/{body['id']}/report", headers=get_auth_headers(client))
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
