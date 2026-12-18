import io
import json
import uuid
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.core.config import settings
from backend.app.core.database import SessionLocal
from backend.app.core.limiter import limiter
from backend.app.main import app
from backend.app.models.analysis import ImageAsset
from backend.tests.conftest import get_auth_headers

client = TestClient(app)


def test_login_success_and_failure():
    limiter._storage.reset()
    ok = client.post(
        "/api/auth/login",
        json={"username": "analyst1", "password": settings.DEMO_ANALYST_PASSWORD},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert "access_token" in body
    assert body["role"] == "analyst"
    assert body["username"] == "analyst1"
    assert "password" not in json.dumps(body).lower()

    bad = client.post(
        "/api/auth/login",
        json={"username": "analyst1", "password": "wrong-password"},
    )
    assert bad.status_code == 401


def test_401_without_token_and_403_wrong_role():
    assert client.get("/api/analyses").status_code == 401
    assert client.get("/api/audit-logs").status_code == 401
    assert client.post("/api/samples/load/urban_expansion").status_code == 401

    analyst_headers = get_auth_headers(client, "analyst1")
    admin_headers = get_auth_headers(client, "admin1")

    assert client.get("/api/audit-logs", headers=analyst_headers).status_code == 403
    assert client.delete("/api/analyses", headers=analyst_headers).status_code == 403
    assert client.get("/api/audit-logs", headers=admin_headers).status_code == 200


def test_per_user_history_isolation_and_audit_on_delete():
    analyst_headers = get_auth_headers(client, "analyst1")
    admin_headers = get_auth_headers(client, "admin1")

    s_admin = client.post("/api/samples/load/agriculture_canopy", headers=admin_headers).json()
    a_admin = client.post(
        "/api/analyze",
        json={"query": "Analyze vegetation", "primary_image_id": s_admin["primary_image"]["id"]},
        headers=admin_headers,
    )
    assert a_admin.status_code == 200
    admin_aid = a_admin.json()["id"]

    # Analyst cannot see or reopen admin's analysis
    analyst_list = client.get("/api/analyses", headers=analyst_headers).json()
    assert all(item["id"] != admin_aid for item in analyst_list)
    assert client.get(f"/api/analyses/{admin_aid}", headers=analyst_headers).status_code == 403

    # Admin can see it
    admin_list = client.get("/api/analyses", headers=admin_headers).json()
    assert any(item["id"] == admin_aid for item in admin_list)

    # Analyst creates and deletes own analysis -> audit log records delete_analysis
    a_analyst = client.post(
        "/api/analyze",
        json={"query": "Analyze vegetation", "primary_image_id": s_admin["primary_image"]["id"]},
        headers=analyst_headers,
    )
    assert a_analyst.status_code == 200
    analyst_aid = a_analyst.json()["id"]

    del_resp = client.delete(f"/api/analyses/{analyst_aid}", headers=analyst_headers)
    assert del_resp.status_code == 200

    logs = client.get("/api/audit-logs?action=delete_analysis&limit=20", headers=admin_headers).json()
    assert any(log["resource"] == f"analyses/{analyst_aid}" for log in logs)


def test_upload_validation_and_404_secondary():
    analyst_headers = get_auth_headers(client, "analyst1")
    limiter._storage.reset()

    # Corrupt non-image bytes rejected
    bad_upload = client.post(
        "/api/upload",
        files={"file": ("evil.png", b"not-an-image", "image/png")},
        data={"modality": "OPTICAL"},
        headers=analyst_headers,
    )
    assert bad_upload.status_code == 400

    # Nonexistent secondary_image_id returns 404
    s_ok = client.post("/api/samples/load/agriculture_canopy", headers=analyst_headers).json()
    missing_sec = client.post(
        "/api/analyze",
        json={
            "query": "Compare images",
            "primary_image_id": s_ok["primary_image"]["id"],
            "secondary_image_id": str(uuid.uuid4()),
        },
        headers=analyst_headers,
    )
    assert missing_sec.status_code == 404


def test_geojson_export_valid_and_422_without_bounds(tmp_path: Path):
    analyst_headers = get_auth_headers(client, "analyst1")

    # 1. Sample without bounds -> 422
    s_no_bounds = client.post("/api/samples/load/agriculture_canopy", headers=analyst_headers).json()
    a_no_bounds = client.post(
        "/api/analyze",
        json={"query": "Analyze vegetation", "primary_image_id": s_no_bounds["primary_image"]["id"]},
        headers=analyst_headers,
    ).json()
    assert client.get(f"/api/analyses/{a_no_bounds['id']}/geojson", headers=analyst_headers).status_code == 422

    # 2. Georeferenced asset -> valid GeoJSON FeatureCollection
    arr = np.zeros((100, 100, 3), dtype=np.uint8)
    arr[20:60, 20:60] = [230, 230, 230]
    p = tmp_path / "geo_tile.png"
    Image.fromarray(arr, mode="RGB").save(str(p))

    asset_id = str(uuid.uuid4())
    db = SessionLocal()
    try:
        db.add(
            ImageAsset(
                id=asset_id,
                original_filename="geo_tile.png",
                file_path=str(p),
                file_type="PNG",
                file_size_bytes=p.stat().st_size,
                width=100,
                height=100,
                channels=3,
                modality="OPTICAL",
                source="stac",
                bounds=[76.92, 10.98, 76.98, 11.04],
                gsd_m=10.0,
            )
        )
        db.commit()
    finally:
        db.close()

    a_geo = client.post(
        "/api/analyze",
        json={"query": "Find buildings in this urban area", "primary_image_id": asset_id},
        headers=analyst_headers,
    ).json()
    geo_resp = client.get(f"/api/analyses/{a_geo['id']}/geojson", headers=analyst_headers)
    assert geo_resp.status_code == 200
    fc = geo_resp.json()
    assert fc["type"] == "FeatureCollection"
    assert len(fc["features"]) >= 1
    feat = fc["features"][0]
    assert feat["geometry"]["type"] == "Polygon"
    assert "area_ha" in feat["properties"]
    assert feat["properties"]["analysis_id"] == a_geo["id"]


def test_rate_limit_returns_429():
    limiter._storage.reset()
    statuses = []
    for _ in range(7):
        r = client.post(
            "/api/auth/login",
            json={"username": "analyst1", "password": "wrong-password"},
        )
        statuses.append(r.status_code)
    assert 429 in statuses
    limiter._storage.reset()


def test_upload_and_analyze_rate_limit_429():
    analyst_headers = get_auth_headers(client, "analyst1")
    limiter._storage.reset()

    # Upload limit is 10/minute: 11th request triggers 429
    buf = io.BytesIO()
    Image.new("RGB", (32, 32), color=(40, 120, 40)).save(buf, format="PNG")
    png_bytes = buf.getvalue()

    upload_codes = []
    asset_id = None
    for idx in range(12):
        r = client.post(
            "/api/upload",
            files={"file": (f"rl_{idx}.png", png_bytes, "image/png")},
            data={"modality": "OPTICAL"},
            headers=analyst_headers,
        )
        upload_codes.append(r.status_code)
        if r.status_code == 200 and asset_id is None:
            asset_id = r.json()["image"]["id"]
    assert 200 in upload_codes
    assert 429 in upload_codes

    # Analyze limit is 20/minute: normal 3-5 runs succeed (200), >20 triggers 429
    limiter._storage.reset()
    analyze_codes = []
    for _ in range(22):
        r = client.post(
            "/api/analyze",
            json={"query": "Analyze vegetation", "primary_image_id": asset_id},
            headers=analyst_headers,
        )
        analyze_codes.append(r.status_code)
    assert all(c == 200 for c in analyze_codes[:5])
    assert 429 in analyze_codes
    limiter._storage.reset()
