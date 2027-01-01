# Maintenance and recovery

Use a terminal in the repository as the same operating-system user who runs the journal. If you chose a custom `DIGEST_HOME`, export that absolute path before every command. An unexpected empty journal often means the command ran under another account or home.

## Doctor

```sh
npm run doctor
```

Doctor checks the runtime, dependency versions, build fingerprint, private permissions, SQLite integrity and migration names, referenced photos, loopback port and connection status. It exits nonzero on a failed check. It never sends a password to a service it discovers on the port. A configured provider may still need a live sync. Doctor does not fetch health records from providers.

Stop the server with Ctrl+C or remove its login service before running repairs.

```sh
npm run doctor -- --fix
npm start
```

Repair can create an empty first installation, tighten permissions on known private paths, reinstall missing packages, take a pre-migration snapshot, apply missing migrations, and rebuild stale output. It refuses to replace malformed settings or reset a missing database from an initialized journal. It cannot recover deleted records or reauthorize a provider.

| Symptom | Try this |
| --- | --- |
| Node or SQLite unavailable | Check `node -v` and `npm -v`. Install Node 24.12+ with npm. Some Node versions print an experimental SQLite warning. A warning alone does not mean setup failed. |
| Cannot install or build | Check free space, registry access and ownership. Retry repair. For damaged build output, run `npm run build`. Use a new clone for damaged dependencies. Point it at the same private home with the original instance stopped. |
| Port already used | Run doctor. If Digest is already running, open it. Otherwise stop the other service or change the numeric `port` in private settings and restart. |
| Password rejected | Run `npm run password` in a private terminal. Use username `digest`. To replace the password, run `npm run password -- --rotate` and restart. Open a fresh browser session to clear cached Basic credentials. Rotation leaves passkeys and paired phones unchanged. Use `npm run phone -- --revoke-all` to disconnect all phones and cancel pending codes. |
| Changes fail with an origin error | Use exactly the URL printed by the launcher. For HTTPS, check [the proxy and origin](hosting.md). Keep path prefixes out of the origin. |
| Data missing or a photo unavailable | Stop writes and preserve the entire private folder. Check for the correct home and user. Restore a known good backup in a separate folder. |
| Sync failed or delayed | Run `npm run sync -- SERVICE` with a scheduled service name, verify the provider account, then reconnect and restart. For sender keys, update the sender too. |
| Date or chart looks wrong | Verify the source offset and the journal time zone. Keep a stable journal zone once data is imported. Repeated or nonexistent local times may require explicit offsets. |
| Damaged settings | Keep a private copy before editing. Restore a valid copy or restore the journal into a new home. Never paste the file into a support request. |

## Private home

The default is `~/.digest-journal`. Choose a different empty folder with `export DIGEST_HOME="$HOME/my-private-journal"`. Do not put the home inside the project or point it at an existing deployment. The launcher uses a dedicated owner and prevents accidentally loading environment files from the checkout.

- `settings.json` contains the sign-in password, time zone, port and optional credentials. Service token files and sync status live alongside it. Protect this directory as carefully as your journal.
- `data/` contains SQLite, photos, incoming archives and optional food aliases. Use local storage that supports file locks and owner permissions.
- `backups/` holds snapshots. The launcher uses mode 0700 for its private folders and 0600 for settings. Keep operating-system and backup encryption enabled where available.

Before **first** start only, `DIGEST_TIMEZONE` can specify an IANA zone such as `Europe/Paris` or `UTC` and `DIGEST_PORT` can change the default port. Later starts use saved settings. Running `npm run setup` prepares the install without starting a server.

## Backup and restore

```sh
npm run backup
```

The command prints a snapshot folder name. Copy that entire folder from the private home's `backups` directory to separate encrypted storage. Each snapshot uses the SQLite backup API, verifies the database and photos, and includes supported archives, aliases and FoodMarble plans. Database and photo files are copied separately. For a migration, stop writes first. A failed photo check aborts the snapshot.

While the production server runs it saves at most one automatic snapshot per UTC day, retaining the latest three. Manual snapshots and earlier imported archive copies can contain deleted data and are retained until you remove them. Check disk space. Credentials, passkeys and active sessions are excluded. The JSON export in Settings is for inspecting records and is not a restorable snapshot.

To recover, stop Digest and pick a **new, empty** destination. Substitute the real snapshot folder path.

```sh
export DIGEST_HOME="$HOME/digest-recovered"
npm run restore -- "$HOME/.digest-journal/backups/REPLACE_WITH_SNAPSHOT_NAME"
npm run setup
npm run doctor
npm start
```

Save the new login. Check a few entries and photos before reconnecting services. Keep using the same `DIGEST_HOME` in later shells. The old journal remains untouched.

## Updates

With the server stopped and a clean clone on the main branch, run `npm run update` followed by `npm start`. The updater snapshots the current journal and uses a fast-forward Git pull. It never discards local changes. A ZIP install can use a fresh extracted release with the same private home. Do not run multiple versions against the same journal. Restoring code alone cannot reverse a database migration. Use a separate restored snapshot when rolling back.
