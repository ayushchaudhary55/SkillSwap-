# Interview questions and answers

1. **Why use PKCE?** The application exchanges the callback code with a high-entropy verifier held by the initiating browser. Seeing a short-lived code alone does not allow another client to redeem it.
2. **How do you tell a new user from a returning user?** After Auth verifies identity, the frontend asks FastAPI whether a profile exists for that user ID.
3. **How is a match explained?** One overlap describes a potential lesson. Complementary overlaps in both directions produce a mutual recommendation. No invented percentage is needed.
4. **Can two accepted invitations spend the same minutes?** Each acceptance locks the learner and teacher in stable order. The balance check and matching ledger entry commit atomically with acceptance.
5. **Why is chat access based on the exchange?** The exchange already defines the two participants. A one-to-one conversation key avoids duplicate membership data and authorization drift.
6. **What does SSE do here?** It delivers snapshot changes over an HTTP stream after bearer authentication. Writes still use normal REST requests.
7. **How are uploads contained?** The API caps bytes, verifies allowed content, stores bytes privately and demands membership for downloads. Only supported images are rendered inline.
8. **How does WebRTC work?** Signaling exchanges SDP and candidate data; browsers use ICE to find a path and negotiate encrypted media. TURN can relay traffic where a direct path fails.
9. **Why keep SQLite demo isolated?** Demo accounts are intentionally available without provider approval. Their tokens and synthetic records have no authority in the hosted live application.
10. **What would you change at scale?** Replace snapshot polling with event fanout, move attachments to private object storage, and add paging, moderation and shared rate limits.
