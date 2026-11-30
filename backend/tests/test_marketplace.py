import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

import auth
import db
from domain import match
from main import app, attempts


@pytest.fixture
def client(monkeypatch, tmp_path):
    import community

    attempts.clear()
    postgres = os.getenv("TEST_DATABASE_URL")
    if postgres:
        from psycopg.conninfo import conninfo_to_dict

        admin_url = os.environ["TEST_ADMIN_DATABASE_URL"]
        for url in (postgres, admin_url):
            config = conninfo_to_dict(url)
            if (
                config.get("host") not in {"127.0.0.1", "localhost", "::1"}
                or config.get("dbname") != "skillswap_test"
            ):
                pytest.fail(
                    "PostgreSQL tests require a disposable local database named skillswap_test"
                )
        # Auth transport is stubbed here. All profiles and workflows use PostgreSQL.
        from db import psycopg
        import domain

        with psycopg.connect(admin_url, autocommit=True) as connection:
            connection.execute("TRUNCATE skillswap.profiles CASCADE")
        for module in (db, auth, domain, community):
            monkeypatch.setattr(module, "MODE", "live")
        monkeypatch.setattr(db, "DSN", postgres)
        users = set()

        def fake_supabase(method, path, body=None, token=None):
            from fastapi import HTTPException

            if path == "logout?scope=local":
                return None
            if path == "user" and token in users:
                return {"id": token}
            raise HTTPException(401, "Invalid token")

        monkeypatch.setattr(auth, "supabase", fake_supabase)
        with TestClient(app) as test_client:
            test_client.verified_users = users
            yield test_client
    else:
        monkeypatch.setattr(db, "DEMO_DB", str(tmp_path / "test.db"))
        with TestClient(app) as test_client:
            yield test_client


def register(client, name, skill=None, wants=()):
    account = str(uuid4())
    if os.getenv("TEST_DATABASE_URL"):
        client.verified_users.add(account)
        token = account
    else:
        with db.transaction(True) as connection:
            auth.seed_demo_identity(connection, account)
            token = auth.issue_demo_session(connection, account)["access_token"]
    headers = {"Authorization": "Bearer " + token}
    user = client.get("/me", headers=headers).json()
    assert user["profile"] is None
    if skill:
        profile = {
            "name": name,
            "bio": "I like hands-on lessons.",
            "availability": "Weekends UTC",
            "offers": [{"name": skill, "category": "Technology", "level": "Advanced"}],
            "wants": list(wants),
        }
        assert client.put("/me", headers=headers, json=profile).status_code == 200
        assert client.put("/me", headers=headers, json=profile).status_code == 200
    return user["id"], headers


def request(
    client, sender, recipient, skill, minutes=60, mode="credit", return_skill=""
):
    response = client.post(
        "/exchanges",
        headers=sender,
        json={
            "recipient": recipient,
            "mode": mode,
            "skill": skill,
            "minutes": minutes,
            "return_skill": return_skill,
        },
    )
    assert response.status_code == 201, response.text
    return "/exchanges/" + response.json()["id"]


def wallet(client, headers):
    return client.get("/dashboard", headers=headers).json()["wallet"]


@pytest.mark.parametrize("phone,code", [("123", "123456"), ("+919876543210", "secret")])
def test_auth_validation_does_not_echo_inputs(client, phone, code):
    response = client.post("/auth/phone/verify", json={"phone": phone, "token": code})
    assert response.status_code == 422
    assert code not in response.text
    assert all("input" not in item for item in response.json()["detail"])


def test_first_profile_single_welcome_and_logout(client):
    _, headers = register(client, "Casey", "Python")
    assert client.post("/auth/register", json={}).status_code == 404
    assert client.post("/auth/login", json={}).status_code == 404
    assert wallet(client, headers) == {"available": 60, "reserved": 0}
    assert client.get("/dashboard").status_code == 401
    assert client.post("/auth/logout", headers=headers).status_code == 200
    if not os.getenv("TEST_DATABASE_URL"):
        assert client.get("/dashboard", headers=headers).status_code == 401


@pytest.mark.parametrize("wants,score", [(["pYtHon"], 2), (["Guitar"], 1), ([], 1)])
def test_matching(wants, score):
    viewer = {"wants": ["FIGMA"], "offers": [{"name": "Python"}]}
    candidate = {"wants": wants, "offers": [{"name": "Figma"}]}
    result = match(viewer, candidate)
    assert result == {
        "learn": ["Figma"],
        "teach": ["Python"] if score == 2 else [],
        "score": score,
    }
    assert match({"wants": [], "offers": []}, candidate)["score"] == 0


def test_discovery_filters_and_reasons(client):
    _, learner = register(client, "Learner", "Python", ["Figma"])
    teacher, _ = register(client, "Teacher", "Figma", ["Python"])
    results = client.get(
        "/discover?q=figma&category=Technology&matches=true", headers=learner
    ).json()
    assert [(card["id"], card["match"]["score"]) for card in results] == [(teacher, 2)]
    assert (
        client.get("/discover?q=figma&category=Languages", headers=learner).json() == []
    )


def test_credit_completion_messages_reviews_and_privacy(client, monkeypatch):
    import domain

    real_datetime = datetime

    class Clock(real_datetime):
        stamp = real_datetime.now(timezone.utc)

        @classmethod
        def now(cls, tz=None):
            return cls.stamp.astimezone(tz) if tz else cls.stamp.replace(tzinfo=None)

    monkeypatch.setattr(domain, "datetime", Clock)
    learner_id, learner = register(client, "Learner", "Python")
    teacher_id, teacher = register(client, "Teacher", "Figma")
    outsider_id, outsider = register(client, "Outsider", "Guitar")
    path = request(client, learner, teacher_id, "Figma", 30)
    assert client.post(path + "/state/accept", headers=learner).status_code == 409
    assert client.post(path + "/state/accept", headers=outsider).status_code == 404
    assert client.get(path + "/messages", headers=learner).status_code == 409
    assert client.post(path + "/state/accept", headers=teacher).status_code == 200
    assert wallet(client, learner) == {"available": 30, "reserved": 30}
    assert client.post(path + "/state/accept", headers=teacher).status_code == 409
    assert (
        client.post(
            path + "/messages", headers=learner, json={"body": "See you there!"}
        ).status_code
        == 201
    )
    assert client.get(path + "/messages", headers=outsider).status_code == 404
    assert (
        client.get(path + "/messages", headers=teacher).json()[0]["body"]
        == "See you there!"
    )
    assert not any(
        e["id"] == path.split("/")[-1]
        for e in client.get("/dashboard", headers=outsider).json()["exchanges"]
    )
    review = {"rating": 5, "body": "A hands-on lesson."}
    scored_review = {**review, "teaching": 5, "communication": 4, "reliability": 5}
    assert (
        client.post(path + "/reviews", headers=learner, json=review).status_code == 409
    )

    starts_at = Clock.now(timezone.utc) + timedelta(minutes=5)
    assert (
        client.post(
            path + "/session",
            headers=learner,
            json={"starts_at": starts_at.isoformat()},
        ).status_code
        == 200
    )
    assert client.post(path + "/session/confirm", headers=learner).status_code == 409
    assert client.post(path + "/session/confirm", headers=teacher).status_code == 200
    assert client.post(path + "/session/complete", headers=teacher).status_code == 409
    Clock.stamp = starts_at + timedelta(minutes=31)
    assert client.post(path + "/session/complete", headers=teacher).status_code == 200
    assert wallet(client, teacher) == {"available": 60, "reserved": 0}
    assert client.post(path + "/session/complete", headers=learner).status_code == 200
    assert client.post(path + "/session/complete", headers=learner).status_code == 409
    assert wallet(client, learner) == {"available": 30, "reserved": 0}
    assert wallet(client, teacher) == {"available": 90, "reserved": 0}
    assert (
        client.post(path + "/reviews", headers=learner, json=scored_review).status_code
        == 201
    )
    assert (
        client.post(path + "/reviews", headers=learner, json=review).status_code == 409
    )
    assert client.get(f"/profiles/{teacher_id}/reviews", headers=learner).json() == [
        {**review, "author": "Learner"}
    ]

    details = client.get(f"/people/{teacher_id}", headers=learner).json()
    assert details["stats"]["average"] == 5 and details["stats"]["completed"] == 1
    assert details["reviews"][0]["communication"] == 4
    assert (
        client.post(
            "/reports",
            headers=outsider,
            json={
                "target": learner_id,
                "exchange_id": path.rsplit("/", 1)[-1],
                "reason": "Review requires moderation",
            },
        ).status_code
        == 201
    )

    if os.getenv("TEST_DATABASE_URL"):
        exchange_id = path.split("/")[-1]
        with db.transaction(actor=outsider_id) as direct:
            assert (
                direct.one("SELECT id FROM exchanges WHERE id=?", exchange_id) is None
            )
            assert not direct.all(
                "SELECT * FROM messages WHERE exchange_id=?", exchange_id
            )
            assert not direct.all(
                "SELECT * FROM sessions WHERE exchange_id=?", exchange_id
            )
            assert not direct.all("SELECT * FROM ledger WHERE owner=?", learner_id)
            assert not direct.one(
                "SELECT has_table_privilege('skillswap.ledger','UPDATE') AS allowed"
            )["allowed"]
            assert not direct.one(
                "SELECT has_table_privilege('skillswap.ledger','DELETE') AS allowed"
            )["allowed"]


def test_concurrent_credit_reservations_and_releases(client):
    _, learner = register(client, "Learner", "Python")
    teacher_id, teacher = register(client, "Teacher", "Figma")
    other_id, other = register(client, "Other", "Photography")
    paths = [
        request(client, learner, teacher_id, "Figma"),
        request(client, learner, other_id, "Photography"),
    ]

    def accept(pair):
        path, headers = pair
        return client.post(path + "/state/accept", headers=headers).status_code

    with ThreadPoolExecutor(max_workers=2) as executor:
        statuses = list(executor.map(accept, zip(paths, (teacher, other))))
    assert sorted(statuses) == [200, 409]
    assert wallet(client, learner) == {"available": 0, "reserved": 60}
    active, waiting = paths if statuses[0] == 200 else paths[::-1]
    assert client.post(active + "/state/cancel", headers=learner).status_code == 200
    assert client.post(active + "/state/cancel", headers=learner).status_code == 409
    assert wallet(client, learner) == {"available": 60, "reserved": 0}
    assert client.post(waiting + "/state/cancel", headers=learner).status_code == 200


def test_mutual_decline_and_validation(client):
    _, learner = register(client, "Learner", "Python")
    teacher_id, teacher = register(client, "Teacher", "Figma")
    invalid = {
        "recipient": teacher_id,
        "mode": "mutual",
        "skill": "Figma",
        "minutes": 45,
        "return_skill": "Spanish",
    }
    assert client.post("/exchanges", headers=learner, json=invalid).status_code == 422
    path = request(
        client, learner, teacher_id, "Figma", 30, mode="mutual", return_skill="Python"
    )
    assert client.post(path + "/state/decline", headers=teacher).status_code == 200
    assert client.post(path + "/state/accept", headers=teacher).status_code == 409
    path = request(
        client, learner, teacher_id, "Figma", 30, mode="mutual", return_skill="Python"
    )
    assert client.post(path + "/state/accept", headers=teacher).status_code == 200
    assert (
        wallet(client, learner)
        == wallet(client, teacher)
        == {"available": 60, "reserved": 0}
    )


def test_v2_provider_contract_and_disabled_demo(client, monkeypatch):
    from unittest.mock import Mock

    monkeypatch.setattr(auth, "MODE", "live")
    monkeypatch.setattr(auth, "GOOGLE", True)
    monkeypatch.setattr(auth, "APPLE", True)
    monkeypatch.setattr(auth, "PHONE", True)
    monkeypatch.setattr(auth, "URL", "https://project.example.org")
    provider = Mock(
        return_value={"access_token": "stub-access", "refresh_token": "stub-refresh"}
    )
    monkeypatch.setattr(auth, "supabase", provider)
    for name in ("google", "apple"):
        result = client.get(f"/auth/oauth/{name}", params={"challenge": "a" * 43})
        assert result.status_code == 200
        assert f"provider={name}" in result.json()["url"]
        assert "code_challenge_method=s256" in result.json()["url"]
    assert (
        client.post(
            "/auth/callback", json={"code": "code", "verifier": "a" * 43}
        ).json()["refresh_token"]
        == "stub-refresh"
    )
    provider.assert_called_with(
        "POST",
        "token?grant_type=pkce",
        {"auth_code": "code", "code_verifier": "a" * 43},
    )
    assert client.post("/auth/phone", json={"phone": "123"}).status_code == 422
    phone = "+919876543210"
    assert client.post("/auth/phone", json={"phone": phone}).status_code == 200
    provider.assert_called_with(
        "POST", "otp", {"phone": phone, "create_user": True, "channel": "sms"}
    )
    assert (
        client.post(
            "/auth/phone/verify", json={"phone": phone, "token": "no"}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/auth/phone/verify", json={"phone": phone, "token": "120450"}
        ).json()["access_token"]
        == "stub-access"
    )
    provider.assert_called_with(
        "POST", "verify", {"phone": phone, "token": "120450", "type": "sms"}
    )
    assert (
        client.post("/auth/refresh", json={"refresh_token": "original"}).json()[
            "refresh_token"
        ]
        == "stub-refresh"
    )
    monkeypatch.setattr(auth, "MANUAL_LINKING", True)

    def link_transport(method, path, body=None, token=None):
        if path == "user":
            return {"id": "person" if token == "original-session" else "unrelated"}
        if path.startswith("user/identities/authorize?"):
            assert token == "original-session" and "skip_http_redirect=true" in path
            return {"url": "https://provider.example.org/authorize"}
        return {"access_token": "returned-session"}

    monkeypatch.setattr(auth, "supabase", link_transport)
    challenge = {"challenge": "a" * 43}
    assert client.get("/auth/link/apple", params=challenge).status_code == 401
    assert (
        client.get(
            "/auth/link/apple",
            params=challenge,
            headers={"Authorization": "Bearer original-session"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/auth/callback",
            json={"code": "code", "verifier": "a" * 43, "expected_user": "person"},
        ).status_code
        == 409
    )
    assert client.post("/auth/demo/alex").status_code == 404
    assert client.get("/people").status_code == 401
    assert client.get("/conversations").status_code == 401


def test_v2_conversation_unread_attachments_calls_and_blocks(client):
    learner_id, learner = register(client, "Learner", "Python", ["Figma"])
    teacher_id, teacher = register(client, "Teacher", "Figma", ["Python"])
    _, outsider = register(client, "Outsider", "Spanish")
    path = request(
        client, learner, teacher_id, "Figma", 30, mode="mutual", return_skill="Python"
    )
    exchange = path.rsplit("/", 1)[-1]
    chat = "/conversations/" + exchange
    assert client.get(chat, headers=teacher).status_code == 404
    assert client.get("/notifications", headers=teacher).json()[0]["kind"] == "request"
    duplicate = {
        "recipient": teacher_id,
        "skill": "Figma",
        "return_skill": "Python",
        "mode": "mutual",
        "minutes": 30,
    }
    assert client.post("/exchanges", headers=learner, json=duplicate).status_code == 409
    assert (
        client.post(path + "/state/accept", headers=teacher).json()["conversation_id"]
        == exchange
    )
    assert client.get("/notifications", headers=learner).json()[0]["kind"] == "accepted"
    future = datetime.now(timezone.utc) + timedelta(days=2)
    proposal = {
        "starts_at": future.isoformat(),
        "topic": "First Figma component",
        "notes": "Bring examples.",
    }
    assert (
        client.post(path + "/session", headers=learner, json=proposal).status_code
        == 200
    )
    assert client.post(path + "/session/confirm", headers=teacher).status_code == 200
    assert client.post(path + "/session/cancel", headers=learner).status_code == 200
    proposal["starts_at"] = (future + timedelta(days=1)).isoformat()
    assert (
        client.post(path + "/session", headers=learner, json=proposal).status_code
        == 200
    )
    assert client.post(path + "/session/confirm", headers=teacher).status_code == 200
    details = next(
        item
        for item in client.get("/dashboard", headers=teacher).json()["exchanges"]
        if item["id"] == exchange
    )
    assert (
        details["topic"] == "First Figma component"
        and details["session_status"] == "confirmed"
    )
    assert client.get(chat, headers=outsider).status_code == 404
    assert (
        client.post(
            path + "/messages", headers=learner, json={"body": "Hello 👋"}
        ).status_code
        == 201
    )
    message = client.get(chat, headers=teacher).json()["messages"][0]
    assert (
        client.post(
            path + "/messages",
            headers=teacher,
            json={"body": "Hi!", "reply_to": message["id"]},
        ).status_code
        == 201
    )
    assert (
        client.get(chat, headers=learner).json()["messages"][-1]["reply_to"]
        == message["id"]
    )
    own_threads = client.get("/conversations", headers=teacher).json()
    assert next(row for row in own_threads if row["id"] == exchange)["unread"] == 1
    assert (
        client.post(
            chat + "/activity",
            headers=teacher,
            json={"message_id": message["id"], "typing": True},
        ).status_code
        == 200
    )
    assert (
        client.get(chat, headers=learner).json()["peer"]["last_read"]
        == message["created_at"]
    )

    assert (
        client.post(
            chat + "/attachments?filename=run.exe", headers=learner, content=b"MZ..."
        ).status_code
        == 415
    )
    upload = client.post(
        chat + "/attachments?filename=lesson.txt",
        headers=learner,
        content=b"Lesson notes",
    )
    assert upload.status_code == 201, upload.text
    download = chat + "/attachments/" + upload.json()["id"]
    assert client.get(download, headers=teacher).content == b"Lesson notes"
    assert client.get(download, headers=outsider).status_code == 404

    calls = chat + "/calls"
    outgoing = client.post(calls, headers=learner, json={"kind": "video"})
    assert outgoing.status_code == 201, outgoing.text
    call = calls + "/" + outgoing.json()["id"]
    assert client.post(call + "/state/accept", headers=learner).status_code == 409
    assert client.post(call + "/state/accept", headers=outsider).status_code == 404
    assert client.post(call + "/state/accept", headers=teacher).status_code == 200
    offer = {"kind": "offer", "payload": '{"type":"offer","sdp":"test fixture"}'}
    assert (
        client.post(call + "/signals", headers=teacher, json=offer).status_code == 403
    )
    assert (
        client.post(call + "/signals", headers=learner, json=offer).status_code == 201
    )
    assert len(client.get(call + "/signals", headers=teacher).json()) == 1
    assert client.get(call + "/signals", headers=outsider).status_code == 404
    assert (
        client.post("/blocks/" + learner_id + "/block", headers=teacher).status_code
        == 200
    )
    assert client.get(chat, headers=teacher).json()["calls"][0]["status"] == "ended"
    assert (
        client.post(calls, headers=learner, json={"kind": "audio"}).status_code == 403
    )
    assert (
        client.post(
            path + "/messages", headers=learner, json={"body": "Blocked message"}
        ).status_code
        == 403
    )
    assert client.get("/people/" + teacher_id, headers=learner).status_code == 404
    assert (
        client.post(
            "/reports",
            headers=learner,
            json={"target": teacher_id, "reason": "Test report"},
        ).status_code
        == 201
    )


def test_v2_profile_filters_and_review_stats(client):
    teacher_id, teacher = register(client, "Teacher", "Figma", ["Python"])
    _, learner = register(client, "Learner", "Python", ["Figma"])
    profile = client.get("/me", headers=teacher).json()["profile"]
    profile = {
        key: profile[key] for key in ("name", "bio", "availability", "offers", "wants")
    }
    profile["details"] = {
        "profession": "Product designer",
        "experience": 5,
        "languages": ["Hindi"],
        "country": "India",
    }
    assert client.put("/me", headers=teacher, json=profile).status_code == 200
    returned = client.get(
        "/people",
        headers=learner,
        params={
            "profession": "design",
            "language": "hindi",
            "experience": 4,
            "matches": True,
        },
    ).json()
    assert len(returned) == 1 and returned[0]["id"] == teacher_id
    assert returned[0]["match"]["score"] == 2
    assert returned[0]["stats"] == {
        "average": None,
        "completed": 0,
        "total": 0,
        "distribution": {str(i): 0 for i in range(1, 6)},
    }
    assert "email" not in returned[0]
