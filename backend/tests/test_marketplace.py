import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

import auth
import db
from domain import match
from main import app


@pytest.fixture
def client(monkeypatch, tmp_path):
    postgres = os.getenv("TEST_DATABASE_URL")
    if postgres:
        from psycopg.conninfo import conninfo_to_dict

        admin_url = os.environ["TEST_ADMIN_DATABASE_URL"]
        for url in (postgres, admin_url):
            config = conninfo_to_dict(url)
            if config.get("host") not in {"127.0.0.1", "localhost", "::1"} or config.get("dbname") != "skillswap_test":
                pytest.fail("PostgreSQL tests require a disposable local database named skillswap_test")
        # Auth transport is stubbed here. All profiles and workflows use PostgreSQL.
        from db import psycopg
        import domain

        with psycopg.connect(admin_url, autocommit=True) as connection:
            connection.execute("TRUNCATE skillswap.profiles CASCADE")
        for module in (db, auth, domain):
            monkeypatch.setattr(module, "MODE", "live")
        monkeypatch.setattr(db, "DSN", postgres)
        users = {}
        with ThreadPoolExecutor(max_workers=1) as executor:
            def fake_supabase(method, path, body=None, token=None):
                from fastapi import HTTPException

                if path == "logout?scope=local":
                    return None
                if path == "user":
                    for account in users.values():
                        if account["id"] == token:
                            return {"id": token}
                    raise HTTPException(401, "Invalid token")
                if path == "signup":
                    from uuid import uuid4

                    if body["email"] in users:
                        raise HTTPException(409, "An account already exists")
                    users[body["email"]] = {"id": str(uuid4()), "password": body["password"]}
                candidate = users.get(body["email"])
                if not candidate or candidate["password"] != body["password"]:
                    raise HTTPException(401, "Invalid credentials")
                return {"access_token": candidate["id"]}

            monkeypatch.setattr(auth, "supabase", lambda *args, **kwargs: executor.submit(fake_supabase, *args, **kwargs).result())
            with TestClient(app) as test_client:
                yield test_client
    else:
        monkeypatch.setattr(db, "DEMO_DB", str(tmp_path / "test.db"))
        with TestClient(app) as test_client:
            yield test_client


def register(client, name, skill=None, wants=()):
    credentials = {"email": name.lower() + "@example.org", "password": " PracticeStrong26! "}
    result = client.post("/auth/register", json=credentials)
    assert result.status_code == 201, result.text
    token = result.json()["access_token"]
    headers = {"Authorization": "Bearer " + token}
    user = client.get("/me", headers=headers).json()
    assert user["profile"] is None
    if skill:
        profile = {
            "name": name, "bio": "I like hands-on lessons.", "availability": "Weekends UTC",
            "offers": [{"name": skill, "category": "Technology", "level": "Advanced"}], "wants": list(wants),
        }
        assert client.put("/me", headers=headers, json=profile).status_code == 200
        assert client.put("/me", headers=headers, json=profile).status_code == 200
    return user["id"], headers


def request(client, sender, recipient, skill, minutes=60, mode="credit", return_skill=""):
    response = client.post("/exchanges", headers=sender, json={
        "recipient": recipient, "mode": mode, "skill": skill, "minutes": minutes, "return_skill": return_skill,
    })
    assert response.status_code == 201, response.text
    return "/exchanges/" + response.json()["id"]


def wallet(client, headers):
    return client.get("/dashboard", headers=headers).json()["wallet"]


@pytest.mark.parametrize("email,password", [("invalid", "PracticeStrong26!"), ("valid@example.org", "short")])
def test_registration_validation(client, email, password):
    response = client.post("/auth/register", json={"email": email, "password": password})
    assert response.status_code == 422
    assert password not in response.text
    assert all("input" not in item for item in response.json()["detail"])


def test_registration_login_and_single_welcome(client):
    _, headers = register(client, "Casey", "Python")
    data = {"email": "casey@example.org", "password": " PracticeStrong26! "}
    assert client.post("/auth/register", json=data).status_code == 409
    assert client.post("/auth/login", json=data).status_code == 200
    assert client.post("/auth/login", json={**data, "password": data["password"].strip()}).status_code == 401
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
    assert result == {"learn": ["Figma"], "teach": ["Python"] if score == 2 else [], "score": score}
    assert match({"wants": [], "offers": []}, candidate)["score"] == 0


def test_discovery_filters_and_reasons(client):
    _, learner = register(client, "Learner", "Python", ["Figma"])
    teacher, _ = register(client, "Teacher", "Figma", ["Python"])
    results = client.get("/discover?q=figma&category=Technology&matches=true", headers=learner).json()
    assert [(card["id"], card["match"]["score"]) for card in results] == [(teacher, 2)]
    assert client.get("/discover?q=figma&category=Languages", headers=learner).json() == []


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
    assert client.post(path + "/messages", headers=learner, json={"body": "See you there!"}).status_code == 201
    assert client.get(path + "/messages", headers=outsider).status_code == 404
    assert client.get(path + "/messages", headers=teacher).json()[0]["body"] == "See you there!"
    assert not any(e["id"] == path.split("/")[-1] for e in client.get("/dashboard", headers=outsider).json()["exchanges"])
    review = {"rating": 5, "body": "A hands-on lesson."}
    assert client.post(path + "/reviews", headers=learner, json=review).status_code == 409

    starts_at = Clock.now(timezone.utc) + timedelta(minutes=5)
    assert client.post(path + "/session", headers=learner, json={"starts_at": starts_at.isoformat()}).status_code == 200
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
    assert client.post(path + "/reviews", headers=learner, json=review).status_code == 201
    assert client.post(path + "/reviews", headers=learner, json=review).status_code == 409
    assert client.get(f"/profiles/{teacher_id}/reviews").json() == [{**review, "author": "Learner"}]

    if os.getenv("TEST_DATABASE_URL"):
        exchange_id = path.split("/")[-1]
        with db.transaction(actor=outsider_id) as direct:
            assert direct.one("SELECT id FROM exchanges WHERE id=?", exchange_id) is None
            assert not direct.all("SELECT * FROM messages WHERE exchange_id=?", exchange_id)
            assert not direct.all("SELECT * FROM sessions WHERE exchange_id=?", exchange_id)
            assert not direct.all("SELECT * FROM ledger WHERE owner=?", learner_id)
            assert not direct.one("SELECT has_table_privilege('skillswap.ledger','UPDATE') AS allowed")["allowed"]
            assert not direct.one("SELECT has_table_privilege('skillswap.ledger','DELETE') AS allowed")["allowed"]


def test_concurrent_credit_reservations_and_releases(client):
    _, learner = register(client, "Learner", "Python")
    teacher_id, teacher = register(client, "Teacher", "Figma")
    other_id, other = register(client, "Other", "Photography")
    paths = [request(client, learner, teacher_id, "Figma"), request(client, learner, other_id, "Photography")]

    def accept(pair):
        path, headers = pair
        return client.post(path + "/state/accept", headers=headers).status_code

    with ThreadPoolExecutor(max_workers=2) as executor:
        statuses = list(executor.map(accept, zip(paths, (teacher, other))))
    assert sorted(statuses) == [200, 409]
    assert wallet(client, learner) == {"available": 0, "reserved": 60}
    active, waiting = (paths if statuses[0] == 200 else paths[::-1])
    assert client.post(active + "/state/cancel", headers=learner).status_code == 200
    assert client.post(active + "/state/cancel", headers=learner).status_code == 409
    assert wallet(client, learner) == {"available": 60, "reserved": 0}
    assert client.post(waiting + "/state/cancel", headers=learner).status_code == 200


def test_mutual_decline_and_validation(client):
    _, learner = register(client, "Learner", "Python")
    teacher_id, teacher = register(client, "Teacher", "Figma")
    invalid = {"recipient": teacher_id, "mode": "mutual", "skill": "Figma", "minutes": 45, "return_skill": "Spanish"}
    assert client.post("/exchanges", headers=learner, json=invalid).status_code == 422
    path = request(client, learner, teacher_id, "Figma", 30, mode="mutual", return_skill="Python")
    assert client.post(path + "/state/decline", headers=teacher).status_code == 200
    assert client.post(path + "/state/accept", headers=teacher).status_code == 409
    path = request(client, learner, teacher_id, "Figma", 30, mode="mutual", return_skill="Python")
    assert client.post(path + "/state/accept", headers=teacher).status_code == 200
    assert wallet(client, learner) == wallet(client, teacher) == {"available": 60, "reserved": 0}
