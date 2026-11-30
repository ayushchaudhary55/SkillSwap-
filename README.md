# SkillSwap

**Teach what you know. Learn what you love.**

SkillSwap pairs people for one-to-one lessons. Swap skills directly or use a minute-based credit wallet. Plan sessions, message accepted partners, share teaching material and meet over audio or video. Reviews open once both partners confirm completion.

## Run locally in Windows PowerShell

Requirements are Python 3.11+ and Node.js 22+. Run these commands from a cloned repository. Use separate PowerShell terminals.

```powershell
cd backend
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

```powershell
cd frontend
npm ci
npm run dev
```

Open [the local recruiter demo](http://localhost:5173/demo). Choose Alex, Maya or Priya. Use separate browser profiles to act as two members. The local sign-in page shows the production options and their configuration state. The demo starts with fictional data and never connects to live accounts. The API reference is at [local Swagger](http://127.0.0.1:8000/docs).

On macOS/Linux, create the environment with `python3 -m venv .venv` and run its Python as `.venv/bin/python`. See [Deployment](DEPLOYMENT.md) for Supabase, Google, Apple, SMS settings and hosting. [Feature status](FEATURE_STATUS.md) and [Testing](TESTING.md) distinguish implemented features, provider dependencies and verified behavior.

## Start exploring

1. Sign in to the demo as Alex. Search Discover People for a skill.
2. Request a swap with Priya. In a second browser profile, choose Priya and accept.
3. Send a message or attachment. Try an audio or video call if both browsers have permission to use media.
4. Propose a session. After the appointment ends, each member can mark their part complete.

| Guide | Contents |
| --- | --- |
| [PRD](PRD.md) | Product scope and exchange rules |
| [Architecture](ARCHITECTURE.md) | System and exchange lifecycle diagrams |
| [Database](DATABASE.md) | Relationships, migrations and ledger invariants |
| [API documentation](API_DOCUMENTATION.md) | Routes and payloads |
| [Design system](DESIGN_SYSTEM.md) | Layout, palette, typography and asset sources |
| [Beginner guide](BEGINNER_GUIDE.md) | Setup and first exercises |
| [Code walkthrough](CODE_WALKTHROUGH.md) | End-to-end flow and two-minute interview walkthrough |
| [Interview questions](INTERVIEW_QUESTIONS.md) | Questions with answers |
| [Practice tasks](PRACTICE_TASKS.md) | Bounded extensions |
| [Security](SECURITY.md) | Trust boundaries, controls and known gaps |
| [Changelog](CHANGELOG.md) | V2 changes and migration notes |

The repository is a portfolio-scale application. The demo uses SQLite, messaging has chat-level presence, each exchange has one appointment and there is no built-in review moderation console. Read the deployment guide before exposing a shared demo to the internet.
