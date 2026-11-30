import unittest

try:
    import fastapi, httpx  # noqa: F401
except ImportError as e:
    raise unittest.SkipTest(f"Health test needs dev dependencies: {e}")

import os
import tempfile

from fastapi.testclient import TestClient

os.environ.setdefault("DATABASE_PATH", os.path.join(tempfile.mkdtemp(), "health.db"))
from app.main import app  # noqa: E402

client = TestClient(app)


def test_health_ok():
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_unknown_api_route_is_404_not_html():
    assert client.get("/api/does-not-exist").status_code == 404
