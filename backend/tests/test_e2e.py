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

client = TestClient(app)


def test_full_end_to_end_user_flow(tmp_path: Path):
    limiter._storage.reset()

    # 1. Login as analyst1
    login_resp = client.post(
        "/api/auth/login",
        json={"username": "analyst1", "password": settings.DEMO_ANALYST_PASSWORD},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 2. Load sample & upload/create georeferenced asset
    sample_resp = client.post("/api/samples/load/urban_expansion", headers=headers)
    assert sample_resp.status_code == 200

    arr = np.zeros((100, 100, 3), dtype=np.uint8)
    arr[25:65, 25:65] = [235, 235, 235]
    img_path = tmp_path / "e2e_urban.png"
    Image.fromarray(arr, mode="RGB").save(str(img_path))

    asset_id = str(uuid.uuid4())
    db = SessionLocal()
    try:
        db.add(
            ImageAsset(
                id=asset_id,
                original_filename="e2e_urban.png",
                file_path=str(img_path),
                file_type="PNG",
                file_size_bytes=img_path.stat().st_size,
                width=100,
                height=100,
                channels=3,
                modality="OPTICAL",
                source="stac",
                bounds=[80.22, 13.03, 80.29, 13.10],
                gsd_m=10.0,
            )
        )
        db.commit()
    finally:
        db.close()

    # 3. Analyze
    analyze_resp = client.post(
        "/api/analyze",
        json={"query": "Find buildings in this urban tile", "primary_image_id": asset_id},
        headers=headers,
    )
    assert analyze_resp.status_code == 200
    aid = analyze_resp.json()["id"]

    # 4. Fetch history & reopen
    hist_resp = client.get("/api/analyses", headers=headers)
    assert hist_resp.status_code == 200
    assert any(h["id"] == aid for h in hist_resp.json())
    assert client.get(f"/api/analyses/{aid}", headers=headers).status_code == 200

    # 5. Export GeoJSON & PDF report
    geo_resp = client.get(f"/api/analyses/{aid}/geojson", headers=headers)
    assert geo_resp.status_code == 200
    assert geo_resp.json()["type"] == "FeatureCollection"

    pdf_resp = client.get(f"/api/analyses/{aid}/report", headers=headers)
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"

    # 6. 403 check on admin endpoint
    assert client.get("/api/audit-logs", headers=headers).status_code == 403

    # 7. 429 check on login rate limit
    limiter._storage.reset()
    got_429 = False
    for _ in range(7):
        r = client.post("/api/auth/login", json={"username": "analyst1", "password": "bad"})
        if r.status_code == 429:
            got_429 = True
            break
    assert got_429
    limiter._storage.reset()
