# Beginner guide

## Start with the demo

Follow the two-terminal setup in the [README](README.md). FastAPI handles data and workflow rules on port 8000. Vite hosts the React interface and forwards API requests during development. Use your browser’s developer tools and open the Network panel to see these requests.

1. Browse the public marketplace and filter by Design.
2. Sign in as Alex. Open the recommendations and read the explanation on Maya’s card.
3. Open the dashboard and find the seed exchange. Sign in as Maya in a separate browser profile to work on the other side of the same exchange.
4. Open the API’s interactive docs. Use the demo credentials with `POST /auth/login`. Authorize with the returned token and try `GET /dashboard`.

## Read the code in this order

1. `frontend/src/main.tsx` displays the marketplace and chooses which screen to show.
2. `frontend/src/api.ts` sends requests and turns common errors into readable messages.
3. `backend/main.py` maps HTTP routes to actions and resolves the signed-in member.
4. `backend/models.py` defines valid inputs.
5. `backend/domain.py` contains the rules for matching, ledger entries and exchanges.
6. `backend/db.py` opens the database and commits or rolls back a transaction.

When changing a workflow, reproduce it once with two accounts or an API test. Run the backend suite after edits, then run the frontend build to check TypeScript and production bundling.
