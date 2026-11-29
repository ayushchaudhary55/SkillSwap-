# Architecture

```mermaid
flowchart LR
  Browser["React + Vite + Tailwind"] -->|"JSON REST + bearer token"| API["FastAPI"]
  API -->|"Live · verify user and sign in"| Auth["Supabase Auth"]
  API -->|"Live · dedicated API role"| PG["Supabase PostgreSQL"]
  API -->|"Demo · local auth and data"| Demo["SQLite"]
```

React uses one API client in both modes. The FastAPI identity dependency resolves the bearer token to a user ID. Request models validate data before the endpoint calls domain logic. Each operation uses a short database transaction. Both databases share the core table definitions.

In live mode, FastAPI calls Supabase Auth over HTTPS. It uses a separate server-only database credential and passes the verified ID in a transaction-local setting. The database schema stays outside the Supabase Data API. RLS scopes private records to participants or the wallet owner. The API enforces action-level rules such as who may accept a request and whether completion is open. Public profiles and published review content are accessible to visitors.

Demo mode uses salted scrypt password hashes and stores only SHA-256 token digests. Demo changes persist in SQLite for the current installation, and all people using that demo backend share its sample data. Demo mode is intended for local testing.

## Exchange lifecycle

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> Declined: recipient declines
  Pending --> Cancelled: sender cancels
  Pending --> Accepted: recipient accepts / reserve credit if needed
  state Accepted {
    [*] --> Unscheduled
    Unscheduled --> Proposed: either proposes a time
    Proposed --> Proposed: either proposes a different time
    Proposed --> Confirmed: other participant confirms
    Confirmed --> AwaitingPartner: first participant reports completion
  }
  Accepted --> Cancelled: either cancels / release reserved credit
  AwaitingPartner --> Completed: second participant reports completion / settle credit
  Completed --> [*]
```

One transaction records each exchange change and corresponding ledger writes. PostgreSQL takes advisory locks for both participant IDs in sorted order. This serializes attempts that could affect the same wallet and avoids opposing lock order between two trades. The transaction checks the latest exchange state after taking the locks. SQLite uses `BEGIN IMMEDIATE` to serialize writes. Ledger uniqueness protects against duplicate postings for an exchange.

Search is a small-data, in-process filter. Exact case-insensitive overlap in one direction scores 1. Overlap in both directions scores 2 and ranks first. The UI displays which skills each person could teach or learn. There is no fuzzy matching or availability scoring.
