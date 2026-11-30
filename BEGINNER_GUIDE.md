# Beginner guide

Start both services with the PowerShell instructions in the [README](README.md). The browser runs React. FastAPI lives on port 8000. When Vite sees a request beginning with `/api`, it forwards it to FastAPI. The local server creates and seeds its SQLite file on first launch.

1. Open `/demo` and choose Alex. Find Priya using the discovery search.
2. Open another browser profile and choose Priya. Send a request from Alex and accept from Priya.
3. Use the browser’s Network panel to inspect the request, then look for the `text/event-stream` response in Messages. Activity, messages and reading markers use separate requests.
4. Upload a small text file and open it from the other account. The download requires the receiving browser’s token.
5. Start audio or video, grant permission, and accept in the second profile. Inspect the connection status. End the call and verify the browser no longer shows active media capture.
6. Read `main.py`, then `domain.py` for exchange and ledger rules. Read `community.py` for messaging, attachments and WebRTC signaling.

Local demo records persist in a SQLite file. Set a new `DEMO_DB` filename before starting FastAPI to get a fresh synthetic dataset. Never point a demo API at a live database or invite members to enter real information there.
