CREATE TABLE IF NOT EXISTS profiles (
 id text PRIMARY KEY, name text NOT NULL, bio text NOT NULL, availability text NOT NULL,
 offers text NOT NULL, wants text NOT NULL
);
CREATE TABLE IF NOT EXISTS exchanges (
 id text PRIMARY KEY, sender text NOT NULL REFERENCES profiles(id), recipient text NOT NULL REFERENCES profiles(id),
 mode text NOT NULL CHECK(mode IN ('mutual','credit')), skill text NOT NULL, return_skill text NOT NULL,
 minutes integer NOT NULL CHECK(minutes BETWEEN 15 AND 120 AND minutes % 15 = 0),
 status text NOT NULL CHECK(status IN ('pending','accepted','declined','cancelled','completed')),
 CHECK(sender <> recipient),
 CHECK((mode = 'mutual' AND return_skill <> '') OR (mode = 'credit' AND return_skill = ''))
);
CREATE INDEX IF NOT EXISTS exchanges_sender ON exchanges(sender);
CREATE INDEX IF NOT EXISTS exchanges_recipient ON exchanges(recipient);
CREATE TABLE IF NOT EXISTS sessions (
 exchange_id text PRIMARY KEY REFERENCES exchanges(id), proposer text NOT NULL REFERENCES profiles(id),
 starts_at text NOT NULL, status text NOT NULL CHECK(status IN ('proposed','confirmed','completed','cancelled')),
 sender_done integer NOT NULL DEFAULT 0, recipient_done integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS ledger (
 id text PRIMARY KEY, owner text NOT NULL REFERENCES profiles(id), exchange_id text REFERENCES exchanges(id),
 kind text NOT NULL CHECK(kind IN ('welcome','reserve','release','spend','earn')),
 available integer NOT NULL, reserved integer NOT NULL, created_at text NOT NULL,
 UNIQUE(exchange_id, kind),
 CHECK(
   (kind = 'welcome' AND exchange_id IS NULL AND available = 60 AND reserved = 0)
   OR (exchange_id IS NOT NULL AND (
     (kind = 'reserve' AND available < 0 AND reserved = -available)
     OR (kind = 'release' AND available > 0 AND reserved = -available)
     OR (kind = 'spend' AND available = 0 AND reserved < 0)
     OR (kind = 'earn' AND available > 0 AND reserved = 0)
   ))
 )
);
CREATE UNIQUE INDEX IF NOT EXISTS one_welcome ON ledger(owner) WHERE kind = 'welcome';
CREATE INDEX IF NOT EXISTS ledger_owner ON ledger(owner);
CREATE TABLE IF NOT EXISTS messages (
 id text PRIMARY KEY, exchange_id text NOT NULL REFERENCES exchanges(id), author text NOT NULL REFERENCES profiles(id),
 body text NOT NULL, created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_exchange ON messages(exchange_id, created_at);
CREATE TABLE IF NOT EXISTS reviews (
 exchange_id text NOT NULL REFERENCES exchanges(id), author text NOT NULL REFERENCES profiles(id),
 subject text NOT NULL REFERENCES profiles(id), rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5),
 body text NOT NULL, PRIMARY KEY(exchange_id, author)
);
