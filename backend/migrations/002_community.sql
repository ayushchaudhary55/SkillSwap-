BEGIN; SET LOCAL search_path TO skillswap, pg_catalog;
CREATE TABLE IF NOT EXISTS profile_details (
 owner text PRIMARY KEY REFERENCES profiles(id), details text NOT NULL, joined_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS request_details (
 exchange_id text PRIMARY KEY REFERENCES exchanges(id), introduction text NOT NULL,
 preferred_time text, created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS conversations (
 exchange_id text PRIMARY KEY REFERENCES exchanges(id), created_at text NOT NULL
);
CREATE TABLE IF NOT EXISTS reading_state (
 exchange_id text REFERENCES conversations(exchange_id), owner text REFERENCES profiles(id),
 last_read text NOT NULL DEFAULT '', seen_at text NOT NULL DEFAULT '', typing_until text NOT NULL DEFAULT '',
 PRIMARY KEY(exchange_id, owner)
);
CREATE TABLE IF NOT EXISTS notifications (
 id text PRIMARY KEY, owner text NOT NULL REFERENCES profiles(id), exchange_id text NOT NULL REFERENCES exchanges(id),
 kind text NOT NULL, created_at text NOT NULL, read_at text
);
CREATE INDEX IF NOT EXISTS notifications_owner_date ON notifications(owner, created_at);
CREATE TABLE IF NOT EXISTS blocks (
 owner text REFERENCES profiles(id), target text REFERENCES profiles(id), created_at text NOT NULL,
 PRIMARY KEY(owner,target), CHECK(owner <> target)
);
CREATE TABLE IF NOT EXISTS reports (
 id text PRIMARY KEY, owner text NOT NULL REFERENCES profiles(id), target text NOT NULL REFERENCES profiles(id),
 exchange_id text REFERENCES exchanges(id), reason text NOT NULL, created_at text NOT NULL, CHECK(owner <> target)
);
CREATE TABLE IF NOT EXISTS review_details (
 exchange_id text NOT NULL, author text NOT NULL, teaching integer NOT NULL CHECK(teaching BETWEEN 1 AND 5),
 communication integer NOT NULL CHECK(communication BETWEEN 1 AND 5),
 reliability integer NOT NULL CHECK(reliability BETWEEN 1 AND 5), created_at text NOT NULL,
 PRIMARY KEY(exchange_id, author), FOREIGN KEY(exchange_id, author) REFERENCES reviews(exchange_id, author)
);
CREATE TABLE IF NOT EXISTS session_details (
 exchange_id text PRIMARY KEY REFERENCES sessions(exchange_id), topic text NOT NULL, notes text NOT NULL
);
CREATE TABLE IF NOT EXISTS message_extras (
 message_id text PRIMARY KEY REFERENCES messages(id), exchange_id text NOT NULL REFERENCES conversations(exchange_id),
 reply_to text REFERENCES messages(id), filename text, mime text, file_size integer, payload bytea
);
CREATE INDEX IF NOT EXISTS message_extras_exchange ON message_extras(exchange_id);
CREATE TABLE IF NOT EXISTS calls (
 id text PRIMARY KEY, exchange_id text NOT NULL REFERENCES conversations(exchange_id),
 caller text NOT NULL REFERENCES profiles(id), kind text NOT NULL CHECK(kind IN ('audio','video')),
 status text NOT NULL CHECK(status IN ('ringing','active','rejected','cancelled','ended','missed')),
 created_at text NOT NULL, connected_at text, ended_at text
);
CREATE UNIQUE INDEX IF NOT EXISTS calls_open ON calls(exchange_id) WHERE status IN ('ringing','active');
CREATE TABLE IF NOT EXISTS call_signals (
 id text PRIMARY KEY, call_id text NOT NULL REFERENCES calls(id), exchange_id text NOT NULL REFERENCES conversations(exchange_id),
 sender text NOT NULL REFERENCES profiles(id), kind text NOT NULL CHECK(kind IN ('offer','answer','ice')),
 payload text NOT NULL, created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS signals_call ON call_signals(call_id, created_at);

INSERT INTO conversations (exchange_id,created_at)
SELECT id,'2026-11-30T00:00:00+00:00' FROM exchanges
WHERE status IN ('accepted','completed') OR EXISTS (SELECT 1 FROM messages WHERE exchange_id=exchanges.id)
ON CONFLICT DO NOTHING;

-- Conversation visibility inherits the exchange membership check.
GRANT SELECT, INSERT, UPDATE ON profile_details, reading_state, session_details, calls TO skillswap_api;
GRANT SELECT, INSERT ON request_details, conversations, blocks, reports, review_details, message_extras, call_signals TO skillswap_api;
GRANT SELECT, INSERT, UPDATE (read_at) ON notifications TO skillswap_api;
GRANT DELETE ON blocks TO skillswap_api;

ALTER TABLE profile_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY profile_details_access ON profile_details FOR SELECT TO skillswap_api USING (true);
ALTER TABLE request_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY request_details_access ON request_details FOR ALL TO skillswap_api USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id));
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY conversations_access ON conversations FOR ALL TO skillswap_api USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id));
ALTER TABLE reading_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY reading_state_access ON reading_state FOR SELECT TO skillswap_api USING (can_access(exchange_id));
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_access ON notifications FOR SELECT TO skillswap_api USING (owner=actor());
ALTER TABLE blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY blocks_access ON blocks FOR ALL TO skillswap_api USING (actor() IN (owner,target)) WITH CHECK (owner=actor());
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY reports_access ON reports FOR ALL TO skillswap_api USING (owner=actor()) WITH CHECK (owner=actor());
ALTER TABLE review_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY review_details_access ON review_details FOR SELECT TO skillswap_api USING (true);
ALTER TABLE session_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_details_access ON session_details FOR ALL TO skillswap_api USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id));
ALTER TABLE message_extras ENABLE ROW LEVEL SECURITY;
CREATE POLICY message_extras_access ON message_extras FOR ALL TO skillswap_api USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id));
ALTER TABLE calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY calls_access ON calls FOR ALL TO skillswap_api USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id));
ALTER TABLE call_signals ENABLE ROW LEVEL SECURITY;
CREATE POLICY call_signals_access ON call_signals FOR ALL TO skillswap_api USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id) AND sender=actor());
CREATE POLICY profile_details_edit ON profile_details TO skillswap_api
 USING (owner=actor()) WITH CHECK (owner=actor());
CREATE POLICY reading_state_edit ON reading_state TO skillswap_api
 USING (owner=actor() AND can_access(exchange_id)) WITH CHECK (owner=actor() AND can_access(exchange_id));
CREATE POLICY notifications_seen ON notifications FOR UPDATE TO skillswap_api
 USING (owner=actor()) WITH CHECK (owner=actor());
CREATE POLICY notifications_send ON notifications FOR INSERT TO skillswap_api
 WITH CHECK (EXISTS (SELECT 1 FROM exchanges e WHERE e.id=exchange_id AND owner IN (e.sender,e.recipient) AND owner<>actor()));
CREATE POLICY review_details_create ON review_details FOR INSERT TO skillswap_api
 WITH CHECK (author=actor() AND can_access(exchange_id));
CREATE FUNCTION completed_count(target text) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO skillswap, pg_catalog
AS $$ SELECT count(*) FROM exchanges WHERE status='completed' AND target IN (sender,recipient) $$;
REVOKE ALL ON FUNCTION completed_count(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION completed_count(text) TO skillswap_api;
COMMIT;
