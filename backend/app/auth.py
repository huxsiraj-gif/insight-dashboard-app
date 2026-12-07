"""Single-password protection for the whole app.

Set APP_PASSWORD to turn it on. A successful login sets a signed, HttpOnly session cookie.
SECRET_KEY signs the cookie; without it, a key derived from APP_PASSWORD is used, so changing
the password logs everyone out.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, Response

COOKIE = "insight_session"
SESSION_DAYS = 14
MAX_ATTEMPTS = 10          # failed logins allowed per client ...
WINDOW = 15 * 60           # ... in this many seconds
_failures: dict[str, deque] = defaultdict(deque)


def password() -> str | None:
    return os.environ.get("APP_PASSWORD") or None


def required() -> bool:
    return password() is not None


def must_be_configured() -> bool:
    """On a hosting platform the app refuses to run unprotected."""
    hosted = any(os.environ.get(k) for k in ("RENDER", "RAILWAY_ENVIRONMENT", "FLY_APP_NAME", "REQUIRE_PASSWORD"))
    return hosted and not required()


def _key() -> bytes:
    secret = os.environ.get("SECRET_KEY") or ("pw:" + (password() or ""))
    return hashlib.sha256(secret.encode()).digest()


def _sign(expires: int) -> str:
    mac = hmac.new(_key(), str(expires).encode(), hashlib.sha256).hexdigest()
    return f"{expires}.{mac}"


def valid(token: str | None) -> bool:
    if not token or "." not in token:
        return False
    exp, _, mac = token.partition(".")
    if not exp.isdigit() or int(exp) < time.time():
        return False
    return hmac.compare_digest(_sign(int(exp)), token)


def authenticated(request: Request) -> bool:
    return not required() or valid(request.cookies.get(COOKIE))


def _client(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() or (request.client.host if request.client else "?")


def login(request: Request, response: Response, given: str) -> None:
    who = _client(request)
    q = _failures[who]
    now = time.time()
    while q and q[0] < now - WINDOW:
        q.popleft()
    if len(q) >= MAX_ATTEMPTS:
        raise HTTPException(429, "Too many attempts. Try again in 15 minutes.")
    pw = password()
    if not pw or not hmac.compare_digest(given.encode(), pw.encode()):
        q.append(now)
        raise HTTPException(401, "Wrong password")
    q.clear()
    expires = int(now + SESSION_DAYS * 86400)
    https = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    response.set_cookie(COOKIE, _sign(expires), max_age=SESSION_DAYS * 86400, httponly=True,
                        secure=https, samesite="lax", path="/")


def logout(response: Response) -> None:
    response.delete_cookie(COOKIE, path="/")
