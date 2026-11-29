# Code walkthrough

## Follow an acceptance

1. `ExchangePanel` renders **Accept** for the recipient of a pending request.
2. The API client sends a bearer token to the state endpoint.
3. FastAPI resolves the actor. The handler opens a write transaction with that ID.
4. `participant` checks membership, acquires the participant locks in live mode and re-reads exchange state.
5. `transition` verifies the actor can accept. A credit exchange checks the learner’s available minutes and appends the reservation.
6. The transaction commits the reservation and status change together. The dashboard reloads and displays the accepted exchange.

## Two-minute interview walkthrough

**0:00–0:30.** “SkillSwap helps members exchange knowledge. Alex offers Python and wants Figma. Maya teaches Figma and wants Python. The two matched skills are displayed so people can see why the recommendation appears.”

**0:30–1:00.** “Alex can offer a direct swap or pay time credits. Acceptance reserves the credits. Each appointment needs another person to confirm the time. Both people report completion after the appointment ends.”

**1:00–1:35.** “The ledger records changes to available and reserved minutes. The database serializes competing reservations using transaction-scoped locks on both participants. State and ledger changes commit together. We tested two simultaneous 60-minute reservations against a 60-minute balance.”

**1:35–2:00.** “FastAPI gets the actor ID from Supabase Auth. The API checks permitted actions, and PostgreSQL RLS restricts private reads. Demo mode uses local SQLite and the same domain code. The current scope is one appointment per exchange and manual message refresh. Hosted Supabase email and deployment are separate verification steps.”
