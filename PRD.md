# Product requirements

SkillSwap is a learning community for people who can teach something and want to learn something else. A Python developer and a Figma designer can exchange lessons directly. If only one side has a relevant skill, time credits make a one-way lesson possible.

| Journey | Acceptance criteria |
| --- | --- |
| Sign in | Google, Apple or phone OTP share one entry screen. New users create a profile. Returning members land on Home. The isolated recruiter demo lives at `/demo`. |
| Find a partner | Search and filter member profiles. Explain reciprocal interests. Display published review counts and New Member for unrated profiles. |
| Request a swap | Pick skills, duration, optional preferred time and introduction. Show incoming, outgoing, accepted, declined and completed states. |
| Coordinate | Accepted members share one private chat, files and a learning appointment. Only the other partner confirms a proposed time. |
| Meet and finish | Use WebRTC or an arranged meeting. Both members attest to completion after the session. |
| Build trust | Publish one rated review per completed participant, and support reporting and blocking. |

Each profile starts with 60 time credits. One credit corresponds to one minute. The teacher’s acceptance reserves learner credits for a credit-based swap. Cancellation releases them. Completion settles them. A direct exchange schedules two equal lessons in one appointment.

Pilot measures include profile creation, requested-to-accepted conversion, time until first reply, and successful session completion. This version does not collect analytics.
