# Testing

## Backend

From a PowerShell terminal at the repository root:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q
```

The default suite uses disposable SQLite files. The test suite covers provider contracts with stubs, onboarding persistence, matching, request transitions, concurrent ledger reservations, notifications, conversation isolation, read markers, attachments, call signaling and blocking. It includes both allowed actions and rejected attempts.

For PostgreSQL, create a disposable local database named `skillswap_test`. Give the local cluster Supabase-equivalent `anon` and `authenticated` NOLOGIN roles, apply both tracked migrations, then create a dedicated login that inherits `skillswap_api`. Set `TEST_DATABASE_URL` for the restricted login and `TEST_ADMIN_DATABASE_URL` for the migration owner. The fixture clears only a database with this name on a localhost address, and stubs Auth independently. Run the same pytest command.

## Frontend

Install with `npm ci`, then run `npm run lint`, `npm run build` and `npm audit --audit-level=moderate`.

To run browser QA, start the frontend and a **fresh** local demo backend as in the README. In the backend terminal choose a new database path with `$env:DEMO_DB = "skillswap-browser-test.db"` before starting. Then run the following from `frontend`.

```powershell
npx playwright install chromium
npm run test:browser
```

Set `SKILLSWAP_TEST_URL` if Vite uses a port other than 5173. Set `CHROMIUM_PATH` to use an installed Chromium instead of the Playwright binary. Browser checks use two independent contexts and generated microphone and camera input. The auth service is stubbed only in the test that checks the phone form and onboarding; the app’s demo, chat, storage and call signaling use the running API.

## Verified release checks

| Check | Result |
| --- | --- |
| SQLite API suite | 13 passed |
| Local PostgreSQL suite | 13 passed with both migrations and restricted role |
| Frontend TypeScript lint and production build | Passed |
| Ruff backend checks | Passed |
| npm audit and pip-audit | No reported vulnerabilities |
| Gitleaks staged tree and accessible history | No detected secrets |
| Chromium browser suite | 8 groups passed |
| WebRTC transport | Two Chromium contexts received remote audio and video over a local TURN-over-TCP relay with generated media inputs |

This Chromium environment disables direct non-proxied UDP. The local relay test exercised the application’s TURN credential and media paths without changing browser policy. The managed test does not cover two external networks or real cameras. The backend suite emitted an upstream Starlette TestClient adapter deprecation warning.

## Release verification

Hosted Google, Apple, SMS and optional linking still need their own integration checks with a configured Supabase project. Localhost WebRTC checks do not establish direct connectivity on a restrictive network or verify a TURN relay. Browser layout assertions use a mobile viewport. Test on physical devices before expanding a pilot.
