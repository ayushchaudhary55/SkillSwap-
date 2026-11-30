import hashlib
import os
import secrets
import time
from urllib.parse import urlencode

import httpx
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from db import KEY, MODE, URL, transaction

bearer = HTTPBearer(auto_error=False)
APPLE = os.getenv("APPLE_AUTH_ENABLED", "false").lower() == "true"
PHONE = os.getenv("PHONE_AUTH_ENABLED", "false").lower() == "true"
MANUAL_LINKING = os.getenv("AUTH_MANUAL_LINKING_ENABLED", "false").lower() == "true"
GOOGLE = os.getenv("GOOGLE_AUTH_ENABLED", "false").lower() == "true"
FRONTEND = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173").rstrip("/")


def redirect_params():
    return urlencode({"redirect_to": FRONTEND + "/"})


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def seed_demo_identity(db, owner):
    # Keep V1's account table layout so existing SQLite demos migrate in place.
    db.run(
        "INSERT INTO accounts VALUES (?,?,?,?)", owner, f"{owner}@example.com", "", ""
    )


def issue_demo_session(db, owner):
    token = secrets.token_urlsafe(32)
    db.run("DELETE FROM tokens WHERE expires <= ?", int(time.time()))
    db.run(
        "INSERT INTO tokens VALUES (?,?,?)",
        digest(token),
        owner,
        int(time.time()) + 8 * 3600,
    )
    return {"access_token": token}


def supabase(method, path, body=None, token=None):
    headers = {"apikey": KEY}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        response = httpx.request(
            method, f"{URL}/auth/v1/{path}", headers=headers, json=body, timeout=8
        )
    except httpx.RequestError:
        raise HTTPException(503, "Authentication service unavailable") from None
    if response.status_code == 429:
        raise HTTPException(429, "Too many attempts. Try again later.")
    if response.status_code >= 500:
        raise HTTPException(503, "Authentication service unavailable")
    if response.is_error:
        raise HTTPException(
            400 if path.startswith(("signup", "recover")) else 401,
            "Authentication failed",
        )
    return response.json() if response.content else None


def identity(credentials: HTTPAuthorizationCredentials | None, optional=False):
    if not credentials and optional:
        return None
    if not credentials:
        raise HTTPException(401, "Sign in to continue")
    token = credentials.credentials
    if MODE == "live":
        return supabase("GET", "user", token=token)["id"]
    with transaction() as db:
        record = db.one(
            "SELECT owner FROM tokens WHERE digest=? AND expires>?",
            digest(token),
            int(time.time()),
        )
    if not record:
        raise HTTPException(401, "Session expired. Sign in again.")
    return record["owner"]


def logout(credentials):
    if not credentials:
        return
    token = credentials.credentials
    if MODE == "live":
        supabase("POST", "logout?scope=local", token=token)
    else:
        with transaction(True) as db:
            db.run("DELETE FROM tokens WHERE digest=?", digest(token))


def session_response(payload):
    return {
        "access_token": payload.get("access_token"),
        "refresh_token": payload.get("refresh_token"),
        "confirmation_required": not payload.get("access_token"),
    }


def refresh(refresh_token):
    if MODE != "live":
        raise HTTPException(401, "This session cannot be refreshed")
    return session_response(
        supabase(
            "POST", "token?grant_type=refresh_token", {"refresh_token": refresh_token}
        )
    )


def oauth_options(provider, challenge):
    if MODE != "live" or not {"google": GOOGLE, "apple": APPLE}.get(provider):
        raise HTTPException(503, "This sign-in provider is not configured")
    return {
        "provider": provider,
        "redirect_to": FRONTEND + "/",
        "code_challenge": challenge,
        "code_challenge_method": "s256",
    }


def oauth_url(provider, challenge):
    return URL + "/auth/v1/authorize?" + urlencode(oauth_options(provider, challenge))


def oauth_link(provider, challenge, credentials):
    if not MANUAL_LINKING:
        raise HTTPException(503, "Account linking is disabled")
    identity(credentials)
    params = {**oauth_options(provider, challenge), "skip_http_redirect": "true"}
    payload = supabase(
        "GET",
        "user/identities/authorize?" + urlencode(params),
        token=credentials.credentials,
    )
    return payload["url"]


def oauth_exchange(code, verifier, expected_user=None):
    if MODE != "live":
        raise HTTPException(503, "OAuth requires a configured live project")
    result = session_response(
        supabase(
            "POST",
            "token?grant_type=pkce",
            {"auth_code": code, "code_verifier": verifier},
        )
    )
    if expected_user:
        actual = supabase("GET", "user", token=result["access_token"])
        if actual["id"] != expected_user:
            raise HTTPException(
                409,
                "The provider returned a different account. The current account was kept.",
            )
    return result


def phone_otp(phone):
    if MODE != "live" or not PHONE:
        raise HTTPException(503, "Phone SMS is not configured")
    supabase("POST", "otp", {"phone": phone, "create_user": True, "channel": "sms"})
    return {"ok": True}


def phone_verify(phone, token):
    if MODE != "live" or not PHONE:
        raise HTTPException(503, "Phone SMS is not configured")
    return session_response(
        supabase("POST", "verify", {"phone": phone, "token": token, "type": "sms"})
    )


def demo_login(owner):
    if MODE != "demo" or owner not in {"alex", "maya", "priya"}:
        raise HTTPException(404, "Recruiter demo is not enabled on this API")
    with transaction(True) as db:
        if not db.one("SELECT id FROM accounts WHERE id=?", owner):
            raise HTTPException(503, "Demo accounts are unavailable")
        return issue_demo_session(db, owner)
