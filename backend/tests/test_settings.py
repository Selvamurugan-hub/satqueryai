import sqlite3
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from backend.app.api import settings_api
from backend.app.core.config import settings
from backend.app.core.database import SessionLocal, ensure_schema_migrations
from backend.app.main import app
from backend.app.models.analysis import ApiKey

client = TestClient(app)


def test_settings_get_put_and_validation():
    resp_get = client.get("/api/settings")
    assert resp_get.status_code == 200
    assert resp_get.json()["language"] == "en"

    # Valid update
    resp_put = client.put(
        "/api/settings",
        json={
            "display_name": "ISRO Reviewer",
            "language": "te",
            "theme": "auto",
            "default_cloud_max": 20.0,
            "default_aoi_km": 10.0,
            "enabled_sources": ["sentinel-2-l2a", "sentinel-1-rtc"],
        },
    )
    assert resp_put.status_code == 200
    body = resp_put.json()
    assert body["language"] == "te"
    assert body["theme"] == "auto"
    assert body["default_aoi_km"] == 10.0

    # Unknown key rejected (extra='forbid')
    resp_bad_key = client.put("/api/settings", json={"unknown_flag": True})
    assert resp_bad_key.status_code == 422

    # Out-of-bounds AOI size rejected
    resp_bad_aoi = client.put("/api/settings", json={"default_aoi_km": 25.0})
    assert resp_bad_aoi.status_code == 422


def test_api_keys_hash_revoke_and_enforcement(monkeypatch):
    # Ensure enforcement is off initially to create key
    monkeypatch.setattr(settings, "ENFORCE_API_KEY", False)
    create_resp = client.post("/api/keys", json={"label": "Test Client"})
    assert create_resp.status_code == 200
    created = create_resp.json()
    raw_key = created["api_key"]
    key_id = created["id"]
    assert raw_key.startswith("sq_live_")

    # Stored in DB as sha256 hash, never plaintext
    db = SessionLocal()
    try:
        row = db.query(ApiKey).filter(ApiKey.id == key_id).first()
        assert row is not None
        assert row.key_hash != raw_key
        assert len(row.key_hash) == 64
    finally:
        db.close()

    # List endpoint shows prefix only (no api_key)
    list_resp = client.get("/api/keys")
    assert list_resp.status_code == 200
    items = list_resp.json()
    match = next(i for i in items if i["id"] == key_id)
    assert "api_key" not in match
    assert match["prefix"] == created["prefix"]
    assert match["revoked"] is False

    # Turn enforcement ON
    monkeypatch.setattr(settings, "ENFORCE_API_KEY", True)
    assert client.post("/api/keys", json={"label": "Blocked"}).status_code == 401
    assert client.post("/api/keys", json={"label": "Bad"}, headers={"X-API-Key": "wrong"}).status_code == 403

    # Valid key succeeds
    ok_resp = client.post("/api/keys", json={"label": "Allowed"}, headers={"X-API-Key": raw_key})
    assert ok_resp.status_code == 200

    # Revoke the first key using itself, then verify it fails afterward
    rev_resp = client.delete(f"/api/keys/{key_id}", headers={"X-API-Key": raw_key})
    assert rev_resp.status_code == 200
    assert client.post("/api/keys", json={"label": "AfterRevoke"}, headers={"X-API-Key": raw_key}).status_code == 403


def test_integrations_status_mocked_http(monkeypatch):
    settings_api._INTEGRATION_CACHE["ts"] = 0.0
    settings_api._INTEGRATION_CACHE["items"] = []

    async def fake_get(self, url, *args, **kwargs):
        if "gibs" in url:
            return SimpleNamespace(status_code=200)
        if "dataspace" in url:
            return SimpleNamespace(status_code=503)
        if "landsat" in url:
            return SimpleNamespace(status_code=429)
        return SimpleNamespace(status_code=200)

    monkeypatch.setattr(settings_api.httpx.AsyncClient, "get", fake_get)

    resp = client.get("/api/integrations/status?refresh=true")
    assert resp.status_code == 200
    items = {item["name"]: item for item in resp.json()}
    assert items["NASA GIBS"]["status"] == "ok"
    assert items["Copernicus Data Space"]["status"] == "down"
    assert items["USGS Landsat C2 L2"]["status"] == "degraded"
    assert items["Earth Search Sentinel-2"]["status"] == "ok"


def test_analysis_records_provenance_migration(tmp_path):
    db_file = tmp_path / "legacy_ar.db"
    conn = sqlite3.connect(str(db_file))
    conn.execute(
        """
        CREATE TABLE analysis_records (
            id VARCHAR(36) PRIMARY KEY,
            task_type VARCHAR(50) NOT NULL,
            user_query TEXT,
            primary_image_id VARCHAR(36) NOT NULL,
            summary_text TEXT NOT NULL
        )
        """
    )
    conn.commit()
    conn.close()

    eng = create_engine(f"sqlite:///{db_file}")
    ensure_schema_migrations(eng)

    conn = sqlite3.connect(str(db_file))
    cols = {row[1] for row in conn.execute("PRAGMA table_info(analysis_records)").fetchall()}
    conn.close()
    assert "provenance" in cols
