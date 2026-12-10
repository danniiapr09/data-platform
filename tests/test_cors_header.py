import os

os.environ["DATABASE_URL"] = "sqlite:///./test.db"

from fastapi.testclient import TestClient

from app.main import app

ORIGIN = os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")[0].strip()


def test_content_disposition_is_exposed_to_browser():
    with TestClient(app) as c:
        r = c.get("/health", headers={"Origin": ORIGIN})
        assert r.status_code == 200
        expose = r.headers.get("access-control-expose-headers", "")
        assert "Content-Disposition" in expose