import os
from collections import defaultdict, deque
from datetime import timezone
from threading import Lock
from time import monotonic
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import auth
import community
from db import MODE, initialize_demo, transaction
from domain import (
    create_exchange,
    fail,
    match,
    now,
    participant,
    profile_view,
    save_profile,
    session_action,
    transition,
    uid,
    wallet,
)
from models import (
    Category,
    Exchange,
    Message,
    Profile,
    Proposal,
    Review,
    Refresh,
    Phone,
    PhoneCode,
    OAuthCode,
)


@asynccontextmanager
async def lifespan(app):
    initialize_demo()
    yield


app = FastAPI(title="SkillSwap API", lifespan=lifespan)
app.include_router(community.router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")],
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def private_cache_control(request: Request, call_next):
    response = await call_next(request)
    if "authorization" in request.headers or request.url.path.startswith("/auth/"):
        response.headers["Cache-Control"] = "no-store"
    return response


attempts = defaultdict(deque)
attempt_lock = Lock()


@app.middleware("http")
async def throttle(request: Request, call_next):
    path = request.url.path
    if request.method in {"POST", "PUT"}:
        if path.startswith("/auth/"):
            group, capacity = "auth", 30
        elif "/attachments" in path or path == "/reports":
            group, capacity = "uploads", 16
        elif path.startswith(("/exchanges", "/conversations")):
            group, capacity = "interaction", 240
        else:
            return await call_next(request)
        address = request.client.host if request.client else "unknown"
        key = (address, group)
        stamp = monotonic()
        with attempt_lock:
            if len(attempts) > 4096:
                for expired in [
                    item
                    for item, hits in attempts.items()
                    if not hits or hits[-1] <= stamp - 60
                ]:
                    del attempts[expired]
                if len(attempts) > 4096 and key not in attempts:
                    return JSONResponse({"detail": "Try again shortly"}, 429)
            history = attempts[key]
            while history and history[0] <= stamp - 60:
                history.popleft()
            if len(history) >= capacity:
                return JSONResponse(
                    {"detail": "Too many requests. Try again shortly."},
                    429,
                    headers={"Retry-After": "60", "Cache-Control": "no-store"},
                )
            history.append(stamp)
    return await call_next(request)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, error: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={
            "detail": [
                {"loc": item["loc"], "msg": item["msg"]} for item in error.errors()
            ]
        },
    )


def actor(credentials=Depends(auth.bearer)):
    return auth.identity(credentials)


Actor = Annotated[str, Depends(actor)]


@app.get("/health")
def health():
    return {
        "mode": MODE,
        "google": MODE == "live" and auth.GOOGLE,
        "apple": MODE == "live" and auth.APPLE,
        "phone": MODE == "live" and auth.PHONE,
        "linking": MODE == "live" and auth.MANUAL_LINKING,
    }


@app.post("/auth/logout")
def logout(credentials=Depends(auth.bearer)):
    auth.logout(credentials)
    return {"ok": True}


@app.post("/auth/refresh")
def refresh(data: Refresh):
    return auth.refresh(data.refresh_token)


@app.get("/auth/oauth/{provider}")
def oauth(
    provider: Literal["google", "apple"],
    challenge: str = Query(pattern=r"^[A-Za-z0-9_-]{43}$"),
):
    return {"url": auth.oauth_url(provider, challenge)}


@app.get("/auth/link/{provider}")
def link_provider(
    provider: Literal["google", "apple"],
    challenge: str = Query(pattern=r"^[A-Za-z0-9_-]{43}$"),
    credentials=Depends(auth.bearer),
):
    return {"url": auth.oauth_link(provider, challenge, credentials)}


@app.post("/auth/callback")
def oauth_callback(data: OAuthCode):
    return auth.oauth_exchange(data.code, data.verifier, data.expected_user)


@app.post("/auth/phone")
def phone(data: Phone):
    return auth.phone_otp(data.phone)


@app.post("/auth/phone/verify")
def verify_phone(data: PhoneCode):
    return auth.phone_verify(data.phone, data.token)


@app.post("/auth/demo/{account}")
def demo(account: str):
    return auth.demo_login(account)


@app.get("/me")
def me(owner: Actor):
    with transaction(actor=owner) as db:
        profile = db.one("SELECT * FROM profiles WHERE id=?", owner)
        return {
            "id": owner,
            "profile": community.public_profile(db, profile) if profile else None,
        }


@app.put("/me")
def update_profile(data: Profile, owner: Actor):
    with transaction(True, actor=owner) as db:
        save_profile(db, owner, data)
        community.save_details(db, owner, data.details)
    return {"ok": True}


@app.get("/discover")
def discover(
    owner: Actor,
    q: str = Query(default="", max_length=100),
    category: Category | None = None,
    matches: bool = False,
):
    with transaction(actor=owner) as db:
        cards = [
            profile_view(row)
            for row in db.all("SELECT * FROM profiles ORDER BY name, id")
        ]
    viewer = next((card for card in cards if card["id"] == owner), None)
    results = []
    for card in cards:
        if card["id"] == owner or not card["offers"]:
            continue
        if not any(
            (not category or skill["category"] == category)
            and (
                q.casefold()
                in f"{skill['name']} {card['name']} {skill['category']}".casefold()
            )
            for skill in card["offers"]
        ):
            continue
        card["match"] = match(viewer, card) if viewer else None
        if not matches or (card["match"] and card["match"]["score"]):
            results.append(card)
    return sorted(results, key=lambda card: -(card["match"] or {}).get("score", 0))


@app.get("/dashboard")
def dashboard(owner: Actor):
    with transaction(actor=owner) as db:
        exchanges = db.all(
            """SELECT e.*, a.name AS sender_name, b.name AS recipient_name,
                      s.proposer, s.starts_at, s.status AS session_status, s.sender_done, s.recipient_done,
                      sd.topic,sd.notes,d.introduction,d.preferred_time,d.created_at,
                      c.created_at AS conversation_created_at, pa.details AS sender_details,pb.details AS recipient_details,
                      r.rating AS my_rating
               FROM exchanges e JOIN profiles a ON a.id=e.sender JOIN profiles b ON b.id=e.recipient
               LEFT JOIN sessions s ON s.exchange_id=e.id
               LEFT JOIN session_details sd ON sd.exchange_id=e.id
               LEFT JOIN request_details d ON d.exchange_id=e.id
               LEFT JOIN conversations c ON c.exchange_id=e.id
               LEFT JOIN profile_details pa ON pa.owner=e.sender
               LEFT JOIN profile_details pb ON pb.owner=e.recipient
               LEFT JOIN reviews r ON r.exchange_id=e.id AND r.author=?
               WHERE e.sender=? OR e.recipient=? ORDER BY coalesce(d.created_at,'') DESC,e.id""",
            owner,
            owner,
            owner,
        )
        return {
            "exchanges": exchanges,
            "wallet": wallet(db, owner),
            "ledger": db.all(
                "SELECT * FROM ledger WHERE owner=? ORDER BY created_at DESC", owner
            ),
        }


@app.post("/exchanges", status_code=201)
def new_exchange(data: Exchange, owner: Actor):
    with transaction(True, actor=owner) as db:
        db.lock([owner, data.recipient])
        community.require_contact(db, owner, data.recipient)
        previous = db.one(
            """SELECT id FROM exchanges WHERE status IN ('pending','accepted') AND mode=? AND
            ((sender=? AND recipient=? AND lower(skill)=lower(?) AND lower(return_skill)=lower(?)) OR
             (mode='mutual' AND sender=? AND recipient=? AND lower(skill)=lower(?) AND lower(return_skill)=lower(?)))""",
            data.mode,
            owner,
            data.recipient,
            data.skill,
            data.return_skill if data.mode == "mutual" else "",
            data.recipient,
            owner,
            data.return_skill,
            data.skill,
        )
        if previous:
            fail("An active request already exists for these skills")
        if (
            data.preferred_time
            and data.preferred_time.astimezone(timezone.utc).isoformat() <= now()
        ):
            fail("Choose a future preferred time", 422)
        exchange = create_exchange(db, owner, data)
        db.run(
            "INSERT INTO request_details VALUES (?,?,?,?)",
            exchange,
            data.introduction,
            data.preferred_time.astimezone(timezone.utc).isoformat()
            if data.preferred_time
            else None,
            now(),
        )
        community.notify(db, data.recipient, exchange, "request")
        return {"id": exchange}


@app.post("/exchanges/{exchange_id}/state/{action}")
def exchange_state(
    exchange_id: str, action: Literal["accept", "decline", "cancel"], owner: Actor
):
    with transaction(True, actor=owner) as db:
        row = participant(db, exchange_id, owner, True)
        other = community.other_member(row, owner)
        if action == "accept":
            community.require_contact(db, owner, other)
        transition(db, exchange_id, owner, action)
        if action == "accept":
            db.run(
                "INSERT INTO conversations VALUES (?,?) ON CONFLICT DO NOTHING",
                exchange_id,
                now(),
            )
        if action == "cancel":
            community.end_calls(db, exchange_id)
        community.notify(
            db,
            other,
            exchange_id,
            {"accept": "accepted", "decline": "declined", "cancel": "cancelled"}[
                action
            ],
        )
    return {"ok": True, "conversation_id": exchange_id if action == "accept" else None}


@app.post("/exchanges/{exchange_id}/session")
def propose(exchange_id: str, data: Proposal, owner: Actor):
    with transaction(True, actor=owner) as db:
        session_action(db, exchange_id, owner, "propose", data.starts_at)
        db.run(
            """INSERT INTO session_details VALUES (?,?,?) ON CONFLICT(exchange_id)
            DO UPDATE SET topic=excluded.topic,notes=excluded.notes""",
            exchange_id,
            data.topic,
            data.notes,
        )
    return {"ok": True}


@app.post("/exchanges/{exchange_id}/session/{action}")
def session_state(
    exchange_id: str, action: Literal["confirm", "complete", "cancel"], owner: Actor
):
    with transaction(True, actor=owner) as db:
        session_action(db, exchange_id, owner, action)
        row = participant(db, exchange_id, owner)
        if row["status"] == "completed":
            community.end_calls(db, exchange_id)
            community.notify(
                db, community.other_member(row, owner), exchange_id, "completed"
            )
    return {"ok": True}


@app.get("/exchanges/{exchange_id}/messages")
def messages(exchange_id: str, owner: Actor):
    with transaction(actor=owner) as db:
        exchange = participant(db, exchange_id, owner)
        if exchange["status"] not in {"accepted", "completed", "cancelled"}:
            fail("Accept the exchange to open messaging")
        community.conversation(db, exchange_id, owner)
        return db.all(
            "SELECT * FROM messages WHERE exchange_id=? ORDER BY created_at, id",
            exchange_id,
        )


@app.post("/exchanges/{exchange_id}/messages", status_code=201)
def send_message(exchange_id: str, data: Message, owner: Actor):
    with transaction(True, actor=owner) as db:
        community.conversation(db, exchange_id, owner, True)
        message_id = uid()
        db.run(
            "INSERT INTO messages VALUES (?,?,?,?,?)",
            message_id,
            exchange_id,
            owner,
            data.body,
            now(),
        )
        if data.reply_to:
            if not db.one(
                "SELECT id FROM messages WHERE id=? AND exchange_id=?",
                data.reply_to,
                exchange_id,
            ):
                fail("Reply target not found", 404)
            db.run(
                "INSERT INTO message_extras (message_id,exchange_id,reply_to) VALUES (?,?,?)",
                message_id,
                exchange_id,
                data.reply_to,
            )
    return {"ok": True}


@app.post("/exchanges/{exchange_id}/reviews", status_code=201)
def review(exchange_id: str, data: Review, owner: Actor):
    with transaction(True, actor=owner) as db:
        exchange = participant(db, exchange_id, owner, True)
        if exchange["status"] != "completed":
            fail("Complete the exchange before reviewing")
        subject = (
            exchange["recipient"] if owner == exchange["sender"] else exchange["sender"]
        )
        inserted = db.run(
            "INSERT INTO reviews VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING",
            exchange_id,
            owner,
            subject,
            data.rating,
            data.body,
        ).rowcount
        if not inserted:
            fail("You already reviewed this exchange")
        ratings = [data.teaching, data.communication, data.reliability]
        if any(value is not None for value in ratings):
            if not all(ratings):
                fail("Rate teaching, communication and reliability", 422)
            db.run(
                "INSERT INTO review_details VALUES (?,?,?,?,?,?)",
                exchange_id,
                owner,
                *ratings,
                now(),
            )
    return {"ok": True}


@app.get("/profiles/{profile_id}/reviews")
def profile_reviews(profile_id: str, owner: Actor):
    with transaction(actor=owner) as db:
        return db.all(
            """SELECT r.rating, r.body, p.name AS author FROM reviews r
               JOIN profiles p ON r.author=p.id WHERE r.subject=? ORDER BY r.exchange_id""",
            profile_id,
        )
