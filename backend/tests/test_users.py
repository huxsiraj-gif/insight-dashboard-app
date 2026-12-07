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
