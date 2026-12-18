import datetime
import sqlite3
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import cv2
import numpy as np
import pytest
import rasterio
from fastapi.testclient import TestClient
from rasterio.transform import from_origin
from sqlalchemy import create_engine

from backend.app.core.config import settings
from backend.app.core.database import ensure_schema_migrations
from backend.app.main import app
from backend.app.services import stac_service

client = TestClient(app)

COIMBATORE_BBOX = [76.92, 10.98, 76.98, 11.04]  # ~6.5 km x 6.6 km inside India


def _make_synthetic_cog(path: Path, width: int, height: int, dtype: str, values: np.ndarray, crs="EPSG:32643", res=10.0):
    # UTM Zone 43N around Coimbatore (~710000 E, 1218000 N)
    transform = from_origin(709000.0, 1222000.0, res, res)
    with rasterio.open(
        str(path),
        "w",
        driver="GTiff",
        height=height,
        width=width,
        count=1,
        dtype=dtype,
        crs=crs,
        transform=transform,
    ) as dst:
        dst.write(values.astype(dtype), 1)


@pytest.fixture
def synthetic_s2_item(tmp_path):
    # 10m bands (640x640) covering ~6.4 km x 6.4 km, plus 20m swir16 (320x320)
    h10, w10 = 640, 640
    h20, w20 = 320, 320

    red = np.full((h10, w10), 900, dtype=np.uint16)
    green = np.full((h10, w10), 1100, dtype=np.uint16)
    blue = np.full((h10, w10), 700, dtype=np.uint16)
    nir = np.full((h10, w10), 3200, dtype=np.uint16)  # High NDVI (~0.56)
    # Put a water patch inside the AOI window (green > nir -> NDWI > 0.1)
    nir[120:220, 120:220] = 400
    green[120:220, 120:220] = 1600

    swir16 = np.full((h20, w20), 1400, dtype=np.uint16)
    swir22 = np.full((h20, w20), 900, dtype=np.uint16)
    scl = np.full((h10, w10), 4, dtype=np.uint16)  # 4 = vegetation
    scl[300:360, 300:360] = 9  # cloud high prob inside AOI window

    band_arrays = {
        "blue": (blue, 10.0),
        "green": (green, 10.0),
        "red": (red, 10.0),
        "nir": (nir, 10.0),
        "swir16": (swir16, 20.0),
        "swir22": (swir22, 20.0),
        "scl": (scl, 10.0),
    }

    assets = {}
    for name, (arr, res) in band_arrays.items():
        p = tmp_path / f"s2_{name}.tif"
        _make_synthetic_cog(p, arr.shape[1], arr.shape[0], "uint16", arr, res=res)
        assets[name] = SimpleNamespace(href=str(p))

    assets["rendered_preview"] = SimpleNamespace(href="https://example.com/thumb.png")

    return SimpleNamespace(
        id="S2B_43PFP_20261201_0_L2A",
        datetime=datetime.datetime(2026, 12, 1, 5, 10, 0, tzinfo=datetime.timezone.utc),
        properties={"eo:cloud_cover": 8.5},
        bbox=[76.8, 10.8, 77.2, 11.2],
        assets=assets,
    )


@pytest.fixture
def isolated_storage(tmp_path, monkeypatch):
    uploads = tmp_path / "uploads"
    rasters = tmp_path / "rasters"
    outputs = tmp_path / "outputs"
    uploads.mkdir()
    rasters.mkdir()
    outputs.mkdir()
    monkeypatch.setattr(settings, "UPLOADS_DIR", uploads)
    monkeypatch.setattr(settings, "STAC_RASTERS_DIR", rasters)
    monkeypatch.setattr(settings, "OUTPUTS_DIR", outputs)
    stac_service._SEARCH_CACHE.clear()
    return tmp_path


def test_stac_search_parsing_and_cache(isolated_storage, synthetic_s2_item, monkeypatch):
    mock_search = MagicMock()
    mock_search.items.return_value = [synthetic_s2_item]
    mock_client = MagicMock()
    mock_client.search.return_value = mock_search
    mock_open = MagicMock(return_value=mock_client)
    monkeypatch.setattr(stac_service.pystac_client.Client, "open", mock_open)

    today = datetime.datetime.now(datetime.timezone.utc).date()
    start = (today - datetime.timedelta(days=30)).isoformat()
    end = today.isoformat()

    payload = {
        "bbox": COIMBATORE_BBOX,
        "start": start,
        "end": end,
        "collection": "sentinel-2-l2a",
        "cloud_max": 30,
        "limit": 10,
    }
    resp1 = client.post("/api/stac/search", json=payload)
    assert resp1.status_code == 200
    data1 = resp1.json()
    assert data1["cached"] is False
    assert len(data1["scenes"]) == 1
    assert data1["scenes"][0]["item_id"] == "S2B_43PFP_20261201_0_L2A"
    assert data1["scenes"][0]["cloud_cover"] == 8.5
    assert "nir" in data1["scenes"][0]["available_bands"]

    # Second identical search hits TTL cache without calling STAC again
    resp2 = client.post("/api/stac/search", json=payload)
    assert resp2.status_code == 200
    assert resp2.json()["cached"] is True
    assert mock_open.call_count == 1


def test_stac_validation_guardrails(isolated_storage):
    today = datetime.datetime.now(datetime.timezone.utc).date()
    start = (today - datetime.timedelta(days=10)).isoformat()
    end = today.isoformat()

    # 1. AOI too large (> 15 km x 15 km)
    resp_big = client.post(
        "/api/stac/search",
        json={"bbox": [76.8, 10.8, 77.2, 11.2], "start": start, "end": end, "collection": "sentinel-2-l2a"},
    )
    assert resp_big.status_code == 422
    assert "15 km" in resp_big.json()["detail"]

    # 2. Outside India [68, 6, 98, 37]
    resp_outside = client.post(
        "/api/stac/search",
        json={"bbox": [10.0, 48.0, 10.05, 48.05], "start": start, "end": end, "collection": "sentinel-2-l2a"},
    )
    assert resp_outside.status_code == 422
    assert "India" in resp_outside.json()["detail"]

    # 3. Invalid date order
    resp_dates = client.post(
        "/api/stac/search",
        json={"bbox": COIMBATORE_BBOX, "start": end, "end": start, "collection": "sentinel-2-l2a"},
    )
    assert resp_dates.status_code == 422


def test_stac_search_no_scenes_returns_404(isolated_storage, monkeypatch):
    mock_search = MagicMock()
    mock_search.items.return_value = []
    mock_client = MagicMock()
    mock_client.search.return_value = mock_search
    monkeypatch.setattr(stac_service.pystac_client.Client, "open", MagicMock(return_value=mock_client))

    today = datetime.datetime.now(datetime.timezone.utc).date()
    resp = client.post(
        "/api/stac/search",
        json={
            "bbox": COIMBATORE_BBOX,
            "start": (today - datetime.timedelta(days=5)).isoformat(),
            "end": today.isoformat(),
            "collection": "sentinel-2-l2a",
            "cloud_max": 5,
        },
    )
    assert resp.status_code == 404
    assert "Sentinel-1" in resp.json()["detail"]


def test_stac_import_and_idempotency(isolated_storage, synthetic_s2_item, monkeypatch):
    mock_search = MagicMock()
    mock_search.items.return_value = [synthetic_s2_item]
    mock_client = MagicMock()
    mock_client.search.return_value = mock_search
    mock_open = MagicMock(return_value=mock_client)
    monkeypatch.setattr(stac_service.pystac_client.Client, "open", mock_open)

    import_payload = {
        "item_id": "S2B_43PFP_20261201_0_L2A",
        "collection": "sentinel-2-l2a",
        "bbox": COIMBATORE_BBOX,
        "bands": ["blue", "green", "red", "nir", "swir16", "scl"],
    }

    resp1 = client.post("/api/stac/import", json=import_payload)
    assert resp1.status_code == 200
    body1 = resp1.json()
    assert body1["status"] == "completed"
    img = body1["image"]
    assert img["source"] == "stac"
    assert img["stac_item_id"] == "S2B_43PFP_20261201_0_L2A"
    assert img["crs"] == "EPSG:32643"
    assert len(img["bounds"]) == 4
    assert img["gsd_m"] == 10.0
    assert img["band_names"] == ["blue", "green", "red", "nir", "swir16", "scl"]

    raster_path = Path(img["raster_path"])
    assert raster_path.exists()
    with rasterio.open(str(raster_path)) as src:
        assert src.count == 6
        assert src.dtypes[0] == "uint16"
        assert src.width <= 2048 and src.height <= 2048

    # Preview PNG is readable by OpenCV
    preview_files = list(settings.UPLOADS_DIR.glob(f"{img['id']}.png"))
    assert len(preview_files) == 1
    cv_img = cv2.imread(str(preview_files[0]))
    assert cv_img is not None

    # Asset lookup endpoint works for Studio ?id=<asset_id>
    from backend.tests.conftest import get_auth_headers
    asset_resp = client.get(f"/api/assets/{img['id']}", headers=get_auth_headers(client))
    assert asset_resp.status_code == 200
    assert asset_resp.json()["id"] == img["id"]

    # Idempotent re-import reuses existing asset without calling STAC again
    calls_before = mock_open.call_count
    resp2 = client.post("/api/stac/import", json=import_payload)
    assert resp2.status_code == 200
    assert resp2.json()["image"]["id"] == img["id"]
    assert mock_open.call_count == calls_before


def test_old_sqlite_migration(tmp_path):
    db_file = tmp_path / "legacy.db"
    conn = sqlite3.connect(str(db_file))
    conn.execute(
        """
        CREATE TABLE image_assets (
            id VARCHAR(36) PRIMARY KEY,
            original_filename VARCHAR(255) NOT NULL,
            file_path VARCHAR(512) NOT NULL,
            file_type VARCHAR(50) NOT NULL,
            file_size_bytes INTEGER NOT NULL,
            width INTEGER,
            height INTEGER,
            channels INTEGER,
            modality VARCHAR(50),
            created_at DATETIME
        )
        """
    )
    conn.commit()
    conn.close()

    eng = create_engine(f"sqlite:///{db_file}")
    ensure_schema_migrations(eng)

    conn = sqlite3.connect(str(db_file))
    cols = {row[1] for row in conn.execute("PRAGMA table_info(image_assets)").fetchall()}
    conn.close()
    for expected in ("source", "raster_path", "crs", "bounds", "band_names", "gsd_m", "acquired_at", "cloud_cover", "stac_item_id", "stac_collection"):
        assert expected in cols


def test_stac_s2_analysis_computes_real_ndvi_and_hectares(isolated_storage, synthetic_s2_item, monkeypatch):
    mock_search = MagicMock()
    mock_search.items.return_value = [synthetic_s2_item]
    mock_client = MagicMock()
    mock_client.search.return_value = mock_search
    monkeypatch.setattr(stac_service.pystac_client.Client, "open", MagicMock(return_value=mock_client))

    import_resp = client.post(
        "/api/stac/import",
        json={
            "item_id": "S2B_43PFP_20261201_0_L2A",
            "collection": "sentinel-2-l2a",
            "bbox": COIMBATORE_BBOX,
        },
    )
    assert import_resp.status_code == 200
    asset_id = import_resp.json()["image"]["id"]

    from backend.tests.conftest import get_auth_headers
    analyze_resp = client.post(
        "/api/analyze",
        json={"query": "Show vegetation health", "primary_image_id": asset_id},
        headers=get_auth_headers(client),
    )
    assert analyze_resp.status_code == 200
    res = analyze_resp.json()
    stats = res["statistics"]
    assert res["task_type"] == "SINGLE_IMAGE_ANALYSIS"
    assert stats["mean_ndvi"] > 0.4
    assert stats["vegetation_area_hectares"] > 100
    assert stats["vegetation_area_km2"] > 1.0
    assert stats["total_area_hectares"] > stats["vegetation_area_hectares"]
    assert stats["water_area_hectares"] > 0
    assert stats["cloud_masked_pct"] > 0
    assert 10.9 <= stats["centroid_lat"] <= 11.1
    assert 76.8 <= stats["centroid_lon"] <= 77.1
    assert "built_up_area_hectares" in stats
    assert "NDVI_NDWI_NDBI_Calculator" in res["execution_summary"]["tools_invoked"]
    assert "SCL_CloudMasker" in res["execution_summary"]["tools_invoked"]
    assert "SobelEdgeAnalyzer" not in res["execution_summary"]["tools_invoked"]


def test_stac_sentinel1_sar_import_preserves_float32(isolated_storage, tmp_path, monkeypatch):
    vv = np.full((320, 320), 0.15, dtype=np.float32)
    vv[100:140, 100:140] = 2.5
    vh = np.full((320, 320), 0.04, dtype=np.float32)
    p_vv = tmp_path / "s1_vv.tif"
    p_vh = tmp_path / "s1_vh.tif"
    _make_synthetic_cog(p_vv, 320, 320, "float32", vv, res=20.0)
    _make_synthetic_cog(p_vh, 320, 320, "float32", vh, res=20.0)

    s1_item = SimpleNamespace(
        id="S1A_IW_GRDH_20261205_RTC",
        datetime=datetime.datetime(2026, 12, 5, 1, 0, 0, tzinfo=datetime.timezone.utc),
        properties={},
        bbox=[76.8, 10.8, 77.2, 11.2],
        assets={"vv": SimpleNamespace(href=str(p_vv)), "vh": SimpleNamespace(href=str(p_vh))},
    )
    mock_search = MagicMock()
    mock_search.items.return_value = [s1_item]
    mock_client = MagicMock()
    mock_client.search.return_value = mock_search
    monkeypatch.setattr(stac_service.pystac_client.Client, "open", MagicMock(return_value=mock_client))
    monkeypatch.setattr(stac_service.planetary_computer, "sign", lambda item: item)

    resp = client.post(
        "/api/stac/import",
        json={"item_id": "S1A_IW_GRDH_20261205_RTC", "collection": "sentinel-1-rtc", "bbox": COIMBATORE_BBOX},
    )
    assert resp.status_code == 200
    img = resp.json()["image"]
    assert img["modality"] == "SAR"
    assert img["stac_collection"] == "sentinel-1-rtc"
    with rasterio.open(img["raster_path"]) as src:
        assert src.dtypes[0] == "float32"
        assert src.count == 2

