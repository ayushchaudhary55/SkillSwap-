import os
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import auth
from db import MODE, initialize_demo, transaction
from domain import (
    create_exchange, fail, match, now, participant, profile_view, save_profile,
    session_action, transition, uid, wallet,
)
from models import Category, Exchange, Login, Message, Profile, Proposal, Register, Review


@asynccontextmanager
async def lifespan(app):
    initialize_demo()
    yield


app = FastAPI(title="SkillSwap API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=[os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")],
    allow_methods=["GET", "POST", "PUT"], allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def private_cache_control(request: Request, call_next):
    response = await call_next(request)
    if "authorization" in request.headers or request.url.path.startswith("/auth/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, error: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"detail": [{"loc": item["loc"], "msg": item["msg"]} for item in error.errors()]},
    )


def actor(credentials=Depends(auth.bearer)):
    return auth.identity(credentials)


def optional_actor(credentials=Depends(auth.bearer)):
    return auth.identity(credentials, optional=True)


Actor = Annotated[str, Depends(actor)]


@app.get("/health")
def health():
    return {"mode": MODE}


@app.post("/auth/register", status_code=201)
def register(data: Register):
    return auth.login(data, register=True)


@app.post("/auth/login")
def login(data: Login):
    return auth.login(data)


@app.post("/auth/logout")
def logout(credentials=Depends(auth.bearer)):
    auth.logout(credentials)
    return {"ok": True}


@app.get("/me")
def me(owner: Actor):
    with transaction(actor=owner) as db:
        profile = db.one("SELECT * FROM profiles WHERE id=?", owner)
        return {"id": owner, "profile": profile_view(profile) if profile else None}


@app.put("/me")
def update_profile(data: Profile, owner: Actor):
    with transaction(True, actor=owner) as db:
        save_profile(db, owner, data)
    return {"ok": True}


@app.get("/discover")
def discover(
    owner: Annotated[str | None, Depends(optional_actor)],
    q: str = Query(default="", max_length=100),
    category: Category | None = None,
    matches: bool = False,
):
    with transaction(actor=owner) as db:
        cards = [profile_view(row) for row in db.all("SELECT * FROM profiles ORDER BY name, id")]
    viewer = next((card for card in cards if card["id"] == owner), None)
    results = []
    for card in cards:
        if card["id"] == owner or not card["offers"]:
            continue
        if not any(
            (not category or skill["category"] == category)
            and (q.casefold() in f"{skill['name']} {card['name']} {skill['category']}".casefold())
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
                      r.rating AS my_rating
               FROM exchanges e JOIN profiles a ON a.id=e.sender JOIN profiles b ON b.id=e.recipient
               LEFT JOIN sessions s ON s.exchange_id=e.id
               LEFT JOIN reviews r ON r.exchange_id=e.id AND r.author=?
               WHERE e.sender=? OR e.recipient=? ORDER BY e.id""",
            owner, owner, owner,
        )
        return {
            "exchanges": exchanges,
            "wallet": wallet(db, owner),
            "ledger": db.all("SELECT * FROM ledger WHERE owner=? ORDER BY created_at DESC", owner),
        }


@app.post("/exchanges", status_code=201)
def new_exchange(data: Exchange, owner: Actor):
    with transaction(True, actor=owner) as db:
        return {"id": create_exchange(db, owner, data)}


@app.post("/exchanges/{exchange_id}/state/{action}")
def exchange_state(exchange_id: str, action: Literal["accept", "decline", "cancel"], owner: Actor):
    with transaction(True, actor=owner) as db:
        transition(db, exchange_id, owner, action)
    return {"ok": True}


@app.post("/exchanges/{exchange_id}/session")
def propose(exchange_id: str, data: Proposal, owner: Actor):
    with transaction(True, actor=owner) as db:
        session_action(db, exchange_id, owner, "propose", data.starts_at)
    return {"ok": True}


@app.post("/exchanges/{exchange_id}/session/{action}")
def session_state(exchange_id: str, action: Literal["confirm", "complete"], owner: Actor):
    with transaction(True, actor=owner) as db:
        session_action(db, exchange_id, owner, action)
    return {"ok": True}


@app.get("/exchanges/{exchange_id}/messages")
def messages(exchange_id: str, owner: Actor):
    with transaction(actor=owner) as db:
        exchange = participant(db, exchange_id, owner)
        if exchange["status"] not in {"accepted", "completed", "cancelled"}:
            fail("Accept the exchange to open messaging")
        return db.all("SELECT * FROM messages WHERE exchange_id=? ORDER BY created_at, id", exchange_id)


@app.post("/exchanges/{exchange_id}/messages", status_code=201)
def send_message(exchange_id: str, data: Message, owner: Actor):
    with transaction(True, actor=owner) as db:
        if participant(db, exchange_id, owner, True)["status"] != "accepted":
            fail("Messaging is available during accepted exchanges")
        db.run("INSERT INTO messages VALUES (?,?,?,?,?)", uid(), exchange_id, owner, data.body, now())
    return {"ok": True}


@app.post("/exchanges/{exchange_id}/reviews", status_code=201)
def review(exchange_id: str, data: Review, owner: Actor):
    with transaction(True, actor=owner) as db:
        exchange = participant(db, exchange_id, owner, True)
        if exchange["status"] != "completed":
            fail("Complete the exchange before reviewing")
        subject = exchange["recipient"] if owner == exchange["sender"] else exchange["sender"]
        inserted = db.run(
            "INSERT INTO reviews VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING",
            exchange_id, owner, subject, data.rating, data.body,
        ).rowcount
        if not inserted:
            fail("You already reviewed this exchange")
    return {"ok": True}


@app.get("/profiles/{profile_id}/reviews")
def profile_reviews(profile_id: str):
    with transaction() as db:
        return db.all(
            """SELECT r.rating, r.body, p.name AS author FROM reviews r
               JOIN profiles p ON r.author=p.id WHERE r.subject=? ORDER BY r.exchange_id""",
            profile_id,
        )
