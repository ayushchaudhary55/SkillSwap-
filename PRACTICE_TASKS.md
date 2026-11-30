# Practice tasks

1. Normalize the teaching-skill catalog and add aliases. Keep match explanations based on the actual skill the member chose.
2. Add a graduation path from SQLite to a throwaway PostgreSQL demo dataset. Preserve unique review, conversation and ledger-event keys.
3. Change the stream to broadcast versioned events and replay missed event IDs on reconnect. Compare API and database load to snapshot polling.
4. Add image thumbnail generation and file deletion. Verify that both authenticated reads and retention rules still work.
5. Add an appointment overlap check. Write a concurrent test where each participant accepts two overlapping lesson times.
6. Define a call record expiry policy and remove old SDP/ICE signals without deleting call history.
7. Design a moderation console that grants report access only to an explicit role and records moderation decisions.
