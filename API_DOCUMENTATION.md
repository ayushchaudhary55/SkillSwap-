# API documentation

FastAPI publishes the full request schema at `/docs` and `/openapi.json`. In Vite development, the frontend calls the API through the `/api` prefix. Call FastAPI directly without the prefix. Protected endpoints use `Authorization: Bearer <access_token>`.

| Method | Path | Access and behavior |
| --- | --- | --- |
| GET | `/health` | Public. Returns `mode`. |
| POST | `/auth/register` | Email and 10–128 character password. Returns token or `confirmation_required`. |
| POST | `/auth/login` | Email and password. Returns access token. |
| POST | `/auth/logout` | End the demo session or request local sign-out from Supabase. |
| GET, PUT | `/me` | Signed in. Get or replace self profile. |
| GET | `/discover` | Public, with optional bearer. Supports `q`, `category`, and `matches=true`. Match score and reasons are returned when a viewer has a profile. |
| GET | `/dashboard` | Signed in. Lists participant exchanges, session details, wallet and ledger entries. |
| POST | `/exchanges` | Signed in with a profile. Create a request. |
| POST | `/exchanges/{id}/state/{action}` | Participant. `accept`, `decline`, or `cancel` as allowed by state. |
| POST | `/exchanges/{id}/session` | Accepted participant. Propose or replace an unconfirmed `starts_at` with an explicit offset. |
| POST | `/exchanges/{id}/session/{action}` | Accepted participant. `confirm` or `complete`. |
| GET, POST | `/exchanges/{id}/messages` | Participants can send a `body` after acceptance and read their conversation. |
| POST | `/exchanges/{id}/reviews` | Completed participant. Submit a rating from 1 to 5 and a review body. |
| GET | `/profiles/{id}/reviews` | Public. Returns published reviews. |

Example mutual request body:

```json
{
  "recipient": "maya",
  "mode": "mutual",
  "skill": "Figma",
  "return_skill": "Python",
  "minutes": 30
}
```

The recipient ID above comes from the local seed. In live mode use the recipient ID returned by discovery. Use `"mode": "credit"` and omit `return_skill` for a one-way lesson. Common errors are 401 for invalid authentication, 404 for unknown or inaccessible exchanges, 409 for invalid state or insufficient credits, and 422 for malformed or invalid inputs. Validation responses contain field locations and messages, with submitted values omitted.
