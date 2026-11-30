# Changelog

## SkillSwap V2

- Replaced the visitor marketplace with authentication-first Google, Apple and phone OTP sign-in. Added PKCE callbacks, persistent sessions and a separate recruiter demo route.
- Added multi-step profiles, a people directory, request tabs, notifications, live private chat, attachments and WebRTC calls.
- Extended sessions with topic, notes, cancellation and rescheduling. Reviews now support dated dimension scores, summary statistics and reporting.
- Preserved V1 data and the atomic credit ledger. Migration `002_community.sql` adds community records and backfills existing accepted exchanges into conversations.
- Introduced a warm editorial design and mobile navigation. Added reproducible backend and two-browser checks.

## SkillSwap V1

- Added skill discovery, matching, basic exchange requests, one learning appointment, text messages, reviews and a minute-based ledger.
- Introduced SQLite demo mode and Supabase-compatible PostgreSQL migrations.
