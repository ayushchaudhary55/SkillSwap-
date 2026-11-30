# Code walkthrough

## Follow a request

1. `AuthPage` either asks Supabase for an OTP or starts OAuth with a PKCE challenge. After verification, the app calls `GET /me`.
2. `Onboarding` saves profile fields and skills. FastAPI writes the profile, starts the ledger once, and leaves identity metadata inside Auth.
3. `People` calls the directory. `match` computes teach and learn intersections by case-insensitive skill name.
4. `RequestForm` posts the two skill directions. The recipient accepts. Backend code reserves credits if applicable, opens the conversation and writes a notification inside one transaction.
5. `Messages` receives stream snapshots. File metadata links to private attachment bytes. The call hook creates an `RTCPeerConnection`, negotiates over REST and grabs the captured media only after user intent.
6. Participants confirm an appointment and completion. The database settles held credits and reviews become eligible.

## Two-minute interview walkthrough

**0:00–0:30.** “SkillSwap pairs people who want to learn from each other. Alex wants Figma and Maya wants Python. The directory explains both directions of this match.”

**0:30–1:00.** “The recipient accepts a request once. That transaction opens the conversation, adds a notification and reserves credits for a credit swap. Both participants attest after the session to settle it.”

**1:00–1:30.** “Chat text is persisted, and a bearer-authenticated event stream refreshes the other participant’s view. Downloads are authorized at the API. WebRTC media goes peer-to-peer or uses TURN while the API handles offers, answers and ICE.”

**1:30–2:00.** “We exercised competing reservations in SQLite and PostgreSQL, and calls across two Chromium browser contexts. Hosted auth requires configured Google, Apple or SMS credentials. Restrictive real-world networks may need a TURN relay.”
