# Practice tasks

1. **Expand the catalog.** Add a teaching category to both the FastAPI model and TypeScript list. Seed one member with that category. Verify that its card appears only under the right filter.
2. **Test skill aliases.** Give matching a fixed alias map such as “JS” and “JavaScript.” Keep the original skill name in each match explanation and add a case for an unrelated skill.
3. **Explain a reservation.** Link a dashboard credit entry to its exchange. Use data returned for the signed-in participant and test with an outsider.
4. **Handle overlapping sessions.** Add a test where two accepted exchanges attempt to confirm overlapping times for the same person. Design a race-safe check for both participants.
5. **Paginate conversations.** Use a time-plus-ID cursor so messages with the same timestamp aren’t skipped as pages load.
6. **Design a dispute workflow.** Document who can act, how credits would be held, and which ledger events can happen once. Write transition tests before making schema changes.
