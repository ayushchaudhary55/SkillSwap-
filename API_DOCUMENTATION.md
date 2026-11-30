# API documentation

FastAPI describes request validation at `/docs` and `/openapi.json`. In local development Vite forwards the frontend’s `/api` requests. Call FastAPI without that prefix when addressing it directly.

| Routes | Behavior |
| --- | --- |
| `GET /health` | Mode and enabled-provider flags |
| `GET /auth/oauth/{provider}?challenge=…` | Get a Google or Apple authorization URL with PKCE S256 |
| `GET /auth/link/{provider}?challenge=…` | Authenticated setup URL for optional Google/Apple linking |
| `POST /auth/callback` | Exchange code and verifier with Supabase for a session |
| `POST /auth/phone` and `/auth/phone/verify` | Send or resend an SMS, then verify an E.164 phone and six-digit code |
| `POST /auth/refresh`, `POST /auth/logout` | Rotate live tokens and end the current session |
| `POST /auth/demo/{account}` | Start an isolated session for Alex, Maya or Priya on the demo API |
| `GET/PUT /me` | Read and save the signed-in profile |
| `GET /people`, `GET /people/{id}` | Directory filters, matching explanations, profile stats and reviews |
| `GET /dashboard` | Participant swaps, appointments, credit wallet and ledger |
| `POST /exchanges`, `POST /exchanges/{id}/state/{action}` | Request, accept, decline or cancel a swap |
| `POST /exchanges/{id}/session`, `POST /exchanges/{id}/session/{action}` | Propose or reschedule with UTC-offset time, topic and notes. Confirm, cancel or complete. |
| `GET /conversations`, `GET /conversations/{id}` | Inbox and participant-only chat snapshot |
| `GET /conversations/{id}/stream` | Bearer-authenticated SSE snapshots |
| `GET /conversations/{id}/history?before=…` | Earlier messages before a participant-visible message ID |
| `POST /conversations/{id}/activity` | Typing heartbeat and exact read watermark |
| `POST /exchanges/{id}/messages` | Text and optional same-conversation reply ID |
| `POST /conversations/{id}/attachments?filename=…` | Upload raw file body, maximum 5 MB |
| `GET /conversations/{id}/attachments/{message}` | Authorized download or image preview with `preview=true` |
| `GET /conversations/{id}/ice` | STUN config and optional ephemeral TURN credentials |
| `POST /conversations/{id}/calls` and `POST /conversations/{id}/calls/{call}/state/{action}` | Ring, accept, reject, cancel or end |
| `GET/POST /conversations/{id}/calls/{call}/signals` | Exchange WebRTC SDP and ICE |
| `POST /exchanges/{id}/reviews` | One review per participant after completion |
| `GET /notifications`, `POST /notifications/read` | Read or acknowledge notifications |
| `GET /blocks`, `POST /blocks/{id}/{action}`, `POST /reports` | Manage block list and report a member or review |

Protected routes require `Authorization: Bearer <access_token>`. Validation errors return field locations and messages without the submitted secret. Typical responses include 401 for invalid credentials, 403 for blocked writes, 404 for inaccessible records, 409 for invalid transitions and 422 for invalid fields.

A mutual exchange body can include `recipient`, `skill`, `return_skill`, `mode: "mutual"`, `minutes`, `introduction` and optional `preferred_time`. For a credit exchange set `mode: "credit"` and omit `return_skill`.
