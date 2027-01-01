# Contributing

Use an isolated clone and synthetic examples. Never use a personal journal, live vendor account, or production credentials in tests. Please review [SECURITY.md](SECURITY.md) before opening a public issue.

## Development

Use Node 24.12+ and npm. The app uses Next.js, React, native Node SQLite, Drizzle and Zod. The launcher sets the runtime environment and keeps journal files outside the checkout.

```sh
export DIGEST_HOME="$(mktemp -d)"
export DIGEST_TIMEZONE=UTC
export DIGEST_PORT=4311
npm run dev
```

Stop the dev server before running the following checks. The smoke test builds in the checkout and runs a disposable local server. It does not use a real account or send a journal to an external service.

```sh
npm test
npm run typecheck
npm run smoke
python3 tests/terminal.py
npm audit --audit-level=high
```

- Routes and MCP tools are under `app/`. The single-owner checks live in `proxy.ts`, `app/chatgpt-auth.ts` and `lib/vps-auth.mts`.
- The [mobile projects](mobile/README.md) use the server UI and native device features. Test pairing with a disposable server. Use a new code per device. Never commit signing material or pairing links.
- UI code is in `components/`. Shared validation, importers and calculations are in `lib/`. Keep time-zone changes consistent across browser, server and importers.
- Schema changes need a new ordered SQL migration in `drizzle/`. Keep migrations schema-only and idempotent via the migration ledger. Avoid editing applied migrations.
- Setup, backup and integration orchestration are under `scripts/`. Keep optional credentials out of the build and pass only the settings a child process needs.

## Before a commit

Stage specific files and inspect `git diff --cached` and `git diff --cached --name-status`. Run `npm run privacy` to scan the index. Check each matched item by its position in `git ls-files`. The check allows reviewed source formats and the reviewed web and iPhone application icons. When adding a file type, explicitly review its contents and update the allowlist. Inspect fixtures and comments for personal details even when the check passes.

To enable the local hook for this clone, run `git config --local core.hooksPath .githooks`. It also runs Gitleaks on staged changes when installed. Check your Git author name and email before publishing. CI checks committed files after a push, so local review matters.

Describe the change, how to test it from an empty journal, any new data sent off-device and how to turn it off. Contributions use the repository’s MIT license.
