import time
from pathlib import Path

import numpy as np
import pytest
import rasterio
from fastapi.testclient import TestClient
from rasterio.transform import from_origin

from backend.app.core.config import settings
from backend.app.main import app
from backend.app.services import memory_service
from backend.app.services.stac_service import NoScenesFoundError

client = TestClient(app)

CHENNAI_BBOX = [80.22, 13.03, 80.29, 13.10]


def _write_multiband_tif(path: Path, array: np.ndarray, band_names: list[str], res: float = 10.0) -> None:
    transform = from_origin(415000.0, 1448000.0, res, res)
    with rasterio.open(
        str(path),
        "w",
        driver="GTiff",
        height=array.shape[1],
        width=array.shape[2],
        count=array.shape[0],
        dtype="uint16",
        crs="EPSG:32644",
        transform=transform,
        nodata=0,
    ) as dst:
        for i, bname in enumerate(band_names, start=1):
            dst.write(array[i - 1].astype(np.uint16), i)
            dst.set_band_description(i, bname)


def _make_s2_scene(
    h: int,
    w: int,
    *,
    veg_mask: np.ndarray | None = None,
    built_mask: np.ndarray | None = None,
    water_mask: np.ndarray | None = None,
    cloud_mask: np.ndarray | None = None,
    scl_code: int = 9,
) -> np.ndarray:
    """Create synthetic 6-band Sentinel-2 stack [blue, green, red, nir, swir16, scl]."""
    arr = np.zeros((6, h, w), dtype=np.float32)
    # Default neutral soil/other: red=1500, green=1400, blue=1200, nir=1800, swir16=1900 (NDVI~0.09, NDBI~0.02? wait: make other neutral: NDBI<0)
    arr[0] = 1200  # blue
    arr[1] = 1400  # green
    arr[2] = 1500  # red
    arr[3] = 1600  # nir -> NDVI=(1600-1500)/3100=0.03 < 0.2
    arr[4] = 1400  # swir16 -> NDBI=(1400-1600)/3000=-0.067 < 0, MNDWI=(1400-1400)/2800=0
    arr[5] = 5     # SCL bare soil / neutral clear

    if veg_mask is not None:
        arr[0, veg_mask] = 400
        arr[1, veg_mask] = 700
        arr[2, veg_mask] = 450
        arr[3, veg_mask] = 3500  # NDVI = 3050/3950 = 0.77 > 0.3
        arr[4, veg_mask] = 1200  # MNDWI = -500/1900 < 0
        arr[5, veg_mask] = 4

    if built_mask is not None:
        arr[0, built_mask] = 1400
        arr[1, built_mask] = 1500
        arr[2, built_mask] = 1700
        arr[3, built_mask] = 1900  # NDVI = 200/3600 = 0.055 < 0.2
        arr[4, built_mask] = 3100  # NDBI = 1200/5000 = 0.24 > 0, MNDWI = -1600/4600 < 0
        arr[5, built_mask] = 5

    if water_mask is not None:
        arr[0, water_mask] = 1100
        arr[1, water_mask] = 1600
        arr[2, water_mask] = 900
        arr[3, water_mask] = 400
        arr[4, water_mask] = 200   # MNDWI = 1400/1800 = 0.78 > 0
        arr[5, water_mask] = 6

    if cloud_mask is not None:
        arr[:5, cloud_mask] = 9500
        arr[5, cloud_mask] = scl_code

    return arr


def test_median_composite_ignores_cloud_pixels():
    h, w = 20, 20
    veg = np.ones((h, w), dtype=bool)

    cloud_left = np.zeros((h, w), dtype=bool)
    cloud_left[:, :10] = True

    shadow_top = np.zeros((h, w), dtype=bool)
    shadow_top[:10, :] = True

    s1 = _make_s2_scene(h, w, veg_mask=veg, cloud_mask=cloud_left, scl_code=9)
    s2 = _make_s2_scene(h, w, veg_mask=veg, cloud_mask=shadow_top, scl_code=3)
    s3 = _make_s2_scene(h, w, veg_mask=veg)

    # Corrupt cloud pixels differently so any leakage would shift the median above 3500
    s1[3, cloud_left] = 9900
    s2[3, shadow_top] = 9800

    composite, valid_pct = memory_service.build_median_composite(
        [s1, s2, s3],
        memory_service.MEMORY_BANDS,
    )
    assert composite.shape == (5, h, w)
    assert valid_pct == 100.0
    # True clear NIR is 3500 across the whole patch; cloud contamination would push top-left median to ~9800
    assert float(np.nanmax(composite[3])) == pytest.approx(3500.0, abs=1e-3)
    assert float(np.nanmin(composite[3])) == pytest.approx(3500.0, abs=1e-3)


def test_frame_metrics_and_noise_floor():
    h, w = 100, 100  # 10,000 px at 100 m2/px = 100 ha total

    # Year 1: 40% green, 20% built-up, 10% water, 30% neutral
    green1 = np.zeros((h, w), dtype=bool)
    green1[:40, :] = True
    built1 = np.zeros((h, w), dtype=bool)
    built1[40:60, :] = True
    water1 = np.zeros((h, w), dtype=bool)
    water1[60:70, :] = True
    s_y1 = _make_s2_scene(h, w, veg_mask=green1, built_mask=built1, water_mask=water1)
    comp1, _ = memory_service.build_median_composite([s_y1], memory_service.MEMORY_BANDS)
    m1, _ = memory_service.compute_frame_metrics(comp1, pixel_area_m2=100.0)

    assert m1["green_cover_pct"] == pytest.approx(40.0, abs=0.1)
    assert m1["built_up_pct"] == pytest.approx(20.0, abs=0.1)
    assert m1["water_pct"] == pytest.approx(10.0, abs=0.1)
    assert m1["green_ha"] == pytest.approx(40.0, abs=0.1)

    # Year 2: built-up expands +10 pp (30%), green drops -11 pp (29%), water shifts +1 pp (11%, BELOW 2 pp noise floor)
    green2 = np.zeros((h, w), dtype=bool)
    green2[:29, :] = True
    built2 = np.zeros((h, w), dtype=bool)
    built2[29:59, :] = True
    water2 = np.zeros((h, w), dtype=bool)
    water2[59:70, :] = True
    s_y2 = _make_s2_scene(h, w, veg_mask=green2, built_mask=built2, water_mask=water2)
    comp2, _ = memory_service.build_median_composite([s_y2], memory_service.MEMORY_BANDS)
    m2, _ = memory_service.compute_frame_metrics(comp2, pixel_area_m2=100.0)

    changes, bullets = memory_service.compute_timeline_changes(2018, m1, 2024, m2)
    assert changes["built_up_pct"]["delta_pp"] == pytest.approx(10.0, abs=0.1)
    assert changes["built_up_pct"]["relative_pct"] == pytest.approx(50.0, abs=0.2)
    assert changes["built_up_pct"]["significant"] is True
    assert changes["green_cover_pct"]["significant"] is True
    assert changes["water_pct"]["delta_pp"] == pytest.approx(1.0, abs=0.1)
    assert changes["water_pct"]["significant"] is False
    assert any("below 2.0 pp noise floor" in b for b in bullets)
    assert any("percentage points" in b and "relative" in b for b in bullets)


def test_memory_timeline_api_no_data_idempotency_and_csv(monkeypatch, tmp_path: Path):
    monkeypatch.setattr(settings, "MEMORY_DIR", tmp_path / "memory")

    def fake_search_scenes(bbox, start, end, collection, cloud_max=40.0, limit=12):
        year = start[:4]
        if year == "2020":
            raise NoScenesFoundError("No cloud-free scenes for 2020.")
        return (
            [{"item_id": f"S2_{year}_01", "datetime": f"{year}-03-10T05:00:00Z", "cloud_cover": 5.0}],
            False,
        )

    def fake_fetch_item_by_id(item_id, collection):
        return {"id": item_id, "collection": collection}

    def fake_fetch_aoi_window(item, bbox, bands, output_geotiff_path, collection):
        h, w = 40, 40
        item_id = item["id"]
        green = np.zeros((h, w), dtype=bool)
        built = np.zeros((h, w), dtype=bool)
        water = np.zeros((h, w), dtype=bool)
        if "2018" in item_id:
            green[:20, :] = True   # 50%
            built[20:24, :] = True # 10%
            water[24:28, :] = True # 10%
        else:
            green[:12, :] = True   # 30% (-20 pp)
            built[12:24, :] = True # 30% (+20 pp)
            water[24:28, :] = True # 10% (0 pp)

        arr = _make_s2_scene(h, w, veg_mask=green, built_mask=built, water_mask=water)
        _write_multiband_tif(output_geotiff_path, arr, bands, res=10.0)
        return {"band_names": bands, "gsd_m": 10.0}

    monkeypatch.setattr(memory_service, "search_scenes", fake_search_scenes)
    monkeypatch.setattr(memory_service, "fetch_item_by_id", fake_fetch_item_by_id)
    monkeypatch.setattr(memory_service, "fetch_aoi_window", fake_fetch_aoi_window)

    payload = {
        "name": "Chennai Test Corridor",
        "bbox": CHENNAI_BBOX,
        "years": [2018, 2020, 2022],
        "season_start_month": 2,
        "season_end_month": 4,
    }
    resp = client.post("/api/memory/timelines", json=payload)
    assert resp.status_code == 200, resp.text
    created = resp.json()
    tl_id = created["id"]

    # Wait for background thread to complete
    final_tl = created
    deadline = time.time() + 10.0
    while time.time() < deadline and final_tl["status"] == "processing":
        time.sleep(0.1)
        poll = client.get(f"/api/memory/timelines/{tl_id}")
        assert poll.status_code == 200
        final_tl = poll.json()

    assert final_tl["status"] == "completed"
    frames_by_yr = {f["year"]: f for f in final_tl["frames"]}
    assert set(frames_by_yr.keys()) == {2018, 2020, 2022}

    assert frames_by_yr[2018]["status"] == "ready"
    assert frames_by_yr[2018]["n_scenes"] == 1
    assert frames_by_yr[2018]["metrics"]["green_cover_pct"] == pytest.approx(50.0, abs=0.1)

    # 2020 must NOT be silently skipped — explicitly flagged no_data with reason
    assert frames_by_yr[2020]["status"] == "no_data"
    assert "reason" in frames_by_yr[2020]["provenance"]

    assert frames_by_yr[2022]["status"] == "ready"
    assert frames_by_yr[2022]["metrics"]["built_up_pct"] == pytest.approx(30.0, abs=0.1)

    summary = final_tl["summary"]
    assert summary["first_year"] == 2018
    assert summary["last_year"] == 2022
    assert len(summary["key_changes"]) >= 3
    assert summary["transition_overlay_url"] is not None
    overlay_file = settings.MEMORY_DIR / tl_id / Path(summary["transition_overlay_url"]).name
    assert overlay_file.exists()

    # Idempotent re-submission returns exact same timeline ID
    resp_dup = client.post("/api/memory/timelines", json=payload)
    assert resp_dup.status_code == 200
    assert resp_dup.json()["id"] == tl_id

    # CSV export includes all years including no_data year
    csv_resp = client.get(f"/api/memory/timelines/{tl_id}/csv")
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    csv_text = csv_resp.text
    assert "year,status,n_scenes" in csv_text
    assert "2018,ready" in csv_text
    assert "2020,no_data" in csv_text
    assert "2022,ready" in csv_text


def test_indian_cities_endpoint():
    resp = client.get("/api/memory/cities")
    assert resp.status_code == 200
    cities = resp.json()["cities"]
    assert len(cities) >= 80
    names = {c["name"] for c in cities}
    assert "Chennai" in names
    assert "Coimbatore" in names
