"""Generate the additive PostgreSQL migration from the shared community schema."""

from pathlib import Path

print("BEGIN; SET LOCAL search_path TO skillswap, pg_catalog;")
print(Path(__file__).with_name("community.sql").read_text())
print("""INSERT INTO conversations (exchange_id,created_at)
SELECT id,'2026-11-30T00:00:00+00:00' FROM exchanges
WHERE status IN ('accepted','completed') OR EXISTS (SELECT 1 FROM messages WHERE exchange_id=exchanges.id)
ON CONFLICT DO NOTHING;

-- Conversation visibility inherits the exchange membership check.
GRANT SELECT, INSERT, UPDATE ON profile_details, reading_state, session_details, calls TO skillswap_api;
GRANT SELECT, INSERT ON request_details, conversations, blocks, reports, review_details, message_extras, call_signals TO skillswap_api;
GRANT SELECT, INSERT, UPDATE (read_at) ON notifications TO skillswap_api;
GRANT DELETE ON blocks TO skillswap_api;
""")
policies = {
    "profile_details": "SELECT USING (true)",
    "request_details": "ALL USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id))",
    "conversations": "ALL USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id))",
    "reading_state": "SELECT USING (can_access(exchange_id))",
    "notifications": "SELECT USING (owner=actor())",
    "blocks": "ALL USING (actor() IN (owner,target)) WITH CHECK (owner=actor())",
    "reports": "ALL USING (owner=actor()) WITH CHECK (owner=actor())",
    "review_details": "SELECT USING (true)",
    "session_details": "ALL USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id))",
    "message_extras": "ALL USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id))",
    "calls": "ALL USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id))",
    "call_signals": "ALL USING (can_access(exchange_id)) WITH CHECK (can_access(exchange_id) AND sender=actor())",
}
for table, policy in policies.items():
    operation, clause = policy.split(" ", 1)
    print(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;")
    print(
        f"CREATE POLICY {table}_access ON {table} FOR {operation} TO skillswap_api {clause};"
    )
print("""CREATE POLICY profile_details_edit ON profile_details TO skillswap_api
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
COMMIT;""")
