# Security and privacy

Digest is built for a single trusted owner on a private machine. Anyone with access to the journal home, an authenticated browser session, a backup or an authorized assistant may be able to read sensitive records. It is not a multi-tenant service. This release has not undergone an independent security audit.

## Reporting a concern

Use [private vulnerability reporting](https://github.com/btesser/digest-oss/security/advisories/new) if available. If it is unavailable, request a private contact channel in a public issue without details. Use only synthetic data to describe the problem. Do not publish working credentials, journal records, photos, reports, exports, unsanitized logs, or details of a live deployment.

## Operating the journal

- Run as a regular user on a trusted, encrypted device. Keep the private home and backups out of source control and cloud-synced project folders.
- Keep the default loopback binding. For remote use, follow [hosting](docs/hosting.md). Browser Basic authentication can be remembered by your browser until that session ends.
- Each [paired phone](mobile/README.md) has access to your journal for up to 90 days. Keep pairing codes private. Revoke a missing phone under **Connections** or use `npm run phone -- --revoke-all`. This also cancels unused codes.
- Separate the authorization for each integration. MCP clients can read and write sensitive data. Treat a sender token with optional outbound access as a read credential too.
- Review what leaves the host before enabling a connection. Connected vendors, an AI service, a calendar provider or a proxy may retain information outside Digest.
- If a key is exposed, revoke it at the source, disconnect the provider and restart the app. Generate a replacement and update only the intended client. For a leaked browser password, rotate it and restart. For exposed backups or sessions, assume their contents may have been read.
- Keep dependencies and the host updated. Never run unreviewed code against a real journal. The privacy screen is a supplement to human review.
