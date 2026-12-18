import uuid
from pathlib import Path

import numpy as np
import pytest
import rasterio
from fastapi.testclient import TestClient
from PIL import Image
from rasterio.transform import from_origin

from backend.app.core.database import SessionLocal
from backend.app.main import app
from backend.app.models.analysis import ImageAsset
from backend.app.utils.geo import get_pixel_area_m2, pixels_to_hectares
from backend.tests.conftest import get_auth_headers

client = TestClient(app)


def test_pixels_to_hectares_and_pixel_area(tmp_path: Path):
    # 10 m Sentinel-2 pixel = 100 m^2 -> 100 pixels = 1.0 ha
    assert pixels_to_hectares(100, 100.0) == pytest.approx(1.0)
    assert pixels_to_hectares(250, 100.0) == pytest.approx(2.5)
    assert pixels_to_hectares(0, 100.0) == 0.0

    # Synthetic 20 m GeoTIFF -> 400 m^2 per pixel
    tif_path = tmp_path / "res20.tif"
    with rasterio.open(
        str(tif_path),
        "w",
        driver="GTiff",
        height=10,
        width=10,
        count=1,
        dtype="uint16",
        crs="EPSG:32643",
        transform=from_origin(709000.0, 1222000.0, 20.0, 20.0),
    ) as dst:
        dst.write(np.ones((10, 10), dtype=np.uint16), 1)

    assert get_pixel_area_m2(str(tif_path)) == pytest.approx(400.0)
    assert pixels_to_hectares(25, get_pixel_area_m2(str(tif_path))) == pytest.approx(1.0)
    assert get_pixel_area_m2(None, gsd_m=10.0) == pytest.approx(100.0)


def test_history_save_reopen_and_highlight_payload_shape(tmp_path: Path):
    # Create a synthetic preview PNG with bright rectangular building-like blocks
    img_arr = np.zeros((120, 120, 3), dtype=np.uint8)
    img_arr[20:55, 20:55] = [230, 230, 230]
    img_arr[70:105, 65:105] = [220, 210, 200]
    preview_path = tmp_path / "urban_tile.png"
    Image.fromarray(img_arr, mode="RGB").save(str(preview_path))

    asset_id = str(uuid.uuid4())
    bounds = [76.92, 10.98, 76.98, 11.04]
    db = SessionLocal()
    try:
        db.query(ImageAsset).filter(ImageAsset.id == asset_id).delete()
        db.add(
            ImageAsset(
                id=asset_id,
                original_filename="urban_tile.png",
                file_path=str(preview_path),
                file_type="image/png",
                file_size_bytes=preview_path.stat().st_size,
                width=120,
                height=120,
                channels=3,
                modality="OPTICAL",
                source="stac",
                bounds=bounds,
                gsd_m=10.0,
            )
        )
        db.commit()
    finally:
        db.close()

    headers = get_auth_headers(client)
    resp = client.post(
        "/api/analyze",
        json={
            "query": "Find buildings in this urban satellite scene",
            "primary_image_id": asset_id,
        },
        headers=headers,
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    analysis_id = data["id"]

    # Verify highlight payload shape & hectare text
    assert data["primary_image"]["bounds"] == bounds
    assert "hectares" in data["natural_language_answer"].lower()
    assert "target_area_hectares" in data["statistics"]
    assert isinstance(data["bounding_boxes"], list) and len(data["bounding_boxes"]) >= 1
    first_box = data["bounding_boxes"][0]
    assert set(["label", "confidence", "box", "area_pixels"]).issubset(first_box.keys())
    assert len(first_box["box"]) == 4

    # Reopen from history and verify answer, bounding_boxes, bounds, and metrics are restored
    reopened = client.get(f"/api/analyses/{analysis_id}", headers=headers)
    assert reopened.status_code == 200, reopened.text
    r_data = reopened.json()
    assert r_data["id"] == analysis_id
    assert r_data["natural_language_answer"] == data["natural_language_answer"]
    assert r_data["primary_image"]["bounds"] == bounds
    assert r_data["bounding_boxes"] == data["bounding_boxes"]
    assert r_data["statistics"]["target_area_hectares"] == data["statistics"]["target_area_hectares"]

    # GeoJSON export returns valid EPSG:4326 FeatureCollection
    geo_resp = client.get(f"/api/analyses/{analysis_id}/geojson", headers=headers)
    assert geo_resp.status_code == 200, geo_resp.text
    fc = geo_resp.json()
    assert fc["type"] == "FeatureCollection"
    assert len(fc["features"]) >= 1
    assert fc["features"][0]["properties"]["analysis_id"] == analysis_id
