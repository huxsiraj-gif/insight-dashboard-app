from fastapi.testclient import TestClient

from app import auth, storage
from app.main import app


def _reset(monkeypatch):
    monkeypatch.setenv("APP_PASSWORD", "shared-pass")
    auth._failures.clear()
    for u in storage.all_users():
        storage.delete_user(u["id"])
    auth.forget_users()


def _login(c, username, pw):
    c.cookies.clear()
    return c.post("/api/auth/login", json={"username": username, "password": pw})


def test_accounts_and_roles(monkeypatch):
    _reset(monkeypatch)
    c = TestClient(app)
    assert _login(c, "", "shared-pass").status_code == 200        # no accounts yet: shared password works
    assert c.post("/api/users", json={"username": "ed", "role": "editor", "password": "password1"}).status_code == 400
    r = c.post("/api/users", json={"username": "Admin", "name": "Port Admin", "role": "admin", "password": "password1"})
    assert r.status_code == 200 and r.json()["username"] == "admin"
    assert c.get("/api/datasets").status_code == 401                # shared session ends once accounts exist
    assert _login(c, "", "shared-pass").status_code == 401

    assert _login(c, "admin", "password1").status_code == 200
    assert c.post("/api/users", json={"username": "ed", "role": "editor", "password": "short"}).status_code == 400
    ed = c.post("/api/users", json={"username": "ed", "role": "editor", "password": "password2"}).json()
    vi = c.post("/api/users", json={"username": "vi", "role": "viewer", "password": "password3"}).json()
    assert c.post("/api/users", json={"username": "vi", "password": "password3"}).status_code == 409
    assert len(c.get("/api/users").json()) == 3
    admin_id = c.get("/api/auth/status").json()["user"]["id"]
    assert c.patch(f"/api/users/{admin_id}", json={"role": "viewer"}).status_code == 400   # can't demote yourself
    assert c.delete(f"/api/users/{admin_id}").status_code == 400

    # viewer: can look, can't change data or manage users
    assert _login(c, "vi", "password3").status_code == 200
    assert c.get("/api/datasets").status_code == 200
    assert c.post("/api/datasets/sample").status_code == 403
    assert c.get("/api/users").status_code == 403

    # editor: can change data, can't manage users
    assert _login(c, "ed", "password2").status_code == 200
    ds = c.post("/api/datasets/sample").json()
    assert c.post(f"/api/datasets/{ds['id']}/port", json={}).status_code == 200
    assert c.get("/api/users").status_code == 403

    # own password change keeps this session, signs out others
    other = TestClient(app)
    _login(other, "ed", "password2")
    assert c.post("/api/auth/password", json={"current": "nope", "new": "password9"}).status_code == 400
    assert c.post("/api/auth/password", json={"current": "password2", "new": "password9"}).status_code == 200
    assert c.get("/api/datasets").status_code == 200
    assert other.get("/api/datasets").status_code == 401

    # disabling a user signs them out and blocks sign-in
    _login(c, "admin", "password1")
    assert c.patch(f"/api/users/{vi['id']}", json={"active": False}).status_code == 200
    assert _login(other, "vi", "password3").status_code == 403
    assert c.delete(f"/api/users/{ed['id']}").status_code == 200


def test_viewer_limited_to_locations(monkeypatch):
    _reset(monkeypatch)
    c = TestClient(app)
    _login(c, "", "shared-pass")
    c.post("/api/users", json={"username": "boss", "role": "admin", "password": "password1"})
    _login(c, "boss", "password1")
    ds = c.post("/api/datasets/sample").json()["id"]
    assert c.post("/api/users", json={"username": "x", "role": "viewer", "password": "password4",
                                      "locations": ["Nowhere Port"]}).status_code == 400
    kpl = c.post("/api/users", json={"username": "kpl", "name": "KPL viewer", "role": "viewer", "password": "password4",
                                     "locations": ["Kulhudhuffushi Port"]}).json()
    assert kpl["locations"] == ["Kulhudhuffushi Port"]
    c.post(f"/api/datasets/{ds}/items/snapshots", json={"name": "all ports", "payload": {"x": 1}})

    _login(c, "kpl", "password4")
    assert c.get("/api/auth/status").json()["user"]["locations"] == ["Kulhudhuffushi Port"]
    r = c.post(f"/api/datasets/{ds}/port", json={"period": "month"}).json()
    ports = next(b for b in r["breakdowns"] if b["by"] == "port")["rows"]
    assert [p["name"] for p in ports] == ["Kulhudhuffushi Port"]
    assert c.get(f"/api/datasets/{ds}/items/snapshots").json() == []
    detail = c.get(f"/api/datasets/{ds}").json()
    assert all(row["Port"] == "Kulhudhuffushi Port" for row in detail["preview"])

    # the admin widens it to two locations, then to all
    _login(c, "boss", "password1")
    full = c.post(f"/api/datasets/{ds}/port", json={"period": "month"}).json()
    assert len(next(b for b in full["breakdowns"] if b["by"] == "port")["rows"]) == 4
    c.patch(f"/api/users/{kpl['id']}", json={"locations": ["Hithadhoo Port", "Kulhudhuffushi Port"]})
    _login(c, "kpl", "password4")
    r = c.post(f"/api/datasets/{ds}/port", json={"period": "month"}).json()
    assert sorted(p["name"] for p in next(b for b in r["breakdowns"] if b["by"] == "port")["rows"]) == \
        ["Hithadhoo Port", "Kulhudhuffushi Port"]
    _login(c, "boss", "password1")
    c.patch(f"/api/users/{kpl['id']}", json={"locations": []})
    _login(c, "kpl", "password4")
    r = c.post(f"/api/datasets/{ds}/port", json={"period": "month"}).json()
    assert len(next(b for b in r["breakdowns"] if b["by"] == "port")["rows"]) == 4
