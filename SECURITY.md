# Security

## Identity and access

Supabase Auth issues and rotates live credentials. FastAPI verifies a bearer token with Supabase before using its user ID. OAuth uses a one-time authorization code and a browser-held PKCE verifier. The code is removed from the address bar. The browser stores remembered credentials in local storage and temporary credentials in session storage. This protects against ambient cookie CSRF. Script injection remains a security concern for any token accessible to browser JavaScript. Avoid third-party scripts and render user-supplied text as text. Logout clears the browser state and asks Supabase to revoke that session. Already-issued access tokens remain subject to provider expiry.

The API attaches the verified user ID to its database transaction. The dedicated PostgreSQL role uses row-level security to restrict exchanges, sessions, attachments, notifications, messages, and wallet history. FastAPI enforces action-level authorization. Service-role keys are unnecessary. The live API has no demo sign-in. Demo data lives in a separate SQLite database with synthetic identities. Demo bearer tokens are stored as SHA-256 digests and removed on logout.

## Abuse and content

Sensitive writes have bounded per-process address rate limits. Supabase provider limits also apply to Auth. A deployment with multiple workers needs a shared abuse-control layer. Blocking prevents requests, conversation writes and calls between the two accounts. Earlier messages remain visible to participants. Reports are stored for review, and operator handling is manual.

Attachments are limited to 5 MB. FastAPI checks file signatures, UTF-8 text or the expected internal DOCX/PPTX structure. It rejects macro/embedded Office payload markers. Attachments are returned only through an authenticated participant request. Only supported images display inline. Other files download as octet streams with filename metadata. This is validation and containment. A public service also needs malware scanning, individual storage quotas, deletion and retention policies.

Calls use browser WebRTC. The signaling channel requires membership in an accepted exchange. Media is never recorded. If TURN is configured, the API sends short-lived per-user credentials and keeps the relay’s signing secret on the server. SDP and ICE data are stored in the private signaling tables. A production service should prune signaling and other private records using a documented retention policy.

Report suspected vulnerabilities privately through the repository owner’s established GitHub channel. Include the affected endpoint or commit and a short description. Keep credentials and private member data out of the report.

## Repository audit

A redacted Gitleaks scan of the staged release and accessible Git history found no secrets. The tracked environment files are the two placeholder templates. Local databases, dependencies, build output, uploads, credentials, editor settings and logs are excluded. npm audit and pip-audit reported no known vulnerabilities for the tested dependency sets.
