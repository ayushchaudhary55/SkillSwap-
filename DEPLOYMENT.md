# Deployment

## Free-tier options

Cloudflare Pages Free can serve the Vite bundle. Its published limits include 500 builds per month. Render Free can run FastAPI. It spins down after 15 minutes without traffic and can take about a minute to restart. Supabase Free currently lists 500 MB of database storage per project and pauses inactive projects after one week. Attachments count toward PostgreSQL storage, so a pilot with many files can exhaust that allowance. [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [Render free instances](https://render.com/docs/free) · [Supabase pricing](https://supabase.com/pricing)

Start with a local demo if no external accounts are available. Zero-cost production sign-in is conditional. Google OAuth can be configured independently. Apple web OAuth requires a Services ID and Apple developer credentials. SMS needs a Supabase-supported SMS provider with applicable trial or usage costs. Keep each unavailable provider disabled. [Google configuration](https://supabase.com/docs/guides/auth/social-login/auth-google) · [Apple configuration](https://supabase.com/docs/guides/auth/social-login/auth-apple) · [Apple enrollment](https://developer.apple.com/programs/enroll/) · [Phone sign-in](https://supabase.com/docs/guides/auth/phone-login)

## Supabase database

1. Open the Supabase SQL Editor. For a fresh project apply `backend/migrations/001_supabase.sql`, then `backend/migrations/002_community.sql`. A V1 project only needs the second migration. Back up before migrating an existing deployment.
2. Keep `skillswap` out of exposed Data API schemas.
3. Create a dedicated login with a generated password using a trusted administrative session.

   ```sql
   CREATE ROLE skillswap_login LOGIN PASSWORD 'REPLACE_WITH_GENERATED_PASSWORD' IN ROLE skillswap_api;
   ```

4. Obtain the project's SSL connection URI. Use the dedicated login in place of the owner. For a Supabase session pooler, the username includes the project suffix shown in the connection panel. URL-encode the generated password. Keep the resulting `DATABASE_URL` in the backend’s secret manager.

## Auth configuration

1. Set Supabase Auth **Site URL** to the final HTTPS frontend origin. Add that origin with a trailing slash to the allowed redirect URLs. Add `http://localhost:5173/` for local development if needed.
2. **Google.** In Google Cloud, create a web OAuth client. Add `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback` as an authorized redirect URI. In Supabase Auth Providers enable Google and enter the client ID and secret. Add test users if the consent screen is in testing. Set `GOOGLE_AUTH_ENABLED=true` on FastAPI after configuring the provider.
3. **Apple.** In Apple Developer configure an App ID for Sign in with Apple, create a Services ID for the website, and register the Supabase project domain and `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback` return URL. Generate the Apple key and client secret following the Supabase Apple guide. Enter the Services ID and client secret in the Supabase provider. Store the private key outside the repository and rotate the Apple client secret before expiry. Set `APPLE_AUTH_ENABLED=true` after configuration.
4. **Phone.** In Supabase Auth Providers enable Phone and enter credentials for a supported SMS provider. Configure allowed countries, sender details, SMS quotas and provider protections. Check India (+91) if it is a target market. Set `PHONE_AUTH_ENABLED=true` after sending a real test OTP. The application never validates a code locally.
5. Disable unused password/email and anonymous providers in Supabase for this app. Google and Apple callbacks use PKCE. Supabase associates verified matching identities according to its policy. To let a signed-in user attach Google or Apple from Settings, enable Supabase manual identity linking and set `AUTH_MANUAL_LINKING_ENABLED=true`. A link callback must return the same Auth user ID. Linking does not combine two already established profiles. [Identity linking behavior](https://supabase.com/docs/guides/auth/auth-identity-linking)

## API and frontend

Create a Render **Web Service** from `main`, select the Free instance if available, and set these values:

- Root directory `backend`
- Build command `pip install -r requirements.txt`
- Start command `uvicorn main:app --host 0.0.0.0 --port $PORT`
- Health check path `/health`

| Backend variable | Value |
| --- | --- |
| `SKILLSWAP_MODE` | `live` for the real site or `demo` for a separate synthetic server |
| `SUPABASE_URL` | HTTPS project origin |
| `SUPABASE_PUBLISHABLE_KEY` | Public client key used by the backend to call Supabase Auth |
| `DATABASE_URL` | Secret PostgreSQL connection URI for the dedicated role |
| `FRONTEND_ORIGIN` | Exact frontend origin, without a trailing slash |
| `GOOGLE_AUTH_ENABLED`, `APPLE_AUTH_ENABLED`, `PHONE_AUTH_ENABLED` | Set `true` only for providers configured in Supabase |
| `AUTH_MANUAL_LINKING_ENABLED` | Optional. Enable only if the project also enables manual linking. |
| `DEMO_DB` | Local SQLite path for demo services |
| `STUN_URLS` | Optional comma-separated STUN URLs. An empty value disables STUN. |
| `TURN_URLS`, `TURN_SHARED_SECRET` | Optional coturn-style relay URLs and server-only shared secret. Clients get short-lived tickets. |

In Cloudflare Pages connect `main`, use root directory `frontend`, build with `npm ci && npm run build` and publish `dist`. Set `VITE_API_URL` to the HTTPS live API origin before building. To publish a recruiter preview, deploy a **separate** API in demo mode and set `VITE_DEMO_API_URL` to its origin. A Render Free demo SQLite file is ephemeral, so use it only where resetting synthetic data is acceptable. Both APIs should allow the actual frontend origin. The Pages redirect file supports direct visits to `/demo`.

The release requires a configured project before a live deployment is possible. On first deployment verify `/health`, each enabled sign-in flow, returning sessions, private attachments, two-account chat and WebRTC on two networks. STUN-only calls may fail on restrictive networks. A TURN relay consumes bandwidth and may require infrastructure outside provider free quotas.
