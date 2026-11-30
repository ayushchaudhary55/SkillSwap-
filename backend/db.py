import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

MODE = os.getenv("SKILLSWAP_MODE", "demo")
URL = os.getenv("SUPABASE_URL", "").rstrip("/")
KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY", "")
DSN = os.getenv("DATABASE_URL", "")
DEMO_DB = os.getenv("DEMO_DB", "skillswap.db")
if MODE not in {"demo", "live"}:
    raise RuntimeError("SKILLSWAP_MODE must be demo or live")
if MODE == "live" and not (URL.startswith("https://") and KEY and DSN):
    raise RuntimeError(
        "Live mode requires HTTPS Supabase URL, publishable key and database URL"
    )


class Database:
    def __init__(self, connection):
        self.connection = connection

    def run(self, query, *params):
        if MODE == "live":
            query = query.replace("?", "%s")
        return self.connection.execute(query, params)

    def one(self, query, *params):
        row = self.run(query, *params).fetchone()
        return dict(row) if row else None

    def all(self, query, *params):
        return [dict(row) for row in self.run(query, *params).fetchall()]

    def lock(self, profile_ids):
        # A stable lock order serializes reservations against a shared wallet.
        if MODE == "live":
            for profile_id in sorted(set(profile_ids)):
                self.run(
                    "SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", profile_id
                )


@contextmanager
def transaction(write=False, actor=None):
    if MODE == "live":
        connection = psycopg.connect(DSN, row_factory=dict_row, prepare_threshold=None)
    else:
        connection = sqlite3.connect(DEMO_DB, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
    try:
        if MODE == "live":
            if not write:
                connection.execute(
                    "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"
                )
            connection.execute("SET LOCAL search_path TO skillswap, pg_catalog")
            connection.execute(
                "SELECT set_config('skillswap.actor', %s, true)", (actor or "",)
            )
        else:
            connection.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield Database(connection)
        connection.commit()
    except BaseException:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_demo():
    if MODE != "demo":
        return
    with transaction(True) as db:
        migrations = Path(__file__).parent / "migrations"
        schema = (migrations / "schema.sql").read_text() + (
            migrations / "community.sql"
        ).read_text()
        for statement in schema.split(";"):
            if statement.strip():
                db.run(statement)
        db.run("""CREATE TABLE IF NOT EXISTS accounts (
            id text PRIMARY KEY, email text UNIQUE NOT NULL, salt text NOT NULL, digest text NOT NULL)""")
        db.run("""CREATE TABLE IF NOT EXISTS tokens (
            digest text PRIMARY KEY, owner text NOT NULL REFERENCES accounts(id), expires integer NOT NULL)""")
        from seed import seed

        seed(db)
        db.run("""INSERT INTO conversations (exchange_id,created_at)
            SELECT id,'2026-11-30T00:00:00+00:00' FROM exchanges
            WHERE status IN ('accepted','completed') OR EXISTS (SELECT 1 FROM messages WHERE exchange_id=exchanges.id)
            ON CONFLICT DO NOTHING""")
