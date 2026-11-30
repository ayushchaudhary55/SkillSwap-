import json
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi import HTTPException

from db import MODE


def uid():
    return str(uuid4())


def now():
    return datetime.now(timezone.utc).isoformat()


def fail(message, status=409):
    raise HTTPException(status, message)


def entry(db, owner, exchange_id, kind, available, reserved):
    db.run(
        "INSERT INTO ledger VALUES (?, ?, ?, ?, ?, ?, ?)",
        uid(),
        owner,
        exchange_id,
        kind,
        available,
        reserved,
        now(),
    )


def wallet(db, owner):
    return db.one(
        """SELECT coalesce(sum(available),0) AS available, coalesce(sum(reserved),0) AS reserved
           FROM ledger WHERE owner = ?""",
        owner,
    )


def save_profile(db, owner, profile):
    created = db.run(
        """INSERT INTO profiles VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO NOTHING""",
        owner,
        profile.name,
        profile.bio,
        profile.availability,
        json.dumps([skill.model_dump() for skill in profile.offers]),
        json.dumps(profile.wants),
    ).rowcount
    if created:
        entry(db, owner, None, "welcome", 60, 0)
    else:
        db.run(
            "UPDATE profiles SET name=?, bio=?, availability=?, offers=?, wants=? WHERE id=?",
            profile.name,
            profile.bio,
            profile.availability,
            json.dumps([skill.model_dump() for skill in profile.offers]),
            json.dumps(profile.wants),
            owner,
        )


def profile_view(row):
    return {
        **row,
        "offers": json.loads(row["offers"]),
        "wants": json.loads(row["wants"]),
    }


def match(viewer, candidate):
    wanted = {item.casefold() for item in viewer["wants"]}
    candidate_wanted = {item.casefold() for item in candidate["wants"]}
    learn = [
        skill["name"]
        for skill in candidate["offers"]
        if skill["name"].casefold() in wanted
    ]
    teach = [
        skill["name"]
        for skill in viewer["offers"]
        if skill["name"].casefold() in candidate_wanted
    ]
    return {
        "learn": learn,
        "teach": teach,
        "score": 2 if learn and teach else int(bool(learn or teach)),
    }


def participant(db, exchange_id, actor, write=False):
    exchange = db.one("SELECT * FROM exchanges WHERE id=?", exchange_id)
    if not exchange or actor not in (exchange["sender"], exchange["recipient"]):
        fail("Exchange not found", 404)
    if write:
        db.lock([exchange["sender"], exchange["recipient"]])
        exchange = db.one("SELECT * FROM exchanges WHERE id=?", exchange_id)
    return exchange


def create_exchange(db, sender, request):
    if sender == request.recipient:
        fail("Choose another member", 422)
    people = []
    for person in (sender, request.recipient):
        row = db.one("SELECT * FROM profiles WHERE id=?", person)
        if not row:
            fail("Both members need a profile", 404)
        people.append(profile_view(row))
    source, target = people
    if request.skill.casefold() not in {s["name"].casefold() for s in target["offers"]}:
        fail("Choose a skill this member offers", 422)
    if request.mode == "mutual" and request.return_skill.casefold() not in {
        s["name"].casefold() for s in source["offers"]
    }:
        fail("Choose a skill you offer in return", 422)
    id_ = uid()
    db.run(
        "INSERT INTO exchanges VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')",
        id_,
        sender,
        request.recipient,
        request.mode,
        request.skill,
        request.return_skill if request.mode == "mutual" else "",
        request.minutes,
    )
    return id_


def transition(db, exchange_id, actor, action):
    row = participant(db, exchange_id, actor, True)
    state, sender, recipient = row["status"], row["sender"], row["recipient"]
    minutes = row["minutes"]
    credit = row["mode"] == "credit"
    if state == "pending" and actor == recipient and action in {"accept", "decline"}:
        next_state = {"accept": "accepted", "decline": "declined"}[action]
        if action == "accept" and credit:
            sufficient = (
                db.one("SELECT can_reserve(?) AS allowed", exchange_id)["allowed"]
                if MODE == "live"
                else wallet(db, sender)["available"] >= minutes
            )
            if not sufficient:
                fail("The learner has insufficient available credit")
            entry(db, sender, exchange_id, "reserve", -minutes, minutes)
    elif action == "cancel" and (
        state == "accepted" or (state == "pending" and actor == sender)
    ):
        next_state = "cancelled"
        if state == "accepted" and credit:
            entry(db, sender, exchange_id, "release", minutes, -minutes)
        db.run(
            "UPDATE sessions SET status='cancelled' WHERE exchange_id=?", exchange_id
        )
    else:
        fail("This action is unavailable for the current exchange")
    db.run("UPDATE exchanges SET status=? WHERE id=?", next_state, exchange_id)


def session_action(db, exchange_id, actor, action, starts_at=None):
    row = participant(db, exchange_id, actor, True)
    if row["status"] != "accepted":
        fail("The exchange must be accepted")
    session = db.one("SELECT * FROM sessions WHERE exchange_id=?", exchange_id)
    if action == "propose" and (
        not session
        or (
            session["status"] in {"proposed", "cancelled", "confirmed"}
            and not session["sender_done"]
            and not session["recipient_done"]
        )
    ):
        if starts_at <= datetime.now(timezone.utc):
            fail("Choose a future session time", 422)
        db.run(
            """INSERT INTO sessions (exchange_id, proposer, starts_at, status) VALUES (?,?,?,'proposed')
               ON CONFLICT(exchange_id) DO UPDATE SET proposer=excluded.proposer, starts_at=excluded.starts_at,
                   status='proposed', sender_done=0, recipient_done=0""",
            exchange_id,
            actor,
            starts_at.astimezone(timezone.utc).isoformat(),
        )
        return
    if not session:
        fail("Propose a session first")
    if action == "cancel" and session["status"] in {"proposed", "confirmed"}:
        if session["sender_done"] or session["recipient_done"]:
            fail("Completion has already been reported")
        db.run(
            "UPDATE sessions SET status='cancelled' WHERE exchange_id=?", exchange_id
        )
        return
    start = datetime.fromisoformat(session["starts_at"])
    if (
        action == "confirm"
        and session["status"] == "proposed"
        and session["proposer"] != actor
    ):
        if start <= datetime.now(timezone.utc):
            fail("The proposed time has passed")
        db.run(
            "UPDATE sessions SET status='confirmed' WHERE exchange_id=?", exchange_id
        )
        return
    if action == "complete" and session["status"] == "confirmed":
        duration = row["minutes"] * (2 if row["mode"] == "mutual" else 1)
        if start + timedelta(minutes=duration) > datetime.now(timezone.utc):
            fail("Completion opens after the scheduled session ends")
        if row["sender"] == actor:
            db.run("UPDATE sessions SET sender_done=1 WHERE exchange_id=?", exchange_id)
            other_done = session["recipient_done"]
        else:
            db.run(
                "UPDATE sessions SET recipient_done=1 WHERE exchange_id=?", exchange_id
            )
            other_done = session["sender_done"]
        if other_done:
            if row["mode"] == "credit":
                entry(db, row["sender"], exchange_id, "spend", 0, -row["minutes"])
                entry(db, row["recipient"], exchange_id, "earn", row["minutes"], 0)
            db.run(
                "UPDATE sessions SET status='completed' WHERE exchange_id=?",
                exchange_id,
            )
            db.run("UPDATE exchanges SET status='completed' WHERE id=?", exchange_id)
        return
    fail("This action is unavailable for the current session")
