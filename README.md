# SkillSwap

SkillSwap is a marketplace for exchanging knowledge. Teach a skill in return for a lesson, or earn one time credit for each minute you teach in a credit-based exchange.

## Run the demo

Use Python 3.11+ and Node.js 22+. In the first terminal:

```sh
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload
```

In the second terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. Interactive API documentation is at http://127.0.0.1:8000/docs. On Windows, activate the virtual environment with `.venv\Scripts\activate` in PowerShell.

### Try an exchange

1. Sign in as **Alex** using the demo button. Open **Discover skills**, then **Recommended matches** to see how Alex’s Python offer matches Maya’s Figma offer.
2. Open **Dashboard** to see Alex and Maya’s existing exchange. Propose a future time and send a message.
3. In a separate browser profile or private window, sign in as **Maya** and confirm the time. Each member can mark their part complete after the scheduled end.
4. Try a credit request for photography with **Priya**. Accept it as Priya, check the reservation as Alex, then cancel it to see the release.

The demo also offers email and password sign-in. Use `alex@example.com`, `maya@example.com`, or `priya@example.com` with the demo password `LearnTogether26!`. Demo records live in a local SQLite file. The interface labels this mode and asks people to use test details. To reset it, stop the backend and start it with a fresh `DEMO_DB` path.

## Live mode and project guides

[Deployment](DEPLOYMENT.md) connects Supabase Auth and PostgreSQL. The repository includes the SQL migration and a local seeder. A live deployment needs a Supabase project and free-tier hosting accounts.

| Guide | What it covers |
| --- | --- |
| [PRD](PRD.md) | Audience, scope and product rules |
| [Architecture](ARCHITECTURE.md) | Components, access boundaries and exchange lifecycle |
| [Database](DATABASE.md) | Relationships, migration and ledger |
| [API documentation](API_DOCUMENTATION.md) | Requests, endpoints and responses |
| [Beginner guide](BEGINNER_GUIDE.md) | Setup and first exercises |
| [Code walkthrough](CODE_WALKTHROUGH.md) | A request from UI to database and a two-minute interview script |
| [Interview questions](INTERVIEW_QUESTIONS.md) | Design and implementation questions |
| [Practice tasks](PRACTICE_TASKS.md) | Guided extensions |
| [Testing](TESTING.md) | Checks, coverage and verification limits |
| [Deployment](DEPLOYMENT.md) | Live configuration and free hosting |

The initial release uses one appointment per exchange and manual chat refresh. It has no video calls, notifications, calendar sync, moderation dashboard, or dispute workflow. Hosted Supabase configuration and email deliverability need to be verified on the target project.
