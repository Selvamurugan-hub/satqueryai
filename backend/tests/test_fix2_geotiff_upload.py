import io
import numpy as np
import rasterio
from rasterio.transform import from_bounds
from fastapi.testclient import TestClient

from backend.app.main import app

client = TestClient(app)


def _login_analyst():
    r = client.post("/api/auth/login", json={"username": "analyst1", "password": "analyst-demo-pass"})
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _build_5band_uint16_geotiff() -> bytes:
    h, w = 32, 32
    arr = np.zeros((5, h, w), dtype=np.uint16)
    arr[0, :, :] = 400   # blue
    arr[1, :, :] = 1400  # green
    arr[2, :, :] = 450   # red
    arr[3, :, :] = 250   # nir (water)
    arr[4, :, :] = 6     # scl water
    buf = io.BytesIO()
    with rasterio.open(
        buf,
        "w",
        driver="GTiff",
        height=h,
        width=w,
        count=5,
        dtype=np.uint16,
        crs="EPSG:4326",
        transform=from_bounds(80.2, 13.5, 80.2032, 13.5032, w, h),
    ) as dst:
        dst.write(arr)
    return buf.getvalue()


def test_direct_5band_uint16_geotiff_upload_and_analyze():
    headers = _login_analyst()
    tif_bytes = _build_5band_uint16_geotiff()

    r_up = client.post(
        "/api/upload",
        files={"file": ("synthetic_s2.tif", tif_bytes, "image/tiff")},
        data={"modality": "MULTISPECTRAL"},
        headers=headers,
    )
    assert r_up.status_code == 200, r_up.text
    img = r_up.json()["image"]
    assert img["width"] == 32
    assert img["height"] == 32
    assert img["bounds"] is not None and len(img["bounds"]) == 4
    assert img["raster_path"] is not None
    assert img["band_names"] == ["blue", "green", "red", "nir", "scl"]

    r_an = client.post(
        "/api/analyze",
        json={"query": "how much water area?", "primary_image_id": img["id"]},
        headers=headers,
    )
    assert r_an.status_code == 200, r_an.text
    data = r_an.json()
    assert "NDWI > 0.05" in data["natural_language_answer"]
    assert data["statistics"]["water_area_hectares"] > 0


def test_corrupt_file_upload_returns_422():
    headers = _login_analyst()
    r = client.post(
        "/api/upload",
        files={"file": ("broken.tif", b"not-a-real-tiff-at-all", "image/tiff")},
        data={"modality": "OPTICAL"},
        headers=headers,
    )
    assert r.status_code == 422
