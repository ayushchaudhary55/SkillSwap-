# Architecture

```mermaid
flowchart LR
  Web["React · Vite · TypeScript · Tailwind"] -->|"HTTPS REST and SSE"| API["FastAPI"]
  API -->|"Bearer verification, PKCE, OTP"| Auth["Supabase Auth"]
  API -->|"Restricted SQL role"| PG["Supabase PostgreSQL"]
  Demo["Recruiter demo route"] --> DAPI["Separate FastAPI demo instance"]
  DAPI --> SQLite["SQLite · synthetic accounts"]
  Web -->|"Offer, answer and ICE through API"| API
  Browser2["Peer browser"] <-->|"WebRTC media · direct or TURN"| Web
```

Supabase Auth establishes identity and FastAPI owns business rules. Each request creates a database transaction with that verified actor ID. The frontend never receives the database password. Static assets can be hosted separately from the API. A local demo uses the same domain rules with SQLite and a different identity issuer.

## Exchange lifecycle

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> Declined: recipient declines
  Pending --> Cancelled: sender cancels
  Pending --> Accepted: recipient accepts / reserve credits and create chat
  Accepted --> InProgress: partner confirms an appointment
  InProgress --> Accepted: cancel or propose a different appointment
  InProgress --> Completed: both report completion after the end
  Accepted --> Cancelled: either cancels / release credits
  InProgress --> Cancelled: either cancels / release credits
  Completed --> [*]
```

In Progress is derived from an accepted exchange with a confirmed session. Credit reserves and settlements commit with their exchange transitions. A conversation record keyed by exchange ID is created in the acceptance transaction, with the recipient notification in the same commit. PostgreSQL locks participants in stable order and SQLite serializes writes.

## Messages and calls

The active browser sends REST mutations for messages and activity. A bearer-authenticated SSE stream sends changed snapshots. It lasts about 24 seconds and reconnects, including after a transient disconnection. FastAPI polls the database while a stream is open, which keeps the implementation compatible with SQLite and PostgreSQL. The conversation list refreshes separately for unread and incoming call updates.

Call states and SDP/ICE signals are exchanged through participant-only endpoints. Each browser creates a peer connection, sends its SDP and candidates, receives the remote track and renders it. Media travels over WebRTC directly or via TURN, independently of the message server. Calls end when a participant closes the chat through navigation, blocks the other person, cancels the exchange or presses End. A hard tab crash can leave an active record to be ended by the other participant.

Private attachments use the same database authorization as a conversation. The API streams in a capped upload, validates it, then commits the message and its bytes together. Downloads use bearer authorization. For larger deployments use a private object store and retain the authorization check before issuing short-lived download URLs.
