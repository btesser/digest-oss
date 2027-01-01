<p align="center">
  <a href="https://btesser.github.io/digest-oss/">
    <img src="docs/demo/cover.jpg" width="100%" alt="Digest — A food and gut journal that stays yours. A bowl of berries and granola beside an open notebook.">
  </a>
</p>

<p align="center">
  <strong><a href="https://btesser.github.io/digest-oss/#demo">Try the live demo</a></strong>
  &nbsp; · &nbsp; <a href="#start-in-three-commands">Quick start</a>
  &nbsp; · &nbsp; <a href="mobile/README.md">iPhone &amp; Android</a>
  &nbsp; · &nbsp; <a href="docs/connections.md">Connections</a>
  &nbsp; · &nbsp; <a href="docs/maintenance.md">Backups</a>
</p>

**Digest is a self-hosted food and gut journal for one person.** Put a breakfast photo, a midmorning symptom and a lunchtime check-in on the same timeline. Look back over the week to compare meals, digestion and sleep.

Your journal starts empty and lives on your computer in SQLite. You can use it without a wearable, an AI account or a cloud database.

## Start in three commands

Install [Node.js 24.12 or newer](https://nodejs.org/) with npm and [Git](https://git-scm.com/downloads) on macOS or Linux. On Windows, work in your Linux home folder in WSL. Run these commands in a private terminal as your regular user.

```sh
git clone https://github.com/btesser/digest-oss.git
cd digest-oss
npm start
```

1. **Wait for the local address.** The first start installs pinned packages, detects your time zone, creates a database, generates a password and builds Digest. Later starts reuse the build.
2. **Sign in at [127.0.0.1:4310](http://127.0.0.1:4310)** on the same computer. Use the username `digest` and the generated password. Save it in a password manager. If you missed it, run `npm run password` in a second private terminal.
3. **Save your first entry.** Choose **Meal or snack** or **How you’re feeling**. Refresh to check that the entry is still there.

Leave the terminal open while you use Digest. Press Ctrl+C to stop it and run `npm start` to return. See [Hosting](docs/hosting.md) for automatic startup and private HTTPS.

<details>
<summary>Starting from a downloaded ZIP?</summary>

Extract the ZIP and open a terminal in the folder containing `package.json`. Run `npm start` and follow the sign-in steps above. For updates, see the [maintenance guide](docs/maintenance.md#updates).

</details>

## Explore a sample week

[Open the interactive demo](https://btesser.github.io/digest-oss/#demo), select Wednesday’s **Berry yogurt bowl** and change the serving size. Watch the daily totals update, then open **Insights** and choose another day from the chart.

[![Interactive demo showing a Wednesday timeline with illustrated meals, a nutrition breakdown and seven days of symptom ratings](docs/demo/journal.png)](https://btesser.github.io/digest-oss/#demo)

The demo is a simplified preview with fictional entries. It runs in your browser without a journal server. **Reset** or refresh to restore the sample week.

## Make it your own

| In Digest | What you can do |
| --- | --- |
| [Journal](docs/journal.md#your-first-day) | Record meals, symptoms, bowel movements and doses. Add a photo or a note while the details are fresh. |
| [Foods](docs/journal.md#foods-photos-and-history) | Save a recipe once, then adjust the portion each time you eat it. Earlier meal records keep their original amounts. |
| [Routine](docs/journal.md#your-first-day) | Set up shortcuts for medicines and supplements. Log each dose separately. |
| [Insights](docs/journal.md#insights) | Compare nutrition, symptoms, measurements and sensor readings over the same dates. Check for gaps before interpreting a pattern. |

### Log from your phone

[Build the iPhone or Android app](mobile/README.md) and run `npm run phone` for setup instructions. Your computer and phone need access to the same private HTTPS address. On the computer, open **Connections → Paired phones → Pair a phone** and scan the one-use code in the app.

Long-press the app icon to start a log or open Routine. Both devices use the same journal, so leave the server running when you log from your phone.

### Connect only what you want

Run `npm run connect` for the guided menu. Choose a service, follow the prompts and restart Digest. Some connections need an existing account, API access or a separate sender. Review [what each connection shares](docs/connections.md) before enabling it.

| Bring into your journal | Guide |
| --- | --- |
| Lingo CSV, WHOOP ZIP, lab history or health measurements | [File imports](docs/connections.md#file-imports) |
| Throne sessions, WHOOP via Totem, Govee or Levoit | [Scheduled imports](docs/connections.md#scheduled-imports) |
| Weather, air quality, pollen or packaged food lookups | [Location and product lookups](docs/connections.md#location-and-product-lookups) |
| FoodMarble or custom indoor air senders | [Private ingestion endpoints](docs/connections.md#private-ingestion-endpoints) |
| Photo review via OpenAI API or Codex CLI | [Photo review](docs/connections.md#photo-review) |
| Assistant logging, Apple Health, Renpho and reports | [MCP setup](docs/connections.md#assistant-access-over-mcp) |

## Where your data goes

Digest listens on the loopback interface by default and stores your journal under **`~/.digest-journal`**, outside the checkout. The launcher ignores ambient provider credentials. Package installation needs network access. Optional services make requests only after you configure them.

> [!IMPORTANT]
> Digest restricts file permissions but **does not encrypt journal files, credentials or backups**. Use a private device account and encrypted storage. Keep the journal folder, exports and personal screenshots out of Git and support tickets.

Digest keeps three rotating daily snapshots on the same disk. Make a [separate backup](docs/maintenance.md#backup-and-restore) in case the disk fails. The JSON export in Settings is useful for inspecting entries. Use a backup for a full restore.

## Keep it running

| Command | Purpose |
| --- | --- |
| `npm run doctor` | Check permissions, dependencies, build, database, photos, port and connections without printing records or secrets. |
| `npm run doctor -- --fix` | With Digest stopped, repair permissions, install missing packages, apply migrations and rebuild as needed. |
| `npm run backup` | Save a manual snapshot of the journal, photos and supported archives. |
| `npm run update` | With Digest stopped, back up, fast-forward a clean Git checkout and rerun setup. |
| `npm run sync` | Run enabled scheduled imports now. |
| `npm run disconnect` | Remove a connection. Restart to apply. Saved records remain. |

[Maintenance and recovery](docs/maintenance.md) covers sign-in issues, private storage, updates and restores.

## Contribute

Read [CONTRIBUTING.md](CONTRIBUTING.md) for development, tests and the privacy screen. Use synthetic examples and report security concerns through [SECURITY.md](SECURITY.md). Digest is available under the [MIT license](LICENSE). Third-party data and services retain their own terms.

Digest is for personal recordkeeping. Entries and estimates can be incomplete. Check original reports before drawing conclusions. Digest does not provide diagnoses, emergency monitoring or medication instructions.
