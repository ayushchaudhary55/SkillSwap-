# Product requirements

SkillSwap serves people who want practical, peer-led lessons and have knowledge they can share. A developer can find a designer who wants to learn Python, or use time credits to learn photography even if the photographer wants a different skill.

## User journeys

| Journey | Acceptance criteria |
| --- | --- |
| Browse | Visitors can search by skill or member and filter by category. Results show proficiency, biography and availability. |
| Become a member | A valid email and password open an account. The member can publish and edit their offers, interests and availability. |
| Discover complementary skills | Signed-in members see ranked matches and the skills behind each recommendation. |
| Start an exchange | A learner chooses a listed skill, selects a mutual or credit exchange, and picks a duration. The teacher decides whether to accept or decline. |
| Coordinate | Accepted participants can message and negotiate a date. The other member confirms a proposed time. |
| Finish an exchange | After the scheduled end, both members mark completion. Only then can each publish one review of the other. |
| Check the wallet | The dashboard shows available and reserved minutes and their transaction history. |

## Product rules

- Each member starts with 60 minutes once they save their first profile.
- Direct swaps schedule two equal-length lessons in one appointment. Durations are 15–120 minutes per lesson in 15-minute increments.
- Accepted credit requests reserve the learner’s minutes. Cancellation releases them. Completion spends the reservation and credits the teacher.
- Availability in a profile is a public description. Appointment time is entered in the device’s time zone and stored in UTC.
- An accepted exchange can be cancelled by either participant. A pending request can be cancelled by its sender. Completed exchanges are final.

A successful pilot should measure how many members publish a profile, get an accepted request, and complete their first exchange. This version collects no product analytics. Open questions for a pilot include no-show handling, moderation and how members prefer to schedule multi-lesson swaps.
