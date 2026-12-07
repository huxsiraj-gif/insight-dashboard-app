from fastapi.testclient import TestClient

from app.main import app


def test_redirects_screens_but_not_api(monkeypatch):
    monkeypatch.setenv("PUBLIC_URL", "https://mpl-port-insights.onrender.com")
    c = TestClient(app, follow_redirects=False)
    r = c.get("/settings?x=1", headers={"host": "insight-dashboard-sg.onrender.com"})
    assert r.status_code == 301
    assert r.headers["location"] == "https://mpl-port-insights.onrender.com/settings?x=1"
    assert c.get("/api/health", headers={"host": "insight-dashboard-sg.onrender.com"}).status_code == 200
    assert c.get("/", headers={"host": "mpl-port-insights.onrender.com"}).status_code != 301


def test_no_redirect_locally(monkeypatch):
    monkeypatch.delenv("PUBLIC_URL", raising=False)
    monkeypatch.delenv("RENDER", raising=False)
    assert TestClient(app, follow_redirects=False).get("/").status_code != 301
