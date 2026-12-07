"""Sign-in, user accounts and roles.

Roles: admin (everything, including user management), editor (also uploads, imports, deletes and
saves), viewer (looks, exports and asks questions; changes nothing).

Until the first user account exists, the shared APP_PASSWORD signs in as an administrator so
that person can create accounts. Once any account exists, only accounts can sign in.

A successful sign-in sets a signed, HttpOnly cookie: user id, expiry and the user's session
version, so resetting a password or disabling a user signs them out everywhere. SECRET_KEY signs
the cookie; without it, a key derived from APP_PASSWORD is used.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, Response

from . import storage

COOKIE = "insight_session"
SESSION_DAYS = 14
MAX_ATTEMPTS = 10          # failed sign-ins allowed per client ...
WINDOW = 15 * 60           # ... in this many seconds
ITERATIONS = 260_000
ROLES = {"viewer": 1, "editor": 2, "admin": 3}
ROLE_LABELS = {"admin": "Administrator", "editor": "Editor", "viewer": "Viewer"}
_failures: dict[str, deque] = defaultdict(deque)

SHARED = {"id": "shared", "username": "shared", "name": "Shared password", "role": "admin", "shared": True}
LOCAL = {"id": "local", "username": "local", "name": "Local user", "role": "admin", "shared": True}


# ----------------------------------------------------------------- settings
def password() -> str | None:
    return os.environ.get("APP_PASSWORD") or None


def required() -> bool:
    return password() is not None or has_users()


def must_be_configured() -> bool:
    """On a hosting platform the app refuses to run unprotected."""
    hosted = any(os.environ.get(k) for k in ("RENDER", "RAILWAY_ENVIRONMENT", "FLY_APP_NAME", "REQUIRE_PASSWORD"))
    return hosted and not required()


def _key() -> bytes:
    secret = os.environ.get("SECRET_KEY") or ("pw:" + (password() or ""))
    return hashlib.sha256(secret.encode()).digest()


# ----------------------------------------------------------------- users (cached: read on every request)
_users: tuple[float, dict[str, dict]] | None = None


def _all() -> dict[str, dict]:
    global _users
    if _users is None or time.time() - _users[0] > 60:
        _users = (time.time(), {u["id"]: u for u in storage.all_users()})
    return _users[1]


def forget_users() -> None:
    global _users
    _users = None


def has_users() -> bool:
    return bool(_all())


def public(u: dict) -> dict:
    return {"id": u["id"], "username": u["username"], "name": u["name"], "role": u["role"],
            "role_label": ROLE_LABELS.get(u["role"], u["role"]), "active": bool(u.get("active", 1)),
            "created": u.get("created"), "last_login": u.get("last_login"), "shared": bool(u.get("shared")),
            "locations": list(u.get("locations") or [])}


def scope(u: dict) -> list[str] | None:
    """Viewers can be limited to some locations; everyone else sees all of them."""
    return list(u["locations"]) if u.get("role") == "viewer" and u.get("locations") else None


# ----------------------------------------------------------------- passwords
def hash_password(pw: str) -> str:
    salt = secrets.token_hex(16)
    h = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), ITERATIONS).hex()
    return f"pbkdf2_sha256${ITERATIONS}${salt}${h}"


def check_password(pw: str, stored: str) -> bool:
    try:
        algo, it, salt, h = stored.split("$")
    except ValueError:
        return False
    if algo != "pbkdf2_sha256":
        return False
    got = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), int(it)).hex()
    return hmac.compare_digest(got, h)


def validate_password(pw: str) -> None:
    if len(pw) < 8:
        raise HTTPException(400, "Passwords need at least 8 characters.")


def clean_username(name: str) -> str:
    u = name.strip().lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9._@-]{1,63}", u):
        raise HTTPException(400, "Usernames are 2–64 characters: letters, digits, dot, dash, underscore or @.")
    return u


# ----------------------------------------------------------------- sessions
def _mac(body: str) -> str:
    return hmac.new(_key(), body.encode(), hashlib.sha256).hexdigest()


def _token(user_id: str, version: int) -> str:
    body = f"{user_id}.{int(time.time() + SESSION_DAYS * 86400)}.{version}"
    return f"{body}.{_mac(body)}"


def current_user(request: Request) -> dict | None:
    if not required():
        return LOCAL
    token = request.cookies.get(COOKIE) or ""
    parts = token.split(".")
    if len(parts) == 4:
        uid, exp, ver, mac = parts
        if not exp.isdigit() or int(exp) < time.time() or not hmac.compare_digest(_mac(f"{uid}.{exp}.{ver}"), mac):
            return None
        if uid == SHARED["id"]:
            return SHARED if password() and not has_users() else None
        u = _all().get(uid)
        if not u or not u["active"] or str(u["session_version"]) != ver:
            return None
        return u
    return None


def authenticated(request: Request) -> bool:
    return current_user(request) is not None


def allowed(user: dict, role: str) -> bool:
    return ROLES.get(user["role"], 0) >= ROLES[role]


def _client(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() or (request.client.host if request.client else "?")


def _set_cookie(request: Request, response: Response, value: str) -> None:
    https = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    response.set_cookie(COOKIE, value, max_age=SESSION_DAYS * 86400, httponly=True, secure=https, samesite="lax", path="/")


def login(request: Request, response: Response, username: str, given: str) -> dict:
    who = _client(request)
    q = _failures[who]
    now = time.time()
    while q and q[0] < now - WINDOW:
        q.popleft()
    if len(q) >= MAX_ATTEMPTS:
        raise HTTPException(429, "Too many attempts. Try again in 15 minutes.")

    if has_users():
        name = username.strip().lower()
        u = next((x for x in _all().values() if x["username"] == name), None)
        if not u or not check_password(given, u["password"]):
            q.append(now)
            raise HTTPException(401, "Wrong username or password")
        if not u["active"]:
            raise HTTPException(403, "This account is disabled. Ask an administrator.")
        storage.update_user(u["id"], last_login=now)
        forget_users()
        user, token = u, _token(u["id"], u["session_version"])
    else:
        pw = password()
        if not pw or not hmac.compare_digest(given.encode(), pw.encode()):
            q.append(now)
            raise HTTPException(401, "Wrong password")
        user, token = SHARED, _token(SHARED["id"], 1)
    q.clear()
    _set_cookie(request, response, token)
    return public(user)


def reissue(request: Request, response: Response, user_id: str) -> None:
    """New cookie after the user's session version changed (their own password change)."""
    forget_users()
    u = _all()[user_id]
    _set_cookie(request, response, _token(u["id"], u["session_version"]))


def logout(response: Response) -> None:
    response.delete_cookie(COOKIE, path="/")


# ----------------------------------------------------------------- which role each request needs
READ_ONLY_POSTS = re.compile(r"^/api/datasets/[^/]+/(analyze|port|whatif|scatter|rows|export\.xlsx|export\.csv|ask)$")


def needed_role(path: str, method: str) -> str:
    if path.startswith("/api/users"):
        return "admin"
    if method in ("GET", "HEAD", "OPTIONS") or READ_ONLY_POSTS.match(path) or path == "/api/auth/password":
        return "viewer"
    return "editor"
