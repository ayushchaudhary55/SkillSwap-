# Testing

Run the API suite and the frontend production build:

```sh
cd backend
python -m pytest -q
```

```sh
cd frontend
npm ci
npm run build
npm audit --audit-level=moderate
```

The suite uses throwaway SQLite databases by default. It covers registration validation and password handling, one-time profile credit grants, match scoring and filters, participant authorization, request transitions, session timing, review eligibility, competing reservations, cancellation refunds and credit settlement.

To verify PostgreSQL, create a disposable local database named `skillswap_test` and the Supabase-equivalent `anon` and `authenticated` roles with no login. Apply the generated migration, create a restricted login as described in [Deployment](DEPLOYMENT.md), then run the same suite with `TEST_DATABASE_URL` for that login and `TEST_ADMIN_DATABASE_URL` for the local migration owner. The fixture clears the test schema’s records between cases and rejects remote hosts and other database names. Auth is stubbed in this test because it focuses on PostgreSQL transactions, roles and policies. The test additionally queries exchanges, messages, sessions and ledger directly as an outsider.

## Verified results

| Check | Result |
| --- | --- |
| FastAPI + SQLite demo | 10 tests passed |
| FastAPI + local PostgreSQL | 10 tests passed with the Supabase migration and restricted role |
| TypeScript and Vite production build | Passed |
| npm dependency audit | 0 vulnerabilities reported |
| Local API smoke | Demo health and seeded Alex sign-in returned HTTP 200 |
| Production bundle DOM smoke | Passed against the demo API for filtering, sign-in, a two-account request and acceptance, and sign-out |
| Hosted Supabase Auth and email | Pending a configured project |
| Browser UI run | The managed preview relay timed out opening its browser port |

The backend test runner emitted an upstream Starlette deprecation warning for the HTTPX TestClient adapter. It did not affect the test results. Run the README’s two-account flow in a browser for a visual and interaction check.
