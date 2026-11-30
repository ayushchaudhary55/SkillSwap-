# Database

```mermaid
erDiagram
  PROFILES ||--o| PROFILE_DETAILS : extends
  PROFILES ||--o{ EXCHANGES : participates
  EXCHANGES ||--o| REQUEST_DETAILS : describes
  EXCHANGES ||--o| CONVERSATIONS : opens
  EXCHANGES ||--o| SESSIONS : schedules
  SESSIONS ||--o| SESSION_DETAILS : describes
  CONVERSATIONS ||--o{ READING_STATE : tracks
  EXCHANGES ||--o{ MESSAGES : contains
  MESSAGES ||--o| MESSAGE_EXTRAS : extends
  CONVERSATIONS ||--o{ CALLS : hosts
  CALLS ||--o{ CALL_SIGNALS : negotiates
  EXCHANGES ||--o{ REVIEWS : qualifies
  REVIEWS ||--o| REVIEW_DETAILS : extends
  EXCHANGES ||--o{ NOTIFICATIONS : generates
  PROFILES ||--o{ BLOCKS : controls
  PROFILES ||--o{ REPORTS : authors
  PROFILES ||--o{ LEDGER : owns
```

`schema.sql` defines the V1 tables. `community.sql` defines the additive V2 tables. The generators create the PostgreSQL migrations and add RLS policies. SQLite runs the shared schema at startup. V2 backfills accepted/completed exchanges and archives that already contain messages. Conversation participants are the two exchange participants. There is no separate membership list to drift.

Profiles store validated teaching skills and wanted skill names in JSON text. V2 also stores structured learning skills and professional details in a linked record. Existing profiles stay compatible. This design is straightforward at portfolio scale. A large catalog should normalize and index skills and paginate discovery.

Ledger events carry available and reserved deltas. Welcome gives +60 available minutes once. Reserve moves minutes from available to reserved. Release reverses a reservation. Spend removes reserved minutes and earn adds the same number to the teacher. Changes commit atomically, with locking and a unique exchange/event key.

Regenerate tracked SQL from the repository root after a schema edit:

```powershell
py -3 backend/migrations/build_live.py
py -3 backend/migrations/build_community.py
```

Use a UTF-8 file when saving generator output. Apply `001_supabase.sql` for a fresh live project and `002_community.sql` for V2. Take a backup and run the migration in a staging project before touching a live database.
