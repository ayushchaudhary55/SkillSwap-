import hashlib
import secrets
import time

import httpx
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from db import KEY, MODE, URL, transaction
from domain import uid

bearer = HTTPBearer(auto_error=False)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def password_digest(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()


def create_account(db, email, password, owner=None):
    owner = owner or uid()
    salt = secrets.token_hex(16)
    inserted = db.run(
        "INSERT INTO accounts VALUES (?,?,?,?) ON CONFLICT(email) DO NOTHING",
        owner, email.lower(), salt, password_digest(password, salt),
    ).rowcount
    if not inserted:
        raise HTTPException(409, "An account already exists for this email")
    return owner


def supabase(method, path, body=None, token=None):
    headers = {"apikey": KEY}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        response = httpx.request(method, f"{URL}/auth/v1/{path}", headers=headers, json=body, timeout=8)
    except httpx.RequestError:
        raise HTTPException(503, "Authentication service unavailable") from None
    if response.status_code == 429:
        raise HTTPException(429, "Too many attempts. Try again later.")
    if response.status_code >= 500:
        raise HTTPException(503, "Authentication service unavailable")
    if response.is_error:
        raise HTTPException(400 if path == "signup" else 401, "Authentication failed")
    return response.json() if response.content else None


def login(data, register=False):
    if MODE == "live":
        route = "signup" if register else "token?grant_type=password"
        payload = supabase("POST", route, data.model_dump())
        return {"access_token": payload.get("access_token"), "confirmation_required": not payload.get("access_token")}
    with transaction(True) as db:
        if register:
            owner = create_account(db, data.email, data.password)
        else:
            account = db.one("SELECT * FROM accounts WHERE email=?", data.email.lower())
            candidate = password_digest(data.password, account["salt"] if account else "00" * 16)
            if not account or not secrets.compare_digest(candidate, account["digest"]):
                raise HTTPException(401, "Invalid email or password")
            owner = account["id"]
        token = secrets.token_urlsafe(32)
        db.run("DELETE FROM tokens WHERE expires <= ?", int(time.time()))
        db.run("INSERT INTO tokens VALUES (?,?,?)", digest(token), owner, int(time.time()) + 8 * 3600)
        return {"access_token": token, "confirmation_required": False}


def identity(credentials: HTTPAuthorizationCredentials | None, optional=False):
    if not credentials and optional:
        return None
    if not credentials:
        raise HTTPException(401, "Sign in to continue")
    token = credentials.credentials
    if MODE == "live":
        return supabase("GET", "user", token=token)["id"]
    with transaction() as db:
        record = db.one("SELECT owner FROM tokens WHERE digest=? AND expires>?", digest(token), int(time.time()))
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
