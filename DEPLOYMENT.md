# Deployment

The local demo runs without external accounts. For a hosted pilot, use the Supabase Free plan, a free Python web service such as Render, and a free static host such as Cloudflare Pages. Review current free-tier availability as part of setup. Deployment is optional and this repository has no preconfigured hosted project.

## Supabase

1. In a new project, open the SQL Editor and apply `backend/migrations/001_supabase.sql`. Keep the `skillswap` schema out of exposed Data API schemas.
2. In the SQL Editor, create a dedicated login. Replace the quoted placeholder with a generated password and keep it in your hosting secret manager.

   ```sql
   CREATE ROLE skillswap_login LOGIN PASSWORD 'GENERATE_A_UNIQUE_PASSWORD' IN ROLE skillswap_api;
   ```

3. Construct a PostgreSQL connection string for that user with TLS. For a Supabase session pooler, use the project-qualified username shown by Supabase with the login name substituted for `postgres`. URL-encode the password in the connection URI and require TLS. The database credential is server-only.
4. Enable email and password in Supabase Auth. Set the Site URL and confirmation redirects to the actual frontend origin. A new member returns to the app and signs in after confirming their email. Test email delivery against the configured provider limits before inviting users.

## FastAPI web service

Set the root directory to `backend`, the build command to `pip install -r requirements.txt`, and the start command to `uvicorn main:app --host 0.0.0.0 --port $PORT`. Set these environment variables in the service:

| Name | Value |
| --- | --- |
| `SKILLSWAP_MODE` | `live` |
| `SUPABASE_URL` | HTTPS Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `DATABASE_URL` | TLS connection URI with the dedicated role |
| `FRONTEND_ORIGIN` | Exact HTTPS frontend origin, without a trailing slash |

No service-role key is required. To run locally with settings saved in a trusted shell file, export those variables in the backend shell before starting Uvicorn. The backend reads process environment variables.

## Frontend

Build from `frontend` with `npm ci && npm run build`. Publish `dist/`. Set `VITE_API_URL` to the HTTPS FastAPI URL before building. The Vite development proxy is only available through `npm run dev`.

Verify `/health` reports live mode, then register two test accounts, confirm their email, publish profiles and complete a pilot exchange. Check with a third account that private exchange records are inaccessible. Free hosts may sleep or have usage quotas. The demo database belongs on a local disk and is unsuitable for an ephemeral web service or public registration.

The MVP uses short-lived Supabase access tokens and prompts for sign-in after expiry. Before a broader public launch, plan moderation, abuse controls, recovery/dispute processes, backups and operational monitoring.
