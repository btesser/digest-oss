# Digest

A self-hosted food and gut journal for one person. Log a meal, attach a photo, record symptoms, and compare your timeline with sleep, glucose, workouts, or air quality. The journal works without an AI account, wearable, or cloud database.

**[Connect a service](docs/connections.md)** · **[Use the journal](docs/journal.md)** · **[Back up or repair](docs/maintenance.md)** · **[iPhone & Android](mobile/README.md)** · **[Hosting](docs/hosting.md)**

## Start in three commands

Install [Node.js](https://nodejs.org/) 24.12 or newer with npm and [Git](https://git-scm.com/downloads) on macOS or Linux. On Windows use a Linux home folder in WSL. Run these commands in a private terminal as your normal user.

```sh
git clone https://github.com/btesser/digest-oss.git
cd digest-oss
npm start
```

Using a downloaded ZIP? Extract it, open a terminal in the folder containing `package.json` and run `npm start`.

1. The first start installs pinned packages, generates a password, detects the computer’s time zone, creates a SQLite database, and builds the app. Give it a few minutes. Later starts reuse the build.
2. Open **[http://127.0.0.1:4310](http://127.0.0.1:4310)** on the same computer. Use the username **digest** and the generated password. Save it in a password manager. Run `npm run password` in a second private terminal if you missed it.
3. Choose **Meal or snack** or **How you’re feeling** and save an entry. Refresh to check that it persisted. **Settings** lets you personalize logging shortcuts. **Connections** shows optional integrations and their setup commands.

Leave the terminal open while using Digest. Press Ctrl+C to stop it, then run `npm start` again whenever you want. For automatic startup, see [hosting](docs/hosting.md).

## Log from your phone

[Install Digest for iPhone or Android](mobile/README.md) and open **Connections → Pair a phone** on your computer. Scan the one-use code in the app. The apps need a private HTTPS address reachable from both devices. Run `npm run phone` for setup instructions.

Long-press the app icon to start a log or open Routine. The journal shows shortcuts for current and as-needed items and the latest event you recorded today. Both devices use the same server, so keep it online when logging.

## Connect only what you want

Run **`npm run connect`** for a guided menu. Choose a service, follow the prompts, then restart Digest. Credentials stay in the private journal folder. Some providers require an existing account, API access, or a separate sender.

| What you want | Where to start |
| --- | --- |
| Meals, labels, recipes, photos, routines, stool and symptom logs | [Journal guide](docs/journal.md) |
| Lingo CSV, WHOOP ZIP, lab history or health measurements | [File imports](docs/connections.md#file-imports) |
| Throne sessions, WHOOP via Totem, Govee or Levoit | [Scheduled imports](docs/connections.md#scheduled-imports) |
| Weather, air quality, pollen, or packaged food lookups | [Location and product lookups](docs/connections.md#location-and-product-lookups) |
| FoodMarble or custom indoor air senders | [Private ingestion endpoints](docs/connections.md#private-ingestion-endpoints) |
| Photo review via OpenAI API or Codex CLI | [Photo review](docs/connections.md#photo-review) |
| Assistant logging, Apple Health, Renpho and reports | [MCP setup](docs/connections.md#assistant-access-over-mcp) |

## Keep it running

| Command | What happens |
| --- | --- |
| `npm run doctor` | Check setup, permissions, installed packages, build, database, photos, port and enabled connections. No record contents or secrets in the diagnostic summary. |
| `npm run doctor -- --fix` | With the server stopped, repair private permissions, install missing packages, apply pending migrations and rebuild when needed. |
| `npm run backup` | Save a manual snapshot of the journal, photos and supported archives. |
| `npm run update` | With the server stopped, back up, fast-forward a clean Git checkout and rerun setup. |
| `npm run sync` | Run enabled scheduled imports now. |
| `npm run disconnect` | Remove an integration. Restart to apply. Saved records remain. |

## Where your data goes

Digest listens on the loopback interface by default. Each installation starts empty and stores data under **`~/.digest-journal`**, outside the source tree. The startup script ignores ambient provider credentials. It needs network access for package installation. Optional integrations send requests only after you configure them.

Records, credentials and backups are ordinary files with restricted permissions. They are **not encrypted by Digest**. Use a private device account and encrypted storage. Keep this directory, exports and screenshots out of version control and support tickets. Three rotating daily snapshots stay on the same disk. Keep a [separate backup](docs/maintenance.md#backup-and-restore) for disk failure.

Digest is a personal recordkeeping tool. Entries, estimates, and patterns can be incomplete. Use your source reports for verification. Digest does not provide diagnoses, emergency monitoring or medication instructions.

## Contribute

Read [CONTRIBUTING.md](CONTRIBUTING.md) for development, tests, and the privacy screen. Report security concerns using [SECURITY.md](SECURITY.md). The source is available under the [MIT license](LICENSE). Provider services and third-party data keep their own terms.
