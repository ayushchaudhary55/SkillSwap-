import asyncio
import base64
import io
import hashlib
import hmac
import json
import os
import time
import zipfile
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import Response, StreamingResponse

import auth
from db import MODE, transaction
from domain import fail, match, now, participant, profile_view, uid
from models import CallStart, ChatActivity, Report, Signal

router = APIRouter()
MAX_FILE = 5 * 1024 * 1024
STUN_URLS = [
    url.strip()
    for url in os.getenv("STUN_URLS", "stun:stun.l.google.com:19302").split(",")
    if url.strip()
]
TURN_URLS = [
    url.strip() for url in os.getenv("TURN_URLS", "").split(",") if url.strip()
]
TURN_SECRET = os.getenv("TURN_SHARED_SECRET", "")
if any(not url.startswith(("stun:", "stuns:")) for url in STUN_URLS):
    raise RuntimeError("STUN_URLS must contain stun or stuns URLs")
if any(not url.startswith(("turn:", "turns:")) for url in TURN_URLS) or bool(
    TURN_URLS
) != bool(TURN_SECRET):
    raise RuntimeError("TURN requires turn/turns URLs and a server-side shared secret")


def current(credentials=Depends(auth.bearer)):
    return auth.identity(credentials)


def save_details(db, owner, model):
    if model is None:
        return
    if model.photo:
        try:
            metadata, data = model.photo.split(",", 1)
            mime = file_type(base64.b64decode(data, validate=True), "photo")
            if mime != metadata.removeprefix("data:").removesuffix(
                ";base64"
            ) or not mime.startswith("image/"):
                fail("Use a JPEG, PNG or WebP profile photo", 422)
        except (ValueError, TypeError):
            fail("Invalid profile photo", 422)
    db.run(
        """INSERT INTO profile_details VALUES (?,?,?)
        ON CONFLICT(owner) DO UPDATE SET details=excluded.details""",
        owner,
        model.model_dump_json(),
        now(),
    )


def public_profile(db, row):
    details = db.one("SELECT * FROM profile_details WHERE owner=?", row["id"])
    return {
        **profile_view(row),
        "details": json.loads(details["details"]) if details else {},
        "joined_at": details["joined_at"] if details else "",
    }


def notify(db, owner, exchange, kind):
    db.run(
        "INSERT INTO notifications (id,owner,exchange_id,kind,created_at) VALUES (?,?,?,?,?)",
        uid(),
        owner,
        exchange,
        kind,
        now(),
    )


def other_member(row, owner):
    return row["recipient"] if owner == row["sender"] else row["sender"]


def blocked(db, first, second):
    return (
        db.one(
            """SELECT owner FROM blocks WHERE (owner=? AND target=?) OR (owner=? AND target=?)""",
            first,
            second,
            second,
            first,
        )
        is not None
    )


def require_contact(db, first, second):
    if blocked(db, first, second):
        fail("This member cannot be contacted", 403)


def end_calls(db, exchange):
    db.run(
        """UPDATE calls SET status=CASE WHEN status='active' THEN 'ended' ELSE 'cancelled' END,ended_at=?
        WHERE exchange_id=? AND status IN ('active','ringing')""",
        now(),
        exchange,
    )


def conversation(db, exchange, owner, write=False):
    row = participant(db, exchange, owner, write)
    if not db.one(
        "SELECT exchange_id FROM conversations WHERE exchange_id=?", exchange
    ):
        fail("Conversation not found", 404)
    if write:
        require_contact(db, owner, other_member(row, owner))
        if row["status"] != "accepted":
            fail("This conversation is read-only")
    return row


def review_stats(db, profile):
    histogram = {rating: 0 for rating in range(1, 6)}
    for item in db.all(
        "SELECT rating, count(*) AS total FROM reviews WHERE subject=? GROUP BY rating",
        profile,
    ):
        histogram[item["rating"]] = item["total"]
    count = sum(histogram.values())
    query = (
        "SELECT completed_count(?) AS total"
        if MODE == "live"
        else """SELECT count(*) AS total
        FROM exchanges WHERE status='completed' AND ? IN (sender,recipient)"""
    )
    return {
        "total": count,
        "average": round(sum(k * v for k, v in histogram.items()) / count, 2)
        if count
        else None,
        "distribution": histogram,
        "completed": db.one(query, profile)["total"],
    }


@router.get("/people")
def people(
    owner: str = Depends(current),
    q: str = Query("", max_length=100),
    profession: str = Query("", max_length=80),
    language: str = Query("", max_length=80),
    availability: str = Query("", max_length=80),
    proficiency: str = Query("", max_length=30),
    experience: int = Query(0, ge=0, le=80),
    rating: float = Query(0, ge=0, le=5),
    sort: str = Query("relevance", pattern="^(relevance|rating|reviews|recent)$"),
    matches: bool = False,
):
    with transaction(actor=owner) as db:
        source = db.one("SELECT * FROM profiles WHERE id=?", owner)
        source = profile_view(source) if source else None
        cards = []
        for row in db.all("SELECT * FROM profiles WHERE id<>? ORDER BY name,id", owner):
            if blocked(db, owner, row["id"]):
                continue
            profile = public_profile(db, row)
            detail = profile["details"]
            if not profile["offers"] or not any(
                q.casefold() in item.casefold()
                for item in [
                    profile["name"],
                    detail.get("profession", ""),
                    *profile["wants"],
                    *(skill["name"] for skill in profile["offers"]),
                ]
            ):
                continue
            if profession.casefold() not in detail.get("profession", "").casefold():
                continue
            if language and not any(
                language.casefold() in item.casefold()
                for item in detail.get("languages", [])
            ):
                continue
            if (
                availability.casefold() not in profile["availability"].casefold()
                or detail.get("experience", 0) < experience
            ):
                continue
            if proficiency and not any(
                skill["level"] == proficiency for skill in profile["offers"]
            ):
                continue
            profile["match"] = match(source, profile) if source else None
            if matches and not (profile["match"] or {}).get("score"):
                continue
            profile["stats"] = review_stats(db, profile["id"])
            if rating and (profile["stats"]["average"] or 0) < rating:
                continue
            cards.append(profile)
    keys = {
        "relevance": lambda card: (card["match"] or {}).get("score", 0),
        "rating": lambda card: card["stats"]["average"] or 0,
        "reviews": lambda card: card["stats"]["total"],
        "recent": lambda card: card["joined_at"],
    }
    return sorted(cards, key=keys[sort], reverse=True)


@router.get("/people/{profile}")
def person(profile: str, owner: str = Depends(current)):
    with transaction(actor=owner) as db:
        row = db.one("SELECT * FROM profiles WHERE id=?", profile)
        if not row or blocked(db, owner, profile):
            fail("Member not found", 404)
        reviews = db.all(
            """SELECT r.exchange_id,r.author AS author_id,p.name AS author,r.rating,r.body,
                d.teaching,d.communication,d.reliability,d.created_at
            FROM reviews r JOIN profiles p ON r.author=p.id
            LEFT JOIN review_details d ON d.author=r.author AND d.exchange_id=r.exchange_id
            WHERE r.subject=? ORDER BY coalesce(d.created_at,'') DESC""",
            profile,
        )
        return {
            **public_profile(db, row),
            "stats": review_stats(db, profile),
            "reviews": reviews,
        }


@router.get("/notifications")
def notifications(owner: str = Depends(current)):
    with transaction(actor=owner) as db:
        return db.all(
            """SELECT n.*,e.skill,CASE WHEN n.owner=e.sender THEN b.name ELSE a.name END AS member
            FROM notifications n JOIN exchanges e ON e.id=n.exchange_id
            JOIN profiles a ON a.id=e.sender JOIN profiles b ON b.id=e.recipient
            WHERE n.owner=? ORDER BY n.created_at DESC,n.id DESC LIMIT 100""",
            owner,
        )


@router.post("/notifications/read")
def mark_notifications(owner: str = Depends(current)):
    with transaction(True, actor=owner) as db:
        db.run(
            "UPDATE notifications SET read_at=? WHERE owner=? AND read_at IS NULL",
            now(),
            owner,
        )
    return {"ok": True}


@router.get("/blocks")
def list_blocks(owner: str = Depends(current)):
    with transaction(actor=owner) as db:
        return db.all(
            "SELECT p.id,p.name FROM blocks b JOIN profiles p ON p.id=b.target WHERE b.owner=?",
            owner,
        )


@router.post("/blocks/{target}/{action}")
def set_block(target: str, action: str, owner: str = Depends(current)):
    with transaction(True, actor=owner) as db:
        if target == owner or not db.one("SELECT id FROM profiles WHERE id=?", target):
            fail("Member not found", 404)
        db.lock([owner, target])
        if action == "block":
            db.run(
                "INSERT INTO blocks VALUES (?,?,?) ON CONFLICT DO NOTHING",
                owner,
                target,
                now(),
            )
            for exchange in db.all(
                """SELECT id FROM exchanges
                WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)""",
                owner,
                target,
                target,
                owner,
            ):
                end_calls(db, exchange["id"])
        elif action == "unblock":
            db.run("DELETE FROM blocks WHERE owner=? AND target=?", owner, target)
        else:
            fail("Unknown action", 422)
    return {"ok": True}


@router.post("/reports", status_code=201)
def report(data: Report, owner: str = Depends(current)):
    with transaction(True, actor=owner) as db:
        if data.target == owner or not db.one(
            "SELECT id FROM profiles WHERE id=?", data.target
        ):
            fail("Member not found", 404)
        if data.exchange_id and not db.one(
            "SELECT author FROM reviews WHERE exchange_id=? AND author=?",
            data.exchange_id,
            data.target,
        ):
            fail("Review not found", 404)
        db.run(
            "INSERT INTO reports VALUES (?,?,?,?,?,?)",
            uid(),
            owner,
            data.target,
            data.exchange_id,
            data.reason,
            now(),
        )
    return {"ok": True}


def chat_rows(db, exchange, before=None):
    sql = """SELECT m.*, x.reply_to,x.filename,x.mime,x.file_size FROM messages m
        LEFT JOIN message_extras x ON x.message_id=m.id WHERE m.exchange_id=?"""
    params = [exchange]
    if before:
        cursor = db.one(
            "SELECT created_at FROM messages WHERE exchange_id=? AND id=?",
            exchange,
            before,
        )
        if not cursor:
            fail("Message history cursor not found", 404)
        sql += " AND (m.created_at<? OR (m.created_at=? AND m.id<?))"
        params.extend((cursor["created_at"], cursor["created_at"], before))
    return db.all(sql + " ORDER BY m.created_at DESC,m.id DESC LIMIT 80", *params)[::-1]


@router.get("/conversations/{exchange}/history")
def history(
    exchange: str, before: str = Query(max_length=80), owner: str = Depends(current)
):
    with transaction(actor=owner) as db:
        conversation(db, exchange, owner)
        return chat_rows(db, exchange, before)


@router.get("/conversations")
def conversations(owner: str = Depends(current)):
    with transaction(actor=owner) as db:
        rows = db.all(
            """SELECT e.id,e.sender,e.recipient,e.status,e.skill,c.created_at,
               a.name AS sender_name,b.name AS recipient_name
            FROM conversations c JOIN exchanges e ON e.id=c.exchange_id
            JOIN profiles a ON a.id=e.sender JOIN profiles b ON b.id=e.recipient
            WHERE ? IN (e.sender,e.recipient)""",
            owner,
        )
        for row in rows:
            row["latest"] = db.one(
                """SELECT m.body,m.created_at,x.filename FROM messages m
                LEFT JOIN message_extras x ON x.message_id=m.id WHERE m.exchange_id=?
                ORDER BY m.created_at DESC,m.id DESC LIMIT 1""",
                row["id"],
            )
            row["unread"] = db.one(
                """SELECT count(*) AS total FROM messages WHERE exchange_id=? AND author<>?
                AND created_at>coalesce((SELECT last_read FROM reading_state WHERE exchange_id=? AND owner=?),'')""",
                row["id"],
                owner,
                row["id"],
                owner,
            )["total"]
            row["calls"] = db.all(
                """SELECT id,kind,status,created_at,caller FROM calls WHERE exchange_id=?
                AND status='ringing' AND caller<>? AND created_at>?""",
                row["id"],
                owner,
                (datetime.now(timezone.utc) - timedelta(seconds=45)).isoformat(),
            )
    return sorted(
        rows, key=lambda row: (row["latest"] or row)["created_at"], reverse=True
    )


def call_view(row):
    if (
        row["status"] == "ringing"
        and row["created_at"]
        < (datetime.now(timezone.utc) - timedelta(seconds=45)).isoformat()
    ):
        row["status"] = "missed"
    return row


def snapshot(exchange, owner):
    with transaction(actor=owner) as db:
        row = conversation(db, exchange, owner)
        peer = other_member(row, owner)
        state = db.one(
            "SELECT * FROM reading_state WHERE exchange_id=? AND owner=?",
            exchange,
            peer,
        )
        return {
            "messages": chat_rows(db, exchange),
            "peer": state,
            "writable": row["status"] == "accepted" and not blocked(db, owner, peer),
            "calls": [
                call_view(call)
                for call in db.all(
                    "SELECT * FROM calls WHERE exchange_id=? ORDER BY created_at DESC LIMIT 20",
                    exchange,
                )
            ],
        }


@router.get("/conversations/{exchange}")
def chat_snapshot(exchange: str, owner: str = Depends(current)):
    return snapshot(exchange, owner)


@router.get("/conversations/{exchange}/stream")
def stream(exchange: str, request: Request, owner: str = Depends(current)):
    first = snapshot(exchange, owner)

    async def events():
        from starlette.concurrency import run_in_threadpool

        previous = ""
        for index in range(24):
            if await request.is_disconnected():
                return
            data = (
                first
                if index == 0
                else await run_in_threadpool(snapshot, exchange, owner)
            )
            encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
            if previous != encoded:
                yield "data:" + encoded + "\n\n"
                previous = encoded
            elif index % 8 == 0:
                yield ":heartbeat\n\n"
            await asyncio.sleep(1)

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-store"},
    )


@router.post("/conversations/{exchange}/activity")
def activity(exchange: str, data: ChatActivity, owner: str = Depends(current)):
    with transaction(True, actor=owner) as db:
        conversation(db, exchange, owner)
        message = (
            db.one(
                "SELECT created_at FROM messages WHERE exchange_id=? AND id=?",
                exchange,
                data.message_id,
            )
            if data.message_id
            else None
        )
        if data.message_id and not message:
            fail("Message not found", 404)
        stamp = now()
        typing = (
            (datetime.now(timezone.utc) + timedelta(seconds=5)).isoformat()
            if data.typing
            else ""
        )
        db.run(
            """INSERT INTO reading_state VALUES (?,?,?,?,?)
            ON CONFLICT(exchange_id,owner) DO UPDATE SET
            last_read=CASE WHEN excluded.last_read>reading_state.last_read THEN excluded.last_read ELSE reading_state.last_read END,
            seen_at=excluded.seen_at,typing_until=excluded.typing_until""",
            exchange,
            owner,
            message["created_at"] if message else "",
            stamp,
            typing,
        )
    return {"ok": True}


def file_type(data, name):
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"%PDF-") and name.lower().endswith(".pdf"):
        return "application/pdf"
    extension = name.rsplit(".", 1)[-1].lower()
    documents = {
        "docx": (
            "word/document.xml",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ),
        "pptx": (
            "ppt/presentation.xml",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ),
    }
    if extension in documents:
        required, mime = documents[extension]
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                entries = archive.infolist()
                names = {item.filename.lower() for item in entries}
                if (
                    required in names
                    and "[content_types].xml" in names
                    and len(entries) <= 1000
                    and sum(item.file_size for item in entries) <= 30 * 1024 * 1024
                    and not any(
                        "vbaproject" in name
                        or "/embeddings/" in name
                        or "/activex/" in name
                        for name in names
                    )
                ):
                    return mime
        except (ValueError, zipfile.BadZipFile):
            pass
    if extension in {"txt", "csv", "md"}:
        try:
            decoded = data.decode("utf-8")
            if all(
                ord(character) >= 32 or character in "\r\n\t" for character in decoded
            ):
                return "text/plain"
        except UnicodeDecodeError:
            pass
    fail("Use a PNG, JPEG, WebP, PDF, DOCX, PPTX, TXT, CSV or Markdown file", 415)


@router.post("/conversations/{exchange}/attachments", status_code=201)
async def upload(exchange: str, request: Request, owner: str = Depends(current)):
    filename = (
        request.query_params.get("filename", "").replace("\\", "/").split("/")[-1]
    )
    if (
        not filename
        or len(filename) > 150
        or any(ord(character) < 32 for character in filename)
    ):
        fail("Invalid file name", 422)
    with transaction(actor=owner) as db:
        conversation(db, exchange, owner)
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_FILE:
            fail("Files must be 5 MB or smaller", 413)
        data.extend(chunk)
    if not data:
        fail("Choose a nonempty file", 422)
    mime = file_type(data, filename)
    with transaction(True, actor=owner) as db:
        conversation(db, exchange, owner, True)
        message = uid()
        db.run(
            "INSERT INTO messages VALUES (?,?,?,?,?)",
            message,
            exchange,
            owner,
            "",
            now(),
        )
        db.run(
            """INSERT INTO message_extras
            (message_id,exchange_id,filename,mime,file_size,payload) VALUES (?,?,?,?,?,?)""",
            message,
            exchange,
            filename,
            mime,
            len(data),
            bytes(data),
        )
    return {"id": message}


@router.get("/conversations/{exchange}/attachments/{message}")
def attachment(
    exchange: str, message: str, preview: bool = False, owner: str = Depends(current)
):
    with transaction(actor=owner) as db:
        conversation(db, exchange, owner)
        record = db.one(
            "SELECT * FROM message_extras WHERE exchange_id=? AND message_id=?",
            exchange,
            message,
        )
        if not record or not record["filename"]:
            fail("Attachment not found", 404)
    inline = preview and record["mime"].startswith("image/")
    return Response(
        bytes(record["payload"]),
        media_type=record["mime"] if inline else "application/octet-stream",
        headers={
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": ("inline" if inline else "attachment")
            + "; filename*=UTF-8''"
            + quote(record["filename"]),
        },
    )


@router.get("/conversations/{exchange}/ice")
def ice(exchange: str, owner: str = Depends(current)):
    with transaction(actor=owner) as db:
        row = conversation(db, exchange, owner)
        require_contact(db, owner, other_member(row, owner))
        if row["status"] != "accepted" or not db.one(
            "SELECT id FROM calls WHERE exchange_id=? AND status='active'", exchange
        ):
            fail("ICE settings are available during an active call")
    servers = [{"urls": STUN_URLS}] if STUN_URLS else []
    if TURN_URLS:
        username = f"{int(time.time()) + 900}:{owner}"
        credential = base64.b64encode(
            hmac.new(TURN_SECRET.encode(), username.encode(), hashlib.sha1).digest()
        ).decode()
        servers.append(
            {"urls": TURN_URLS, "username": username, "credential": credential}
        )
    return servers


@router.post("/conversations/{exchange}/calls", status_code=201)
def call_start(exchange: str, data: CallStart, owner: str = Depends(current)):
    with transaction(True, actor=owner) as db:
        conversation(db, exchange, owner, True)
        cutoff = (datetime.now(timezone.utc) - timedelta(seconds=45)).isoformat()
        db.run(
            "UPDATE calls SET status='missed', ended_at=? WHERE exchange_id=? AND status='ringing' AND created_at<?",
            now(),
            exchange,
            cutoff,
        )
        if db.one(
            "SELECT id FROM calls WHERE exchange_id=? AND status IN ('ringing','active')",
            exchange,
        ):
            fail("A call is already in progress")
        id_ = uid()
        db.run(
            """INSERT INTO calls (id,exchange_id,caller,kind,status,created_at) VALUES (?,?,?,?,'ringing',?)""",
            id_,
            exchange,
            owner,
            data.kind,
            now(),
        )
    return {"id": id_}


@router.post("/conversations/{exchange}/calls/{call}/state/{action}")
def call_state(exchange: str, call: str, action: str, owner: str = Depends(current)):
    with transaction(True, actor=owner) as db:
        row = participant(db, exchange, owner, True)
        old = db.one("SELECT * FROM calls WHERE id=? AND exchange_id=?", call, exchange)
        if not old:
            fail("Call not found", 404)
        status = call_view(old)["status"]
        caller = old["caller"] == owner
        if status == "ringing" and not caller and action in {"accept", "reject"}:
            if action == "accept":
                require_contact(db, owner, other_member(row, owner))
                if row["status"] != "accepted":
                    fail("The exchange has ended")
            new = "active" if action == "accept" else "rejected"
        elif status == "ringing" and caller and action == "cancel":
            new = "cancelled"
        elif status == "active" and action == "end":
            new = "ended"
        else:
            fail("This call action is unavailable")
        db.run(
            "UPDATE calls SET status=?, connected_at=coalesce(?,connected_at), ended_at=? WHERE id=?",
            new,
            now() if new == "active" else None,
            None if new == "active" else now(),
            call,
        )
    return {"ok": True}


@router.get("/conversations/{exchange}/calls/{call}/signals")
def read_signals(exchange: str, call: str, owner: str = Depends(current)):
    with transaction(actor=owner) as db:
        conversation(db, exchange, owner)
        return db.all(
            """SELECT id,kind,payload FROM call_signals
            WHERE exchange_id=? AND call_id=? AND sender<>? ORDER BY created_at,id LIMIT 180""",
            exchange,
            call,
            owner,
        )


@router.post("/conversations/{exchange}/calls/{call}/signals", status_code=201)
def send_signal(exchange: str, call: str, data: Signal, owner: str = Depends(current)):
    try:
        payload = json.loads(data.payload)
        if not isinstance(payload, dict):
            raise ValueError
        if data.kind == "ice":
            if not isinstance(payload.get("candidate"), str):
                raise ValueError
        elif payload.get("type") != data.kind or not isinstance(
            payload.get("sdp"), str
        ):
            raise ValueError
    except ValueError:
        fail("Invalid call signal", 422)
    with transaction(True, actor=owner) as db:
        conversation(db, exchange, owner, True)
        active = db.one(
            "SELECT * FROM calls WHERE id=? AND exchange_id=? AND status='active'",
            call,
            exchange,
        )
        if not active:
            fail("The call is no longer active")
        if (data.kind == "offer" and active["caller"] != owner) or (
            data.kind == "answer" and active["caller"] == owner
        ):
            fail("Invalid call signal direction", 403)
        total = db.one(
            "SELECT count(*) AS n FROM call_signals WHERE call_id=? AND sender=?",
            call,
            owner,
        )
        if total["n"] >= 150:
            fail("Too many call signals", 429)
        db.run(
            "INSERT INTO call_signals VALUES (?,?,?,?,?,?,?)",
            uid(),
            call,
            exchange,
            owner,
            data.kind,
            data.payload,
            now(),
        )
    return {"ok": True}
