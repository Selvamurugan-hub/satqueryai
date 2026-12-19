import logging
from pathlib import Path
from unittest.mock import MagicMock, patch

import numpy as np
import pytest
import rasterio
from rasterio.transform import from_origin

from fastapi.testclient import TestClient
from backend.app.core.config import settings
from backend.app.main import app
from backend.app.services import cdse_client, stac_service
from backend.tests.conftest import get_auth_headers

client = TestClient(app)


def _make_synthetic_4band_tif(path: Path) -> bytes:
    arr = np.full((4, 20, 20), 1200, dtype=np.uint16)
    arr[3] = 4  # SCL vegetation
    with rasterio.open(
        str(path),
        "w",
        driver="GTiff",
        height=20,
        width=20,
        count=4,
        dtype="uint16",
        crs="EPSG:4326",
        transform=from_origin(76.9, 11.02, 0.0001, 0.0001),
    ) as dst:
        dst.write(arr)
    return path.read_bytes()


def test_token_caching_and_refresh(monkeypatch):
    monkeypatch.setattr(settings, "CDSE_CLIENT_ID", "fake-id-123")
    monkeypatch.setattr(settings, "CDSE_CLIENT_SECRET", "super-secret-value-xyz")
    cdse_client.clear_token_cache()

    resp_1 = MagicMock(status_code=200)
    resp_1.json.return_value = {"access_token": "tok-first", "expires_in": 600}
    resp_2 = MagicMock(status_code=200)
    resp_2.json.return_value = {"access_token": "tok-second", "expires_in": 600}

    mock_client = MagicMock()
    mock_client.__enter__.return_value.post.side_effect = [resp_1, resp_2]

    with patch("backend.app.services.cdse_client.httpx.Client", return_value=mock_client):
        t1 = cdse_client.get_token()
        t2 = cdse_client.get_token()  # cached
        assert t1 == "tok-first"
        assert t2 == "tok-first"
        assert mock_client.__enter__.return_value.post.call_count == 1

        t3 = cdse_client.get_token(force_refresh=True)
        assert t3 == "tok-second"
        assert mock_client.__enter__.return_value.post.call_count == 2


def test_token_401_and_429_and_no_secret_leak(monkeypatch, caplog):
    fake_secret = "never-leak-this-secret-999"
    monkeypatch.setattr(settings, "CDSE_CLIENT_ID", "fake-id-456")
    monkeypatch.setattr(settings, "CDSE_CLIENT_SECRET", fake_secret)
    cdse_client.clear_token_cache()

    with caplog.at_level(logging.DEBUG):
        # 401 -> CDSEAuthError
        resp_401 = MagicMock(status_code=401, text=f"unauthorized {fake_secret}")
        mock_401 = MagicMock()
        mock_401.__enter__.return_value.post.return_value = resp_401
        with patch("backend.app.services.cdse_client.httpx.Client", return_value=mock_401):
            with pytest.raises(cdse_client.CDSEAuthError) as exc_401:
                cdse_client.get_token()
            assert fake_secret not in str(exc_401.value)

        # 429 -> CDSEUpstreamError
        resp_429 = MagicMock(status_code=429, text=f"rate limited {fake_secret}")
        mock_429 = MagicMock()
        mock_429.__enter__.return_value.post.return_value = resp_429
        with patch("backend.app.services.cdse_client.httpx.Client", return_value=mock_429):
            with pytest.raises(cdse_client.CDSEUpstreamError) as exc_429:
                cdse_client.get_token()
            assert fake_secret not in str(exc_429.value)

    for rec in caplog.records:
        assert fake_secret not in rec.getMessage()


def test_process_api_retries_on_429_and_caches(monkeypatch, tmp_path: Path):
    monkeypatch.setattr(settings, "CDSE_CLIENT_ID", "fake-id-789")
    monkeypatch.setattr(settings, "CDSE_CLIENT_SECRET", "fake-secret-789")
    monkeypatch.setattr(settings, "STAC_RASTERS_DIR", tmp_path)
    cdse_client.clear_token_cache()

    tif_bytes = _make_synthetic_4band_tif(tmp_path / "src.tif")
    resp_429 = MagicMock(status_code=429, headers={"Retry-After": "0"})
    resp_ok = MagicMock(status_code=200, content=tif_bytes, headers={})

    mock_client = MagicMock()
    mock_client.__enter__.return_value.post.side_effect = [resp_429, resp_ok]

    with patch("backend.app.services.cdse_client.get_token", return_value="tok-ok"), \
         patch("backend.app.services.cdse_client.httpx.Client", return_value=mock_client), \
         patch("backend.app.services.cdse_client.time.sleep", return_value=None):
        out_path = tmp_path / "out.tif"
        meta1 = cdse_client.fetch_sentinel2_window(
            bbox=[76.90, 11.00, 76.92, 11.02],
            start_date="2025-01-01",
            end_date="2025-01-10",
            output_path=out_path,
        )
        assert meta1["source"] == "cdse"
        assert meta1["count"] == 4
        assert meta1["cached"] is False
        assert out_path.exists()

        # Second call hits disk cache (no extra HTTP POST)
        meta2 = cdse_client.fetch_sentinel2_window(
            bbox=[76.90, 11.00, 76.92, 11.02],
            start_date="2025-01-01",
            end_date="2025-01-10",
            output_path=tmp_path / "out2.tif",
        )
        assert meta2["cached"] is True
        assert mock_client.__enter__.return_value.post.call_count == 2


def test_missing_credentials_falls_back_to_earth_search(monkeypatch, tmp_path: Path):
    monkeypatch.setattr(settings, "CDSE_CLIENT_ID", "")
    monkeypatch.setattr(settings, "CDSE_CLIENT_SECRET", "")
    assert stac_service.get_preferred_s2_source() == "earth-search"

    fake_scene = {"item_id": "S2_FAKE_ITEM", "cloud_cover": 5.0, "datetime": "2025-01-05T05:00:00Z"}
    with patch("backend.app.services.stac_service.search_scenes", return_value=([fake_scene], False)) as mock_search, \
         patch("backend.app.services.stac_service.fetch_item_by_id", return_value=MagicMock()), \
         patch("backend.app.services.stac_service.fetch_aoi_window", return_value={"raster_path": str(tmp_path / "fb.tif"), "band_names": ["green", "red", "nir", "scl"]}):
        meta = stac_service.fetch_s2_window_with_fallback(
            bbox=[76.90, 11.00, 76.92, 11.02],
            start_date="2025-01-01",
            end_date="2025-01-10",
            output_geotiff_path=tmp_path / "fb.tif",
        )
        assert mock_search.called
        assert meta["source"] == "earth-search"


def test_cdse_status_endpoint_rbac_and_no_secret_in_body(monkeypatch, caplog):
    fake_secret = "cdse-secret-must-never-appear"
    monkeypatch.setattr(settings, "CDSE_CLIENT_ID", "fake-admin-check-id")
    monkeypatch.setattr(settings, "CDSE_CLIENT_SECRET", fake_secret)
    cdse_client.clear_token_cache()

    # Unauthenticated -> 401
    r_unauth = client.get("/api/integrations/cdse/status")
    assert r_unauth.status_code == 401

    # Analyst -> 403
    analyst_headers = get_auth_headers(client, "analyst1")
    r_analyst = client.get("/api/integrations/cdse/status", headers=analyst_headers)
    assert r_analyst.status_code == 403

    # Admin -> 200 with {configured, ok, message} only and no secret leak
    admin_headers = get_auth_headers(client, "admin1")
    mock_tok = MagicMock(status_code=200)
    mock_tok.json.return_value = {"access_token": "tok-admin-ok", "expires_in": 600}
    mock_client = MagicMock()
    mock_client.__enter__.return_value.post.return_value = mock_tok

    with caplog.at_level(logging.DEBUG), \
         patch("backend.app.services.cdse_client.httpx.Client", return_value=mock_client):
        r_admin = client.get("/api/integrations/cdse/status", headers=admin_headers)
    assert r_admin.status_code == 200
    body = r_admin.json()
    assert set(body.keys()) == {"configured", "ok", "message"}
    assert body == {"configured": True, "ok": True, "message": "Connected"}
    assert fake_secret not in r_admin.text
    for rec in caplog.records:
        assert fake_secret not in rec.getMessage()
