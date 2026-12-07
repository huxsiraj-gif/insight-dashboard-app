import os
import tempfile

os.environ.setdefault("INSIGHT_DATA_DIR", tempfile.mkdtemp())

from fastapi.testclient import TestClient  # noqa: E402

from app import auth  # noqa: E402
from app.main import app  # noqa: E402


def _client(monkeypatch, pw="s3cret-pass"):
    monkeypatch.setenv("APP_PASSWORD", pw)
    auth._failures.clear()
    return TestClient(app)


def test_open_without_password(monkeypatch):
    monkeypatch.delenv("APP_PASSWORD", raising=False)
    monkeypatch.delenv("RENDER", raising=False)
    c = TestClient(app)
    assert c.get("/api/datasets").status_code == 200
    assert c.get("/api/auth/status").json()["required"] is False


def test_locked_on_host_without_password(monkeypatch):
    monkeypatch.delenv("APP_PASSWORD", raising=False)
    monkeypatch.setenv("RENDER", "true")
    assert TestClient(app).get("/api/datasets").status_code == 503


def test_login_flow(monkeypatch):
    c = _client(monkeypatch)
    assert c.get("/api/health").status_code == 200
    assert c.get("/api/datasets").status_code == 401
    assert c.post("/api/auth/login", json={"password": "wrong"}).status_code == 401
    r = c.post("/api/auth/login", json={"password": "s3cret-pass"})
    assert r.status_code == 200 and auth.COOKIE in r.cookies
    st = c.get("/api/auth/status").json()
    assert st["authenticated"] and st["user"]["role"] == "admin" and st["user"]["shared"]
    assert c.get("/api/datasets").status_code == 200
    c.post("/api/auth/logout")
    c.cookies.clear()
    assert c.get("/api/datasets").status_code == 401


def test_forged_and_old_cookies_rejected(monkeypatch):
    c = _client(monkeypatch)
    c.cookies.set(auth.COOKIE, "9999999999.deadbeef")
    assert c.get("/api/datasets").status_code == 401
    c.cookies.set(auth.COOKIE, "shared.9999999999.1.deadbeef")
    assert c.get("/api/datasets").status_code == 401


def test_rate_limit(monkeypatch):
    c = _client(monkeypatch)
    for _ in range(auth.MAX_ATTEMPTS):
        assert c.post("/api/auth/login", json={"password": "x"}).status_code == 401
    assert c.post("/api/auth/login", json={"password": "s3cret-pass"}).status_code == 429
