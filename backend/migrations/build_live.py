"""Generate one SQL migration for the Supabase SQL Editor."""
from pathlib import Path

schema = Path(__file__).with_name("schema.sql").read_text()
print("""
BEGIN;
CREATE SCHEMA skillswap;
SET LOCAL search_path TO skillswap, pg_catalog;
CREATE ROLE skillswap_api NOLOGIN;
REVOKE ALL ON SCHEMA skillswap FROM PUBLIC, anon, authenticated;
""")
print(schema)
for table in ("profiles", "exchanges", "sessions", "ledger", "messages", "reviews"):
    print(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;")

print("""
CREATE FUNCTION actor() RETURNS text LANGUAGE sql STABLE
SET search_path TO pg_catalog
AS $$ SELECT nullif(current_setting('skillswap.actor', true), '') $$;

CREATE POLICY profile_read ON profiles FOR SELECT TO skillswap_api USING (true);
CREATE POLICY profile_create ON profiles FOR INSERT TO skillswap_api WITH CHECK (id = actor());
CREATE POLICY profile_edit ON profiles FOR UPDATE TO skillswap_api USING (id = actor()) WITH CHECK (id = actor());

CREATE POLICY exchange_read ON exchanges FOR SELECT TO skillswap_api USING (actor() IN (sender, recipient));
CREATE POLICY exchange_create ON exchanges FOR INSERT TO skillswap_api WITH CHECK (actor() = sender);
CREATE POLICY exchange_edit ON exchanges FOR UPDATE TO skillswap_api
 USING (actor() IN (sender, recipient)) WITH CHECK (actor() IN (sender, recipient));

-- This invoker function inherits the exchange table's participant policy.
CREATE FUNCTION can_access(target text) RETURNS boolean LANGUAGE sql STABLE
SET search_path TO skillswap, pg_catalog
AS $$ SELECT EXISTS (SELECT 1 FROM exchanges WHERE id = target) $$;

CREATE POLICY session_participants ON sessions TO skillswap_api
 USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id));
CREATE POLICY message_read ON messages FOR SELECT TO skillswap_api USING (can_access(exchange_id));
CREATE POLICY message_create ON messages FOR INSERT TO skillswap_api
 WITH CHECK (author = actor() AND EXISTS
    (SELECT 1 FROM exchanges WHERE id = exchange_id AND status = 'accepted'));

CREATE POLICY review_read ON reviews FOR SELECT TO skillswap_api USING (true);
CREATE POLICY review_create ON reviews FOR INSERT TO skillswap_api
 WITH CHECK (author = actor() AND EXISTS (
   SELECT 1 FROM exchanges e WHERE e.id = exchange_id AND e.status = 'completed'
    AND ((e.sender = author AND e.recipient = subject) OR (e.recipient = author AND e.sender = subject))
 ));

CREATE POLICY ledger_owner ON ledger FOR SELECT TO skillswap_api USING (owner = actor());
-- The migration owner can see ledger entries through this narrowly scoped predicate.
-- Callers receive a yes/no for their pending request and never see the learner's balance.
CREATE FUNCTION can_reserve(target text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO skillswap, pg_catalog
AS $$
 SELECT EXISTS (
   SELECT 1 FROM exchanges e WHERE e.id = target AND e.recipient = actor() AND e.mode = 'credit'
     AND e.status = 'pending' AND e.minutes <=
       (SELECT coalesce(sum(l.available),0) FROM ledger l WHERE l.owner = e.sender)
 )
$$;
CREATE POLICY ledger_append ON ledger FOR INSERT TO skillswap_api WITH CHECK (
  (kind = 'welcome' AND owner = actor()) OR EXISTS (
    SELECT 1 FROM exchanges e WHERE e.id = exchange_id AND e.mode = 'credit' AND (
      (kind = 'reserve' AND owner = e.sender AND available = -e.minutes AND can_reserve(e.id))
      OR (kind = 'release' AND owner = e.sender AND available = e.minutes AND e.status = 'accepted')
      OR (kind IN ('spend','earn') AND e.status = 'accepted' AND EXISTS (
        SELECT 1 FROM sessions s WHERE s.exchange_id = e.id AND s.status = 'confirmed'
          AND s.sender_done = 1 AND s.recipient_done = 1
      ) AND (
        (kind = 'spend' AND owner = e.sender AND reserved = -e.minutes)
        OR (kind = 'earn' AND owner = e.recipient AND available = e.minutes)
      ))
    )
  )
);
REVOKE ALL ON FUNCTION actor(), can_access(text), can_reserve(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION actor(), can_access(text), can_reserve(text) TO skillswap_api;
GRANT USAGE ON SCHEMA skillswap TO skillswap_api;
GRANT SELECT ON ALL TABLES IN SCHEMA skillswap TO skillswap_api;
GRANT INSERT, UPDATE ON profiles, sessions TO skillswap_api;
GRANT INSERT ON exchanges, ledger, messages, reviews TO skillswap_api;
GRANT UPDATE (status) ON exchanges TO skillswap_api;
COMMIT;""")
