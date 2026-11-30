# Feature status

| Status | Feature |
| --- | --- |
| Implemented and locally tested | Authentication entry, provider request contracts, onboarding and saved profiles, discovery and matching, requests and conversation creation, notifications, session transitions, ratings, privacy checks and atomic credits |
| Implemented and localhost-tested | Two-account chat and replies, read receipts, attachment preview/download, audio and video calls with generated Chromium media devices and a local TURN-over-TCP relay, and responsive sign-in/workspace |
| Implemented with provider verification pending | Google OAuth, Apple OAuth, SMS OTP, token rotation, optional Google/Apple linking and hosted redirects |
| Implemented with infrastructure verification pending | Live PostgreSQL through a hosted Supabase connection, release hosting, HTTPS on the final domains and cross-network TURN |
| Synthetic demo | Members, seed swaps, messages, reviews, sessions and notifications. Subsequent local demo chat, file and WebRTC operations are real code paths. |
| Beyond current scope | Merging separately created user profiles, moderation console, malware scanning, shared rate-limit storage and signaling retention automation |

The project preserves existing exchange records and balances. One exchange has one appointment and one private conversation. Archive conversations remain readable after completion.
