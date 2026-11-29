# Interview questions

1. **Why use a ledger?** It preserves the history of balance changes and lets the dashboard explain every delta.
2. **Why reserve when a teacher accepts?** Pending invitations leave the learner’s balance available. Acceptance checks the balance before committing either the reservation or status.
3. **How does the app handle two acceptances at once?** Both operations need the learner’s advisory lock. After obtaining it, each operation reads current state and balance. With a 60-minute balance, only one competing 60-minute request can succeed.
4. **Where does the actor ID come from?** A verified Supabase user response in live mode and an unexpired hashed-token lookup in demo mode.
5. **What does RLS protect?** It prevents the scoped database role from reading another member’s private exchange, session, messages or wallet directly. FastAPI also decides which transitions the caller can perform.
6. **How would you change matching at scale?** Normalize skills and interests, index lookups and paginate before returning candidate profiles. Keep skill overlap visible as the explanation.
7. **What happens if only one member marks completion?** The exchange stays accepted, and any reservation remains until the partner confirms or a participant cancels.
8. **What failure does demo testing miss?** It cannot validate Supabase email delivery, hosted Auth configuration, remote database credentials or the provider’s pooler configuration.
