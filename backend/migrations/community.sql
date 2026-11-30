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
