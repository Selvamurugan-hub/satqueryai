import pytest
from fastapi.testclient import TestClient

from backend.app.api.auth import seed_demo_users
from backend.app.core.config import settings
from backend.app.core.database import SessionLocal
from backend.app.main import app


@pytest.fixture(scope="session", autouse=True)
def _seed_test_users():
    if not settings.DEMO_ANALYST_PASSWORD:
        settings.DEMO_ANALYST_PASSWORD = "test-analyst-password"
    if not settings.DEMO_ADMIN_PASSWORD:
        settings.DEMO_ADMIN_PASSWORD = "test-admin-password"
    db = SessionLocal()
    try:
        seed_demo_users(db)
    finally:
        db.close()


_TOKEN_CACHE: dict[str, dict] = {}


def get_auth_headers(client: TestClient, username: str = "analyst1") -> dict:
    if username in _TOKEN_CACHE:
        return _TOKEN_CACHE[username]
    pw = settings.DEMO_ADMIN_PASSWORD if username == "admin1" else settings.DEMO_ANALYST_PASSWORD
    resp = client.post("/api/auth/login", json={"username": username, "password": pw})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    _TOKEN_CACHE[username] = {"Authorization": f"Bearer {token}"}
    return _TOKEN_CACHE[username]
