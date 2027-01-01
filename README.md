<p align="center">
  <a href="https://btesser.github.io/digest-oss/">
    <img src="docs/demo/cover.jpg" width="100%" alt="Digest — Your health apps, in one journal. A meal, a fitness band and a room sensor beside two hand-drawn trends.">
  </a>
</p>

<p align="center">
  <strong><a href="https://btesser.github.io/digest-oss/#demo">Try the demo</a></strong>
  &nbsp; · &nbsp; <a href="#integrations">Integrations</a>
  &nbsp; · &nbsp; <a href="#log-by-voice-with-chatgpt">ChatGPT Voice</a>
  &nbsp; · &nbsp; <a href="#start-in-three-commands">Quick start</a>
  &nbsp; · &nbsp; <a href="mobile/README.md">Mobile apps</a>
  &nbsp; · &nbsp; <a href="#add-your-own-integration">Build an integration</a>
</p>

**Digest is a self-hosted food and gut journal that connects your health apps, lab results and home sensors.** Ask a question that takes more than one app to answer. How did you sleep on the warmest nights in your bedroom? What did you eat before a high FoodMarble reading? What changed in the weeks around a lab draw?

Digest lines up your records by date, keeps the source and units, and lets you open the days behind a pattern. When an app has no public API, you can still bring in data through an export, a compatible bridge or an assistant with access to that app.

## Log by voice with ChatGPT

> “I had a bowl of tomato basil soup at 3:15 this afternoon. Log it in Digest and check that it saved.”

1. **Say it once.** With [Digest connected to ChatGPT](docs/connections.md#chatgpt-voice), ask by voice or text. ChatGPT can save the meal, read it back and help correct the portion.
2. **Share it with FoodMarble.** If you enable the outbound feed, your [FoodMarble bridge](docs/connections.md#private-ingestion-endpoints) can pick up the entry. Breath tests and symptom check-ins can flow back into Digest. The public release provides the feeds and receiver. You supply the bridge that talks to FoodMarble.
3. **Ask a follow-up.** “Look at the last 30 days. Compare symptoms after similar lunches, show me the dates you used, and save a report in Digest. Tell me which days are missing readings.”

[Try the voice-log simulation](https://btesser.github.io/digest-oss/?view=chat#demo) · [Explore a connected journal day](https://btesser.github.io/digest-oss/?view=journal#demo)

## See how two measures move together

In the [interactive demo](https://btesser.github.io/digest-oss/#demo), warmer rooms and lower sleep scores appear together. **Switch to Next day** and the correlation changes from −0.75 to −0.45 in the fictional data. WHOOP assigns sleep to the day you woke up, so this change pairs each day’s room temperature with the following night’s sleep.

[![Digest demo comparing Govee room temperature with WHOOP sleep scores across 14 fictional days](docs/demo/correlations.png)](https://btesser.github.io/digest-oss/#demo)

Open **Insights → Correlations** to compare two measures on the same day, the next day or two days later. Digest skips missing pairs and needs at least seven paired days with variation to show Pearson’s r. Check the dates, sample size and gaps before interpreting a pattern. Correlation alone cannot establish cause.

Try a few more questions in your own installation.

- **Meals and digestion** — Compare fermentation scores with symptom intensity, then inspect meal components and linked Throne sessions on those dates.
- **Sleep and air** — Look at Govee temperature and humidity and Levoit particle readings during actual WHOOP sleep windows. Check sensor coverage and compare with the weather outside.
- **Glucose and food** — Compare the glucose rise after meals with similar carb totals. Digest checks for enough Lingo readings before and after each meal.
- **Labs over time** — Import reviewed results, follow a marker across draws and revisit the surrounding journal dates. Lab history preserves original units, methods and report intervals when supplied. [Explore sample labs](https://btesser.github.io/digest-oss/?view=labs#demo).

The demo uses two weeks of fictional journal data and illustrative lab reports. Connections are simulated. Changes stay in your tab until you reset or refresh.

## Integrations

Run `npm run connect` for the guided menu. Each connection is optional. Some require a separate account, export or sender. [Setup and data sharing](docs/connections.md) explains each route.

| Source | What comes together in Digest | How it connects |
| --- | --- | --- |
| **ChatGPT** | Log meals, symptoms and doses. Read journal entries, photos and connected readings. Save reports with sources. | [Read and write via MCP](docs/connections.md#chatgpt-voice) |
| **FoodMarble** | Import breath readings and check-ins. Share eligible meals, symptoms, stool and intake events. | [Two-way with your bridge](docs/connections.md#private-ingestion-endpoints) · outbound off by default |
| **Throne** | Match completed sessions to bowel entries, review ambiguous matches and count linked events once. | [Personal API](docs/connections.md#throne) · every 30 minutes |
| **WHOOP** | Sleep, recovery, HRV, strain and activity | [Scheduled via Totem](docs/connections.md#whoop-via-totem) or [ZIP import](docs/connections.md#file-imports) |
| **Renpho & Apple Health** | Weight, body composition, steps and exercise | [Measurement file](docs/connections.md#measurement-example) or [separately authorized assistant](docs/connections.md#assistant-access-over-mcp) |
| **Lingo** | Glucose traces, daily summaries and meal responses | [CSV or attributed Apple Health readings](docs/connections.md#file-imports) |
| **Function Health, HealthEx & Rythm Health** | Lab history and original report context | [Reviewed archive](docs/connections.md#lab-archive-example) for Function Health and HealthEx · measurements for Rythm |
| **Govee & Levoit** | Indoor temperature, humidity, PM2.5 and purifier activity where available | [Govee API and VeSync](docs/connections.md#indoor-air) · read every 10 minutes |
| **Open-Meteo, Pollen Monitor & Airmine** | Weather, outdoor air quality, pollen and mold forecasts | [Location-based lookups](docs/connections.md#location-and-product-lookups) |
| **Open Food Facts** | Branded ingredients, product details and packaging images | [Optional product lookup](docs/connections.md#location-and-product-lookups) |
| **OpenAI API or Codex CLI** | On-request review of meal and label photos | [Photo review](docs/connections.md#photo-review) |

<details>
<summary>See a day with meals, symptoms and nine connected readings</summary>

[![Wednesday’s sample journal with meals, a symptom, nutrition totals and readings from eight sources](docs/demo/journal.png)](https://btesser.github.io/digest-oss/?view=journal#demo)

</details>

## Add your own integration

Have a device that only exports files? Start with the [working adapter template](scripts/integration-template.mjs). It turns a fictional smart bottle’s daily totals into the same measurement format used by Digest. Import a correction and the original reading updates in place. Registered measures appear in **Connected measurements**, **Daily data** and **Correlations**.

[Build your first integration](docs/integrations.md) covers the shared fields, a disposable test journal, how to register a metric and when to use a private endpoint instead.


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

## Where your data goes

Each installation starts empty and uses SQLite. The journal works without an AI account, wearable or cloud database. Digest listens on the loopback interface by default and stores your journal under **`~/.digest-journal`**, outside the checkout. The launcher ignores ambient provider credentials. Package installation needs network access. Optional services make requests only after you configure them.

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
