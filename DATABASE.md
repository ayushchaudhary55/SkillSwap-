# Database

```mermaid
erDiagram
    PROFILES ||--o{ EXCHANGES : "sends or receives"
    EXCHANGES ||--o| SESSIONS : schedules
    EXCHANGES ||--o{ MESSAGES : contains
    EXCHANGES ||--o{ REVIEWS : qualifies
    PROFILES ||--o{ LEDGER : owns
    EXCHANGES o|--o{ LEDGER : generates
    PROFILES ||--o{ REVIEWS : "writes or receives"
    PROFILES ||--o{ MESSAGES : writes
```

| Table | Purpose |
| --- | --- |
| `profiles` | Public directory. The ID is the verified Supabase user ID in live mode. Offers and wants are validated arrays serialized as JSON text for portability. |
| `exchanges` | Participants, direction, agreed skills, duration and state. |
| `sessions` | One evolving proposal per exchange, with two completion flags. |
| `messages` | Participant-only conversation with author and send time. |
| `reviews` | One public review per exchange and author after completion. |
| `ledger` | Append-only minute deltas for available and reserved balances. |
| `accounts`, `tokens` | SQLite demo authentication tables. |

| Ledger event | Available delta | Reserved delta |
| --- | ---: | ---: |
| Welcome, once | +60 | 0 |
| Reserve, learner | −duration | +duration |
| Release on cancellation, learner | +duration | −duration |
| Spend on completion, learner | 0 | −duration |
| Earn on completion, teacher | +duration | 0 |

Wallet totals are sums of posted deltas. A unique partial index limits the starter grant to one per profile. An exchange can produce each ledger event at most once. The API’s transaction lock plus state checks enforce reserve versus release or settlement sequencing. Row constraints enforce valid delta shapes. The API database role has INSERT and SELECT permissions on the ledger, with RLS limiting direct ledger reads to their owner. The `can_reserve` function returns a boolean only for the verified recipient of a pending credit exchange.

`backend/migrations/schema.sql` supplies shared definitions. After editing it or the RLS generator, regenerate the checked-in Supabase migration from the repository root:

```sh
python backend/migrations/build_live.py > backend/migrations/001_supabase.sql
```

Apply the generated file once to a new Supabase project. The SQLite seed script is invoked on startup and leaves existing seed records in place. Live projects start empty. Create real test identities via signup in a separate project when evaluating live mode.
