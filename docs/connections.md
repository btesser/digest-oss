# Connections

The journal needs no integrations. Run `npm run connect` in a private terminal in the project folder. Pick a service by number or use a command below. Restart Digest after changes. **Connections** in the app can copy the relevant command. There is no shared service account.

For the full list by data source and direction, see the [integration directory](../README.md#integrations). To connect a device with an export and no built-in connector, follow [Add your own integration](integrations.md).

- Start a scheduled import immediately with `npm run sync -- throne` or replace `throne` with the service name. `npm run sync` runs all enabled jobs.
- Check `npm run doctor` after the first run. **Configured** means credentials are present. **Last sync completed** means the last job returned successfully. Verify a date and unit in the journal too.
- Reconnect using the original command. To stop a connection, use `npm run disconnect -- throne` with the appropriate name and restart. Remove any external client authorization separately. Previously imported records remain.
- API keys and account credentials are stored with owner-only permissions in the [private home](maintenance.md). Do not paste them into repository files, command arguments, screenshots or issue reports.

## Scheduled imports

While `npm start` is running, the launcher checks for due jobs shortly after start and every five minutes. Jobs run sequentially. Failed jobs retry after their interval or one hour, whichever is shorter. Stopping Digest stops scheduling. Each integration depends on the provider’s current data format and account access.

### Throne

1. Obtain a personal API token from your own [Throne](https://www.thronescience.com/) account if it has personal API access.
2. Run `npm run connect -- throne` and enter the token at the hidden prompt. The website does not need the token.
3. Run `npm run sync -- throne`. Look under **Connections → Throne** and open a day containing a completed session.

Digest polls the personal sessions API and imports available details every 30 minutes. It rechecks the last 14 days. For ambiguous matches, use the journal’s manual link controls. The integration does not install a phone emulator or collect device-only beta fields. An empty day is not evidence that a sensor reported no activity.

### WHOOP via Totem

For a one-time archive, use the ZIP importer below. For ongoing imports, first connect WHOOP to your own working Totem installation. This adapter requires Python 3.10+, Docker access, and a trusted running Totem container. It expects Node, the MCP SDK, an authenticated local MCP server on port 3000 at `/mcp`, and `MCP_AUTH_TOKEN` inside that container. It calls `whoop_raw`, `whoop_sleep` and `whoop_trend_pack`. A hosted account alone does not satisfy these prerequisites.

Run `npm run connect -- totem`, confirm the container name, then `npm run sync -- totem`. The adapter executes the three read scripts in [scripts/whoop](../scripts/whoop) inside the selected container. It reads recent scores every 12 hours and imports dated summaries. Sleep is grouped by wake day and overlapping workout intervals are counted once. The raw provider token stays in the container. Check a recent scored day in **Insights**. If the container or these tools are unavailable, use the ZIP or assistant import.

### Indoor air

| Command | Requirements | What to check |
| --- | --- | --- |
| `npm run connect -- govee` | Your [Govee developer](https://developer.govee.com/) API key and exactly one supported online cloud thermometer with temperature and humidity capabilities | After `npm run sync -- govee`, compare temperature in °F and humidity in % |
| `npm run connect -- levoit` | One compatible purifier on a VeSync account. Use Python 3.13 with venv and pip. Approve installation of the pinned Python client in the private home. Enter the VeSync email and password when prompted. | After `npm run sync -- levoit`, compare power and any available PM2.5 and filter readings |

Both connectors poll current readings every ten minutes. Neither changes device controls. They do not backfill historical cloud data. VeSync sign-in depends on client support for the account and region. If sign-in needs additional verification, use the vendor app and reconnect. A file import or a sender can supply readings for unsupported setups.

## Location and product lookups

| Command | Inputs and information sent | Frequency |
| --- | --- | --- |
| `npm run connect -- weather` | Approximate latitude and longitude in decimal degrees. Use a nearby city center to avoid sharing your exact address. [Open-Meteo](https://open-meteo.com/) receives coordinates, dates and requested weather and air fields. | Hourly, including the preceding three days |
| `npm run connect -- pollen` | City slug supported by [Pollen Monitor](https://www.pollenmonitor.dev/). The returned time zone must match your journal. | Daily, recent completed days |
| `npm run connect -- allergens` | Full [Airmine](https://airmine.ai/) pollen page URL ending in a slash and the exact location label on that page. The parser checks the page date, location and species table. | Every six hours |
| `npm run connect -- products` | Branded food names and brands are sent to [Open Food Facts](https://world.openfoodfacts.org/). The job can add missing US product details and download packaging images. | Daily |

Check **Connections** and **Insights** for dates and coverage. Weather, air and pollen are estimates for an area. City concentrations and local forecast scores use different units. Unsupported locations or a changed page format may stop a job. Disable it if it repeatedly fails. Check product matches against the package. Open Food Facts data and images are subject to [its reuse terms](https://world.openfoodfacts.org/terms-of-use).

## File imports

Run commands in the project folder. Keep the input files **outside the clone**. The paths below are examples. Back up before importing a whole archive. Use the journal’s time zone consistently. An ISO instant should include its UTC offset or a trailing Z.

| Source | How to import |
| --- | --- |
| Lingo | Export the glucose CSV from your Lingo account. In **Connections → Lingo**, select the CSV, choose date order and time zone, inspect the preview, then import. For unambiguous month-first files, use `npm run import -- lingo ~/Downloads/lingo.csv`. |
| WHOOP archive | `npm run import -- whoop ~/Downloads/whoop.zip` with Python 3.10+. The ZIP must contain `physiological_cycles.csv` and `workouts.csv` at its root. The import replaces the historical dashboard archive. Live readings take priority. |
| Labs | `npm run import -- labs ~/Downloads/labs.json` replaces the archive with a reviewed array in the format below. Use the full export. |
| Apple Health, Renpho, Rythm Health or WHOOP | `npm run import -- measurements ~/Downloads/measurements.json` with normalized readings, up to 5,000 per batch. Raw Apple Health XML is not accepted. |
| Indoor air or FoodMarble | `npm run import -- air ~/Downloads/air.json` or `npm run import -- foodmarble ~/Downloads/breath.json` using the same bodies as the ingestion endpoints below. No sender key is needed for local imports. |

### Measurement example

Use one source ID per reading and keep it stable for corrections. A retry with the same source, ID and metric updates the record. Built-in sources are `apple_health`, `renpho`, `rythm_health` and `totem_whoop`. Registered [custom daily measurements](integrations.md#the-shared-measurement-format) also work through the local importer. Preserve the original units. For Apple Health glucose explicitly attributed to Lingo, use metric `lingo_sensor_glucose`, a timestamp, and `mg/dL` or `mmol/L`.

```json
{"measurements":[{"source":"apple_health","source_id":"example-day","date":"2024-01-02","metric":"step_count","value":1000,"unit":"steps"}]}
```

### Lab archive example

```json
[{"source":"function_health","date":"2024-01-02","marker":"Example marker","value":"5","unit":"units","reference":"2–8","provider":"Example lab"}]
```

The [schema](../lib/lab-archive.mts) accepts `function_health` and `healthex`. Include optional specimen, panel, method and report context only if supported by the report. Rythm readings use the measurement format. For advanced annotations, `npm run import -- lab-notes ~/Downloads/notes.json` expects an object keyed by the exact observation hashes defined in [lab-notes.mts](../lib/lab-notes.mts). Unknown hashes are rejected.

## Private ingestion endpoints

Run `npm run connect -- foodmarble` or `npm run connect -- air`. Store the one-time token in your sender’s secret store. Only its hash is kept by Digest. Restart the server. Use a separate token for each endpoint. Send JSON with an explicit Content-Length, `Content-Type: application/json` and `Authorization: Bearer <token>` to your own server. Use loopback on the same machine, or your own authenticated HTTPS setup for a remote sender.

| POST path | Body and limits |
| --- | --- |
| `/api/air` | Up to 200 readings and 64 KiB. [Schema](../lib/air.mts) |
| `/api/foodmarble` | Up to 500 distinct breath timestamps or 100 symptom groups and 128 KiB. [Breaths](../lib/foodmarble.mts) and [check-ins](../lib/foodmarble-symptoms.mts) |

A POST with `{"readings":[]}` checks access without writing readings. Expect a successful response with zero accepted or changed readings. HTTP 401 indicates an incorrect or stale token, 400 a payload problem. The public release supplies the receiver and local importer. A compatible sender or an export you prepare is needed to get data from FoodMarble. There is no bundled vendor login.

These synthetic examples use Unix milliseconds. Send each object separately.

```json
{"readings":[{"source":"govee","ms":1704153600000,"room_temperature":70,"relative_humidity":45}]}
```
```json
{"readings":[{"ms":1704153600000,"fermentation":2,"hydrogen":null,"methane":null}]}
```
```json
{"checkins":[[{"created":1704153600000,"occurred":1704153600000,"label":"Example","score":2}]]}
```

**Optional outbound access** is off by default. To deliberately allow the FoodMarble key to read selected journal data, set top-level `foodMarbleFrom` in private settings to a UTC activation timestamp. Restart Digest. This grants access to eligible meals, symptoms, stool observations and intake events. POST `{"journalAfter":null}` or `{"careAfter":null}` to the same URL. Persist the returned cursor after each successful delivery and send it as the matching field until `more` is false. See the [meal feed](../lib/foodmarble-feed.mts), [shared plans](../lib/foodmarble-plan.mts) and [care feed and lease](../lib/foodmarble-care.mts). Remove the field and restart to stop outbound reads.

## Photo review

Choose one provider. No review request is required to save an entry.

- `npm run connect -- ai` asks for your own OpenAI API key. The app uses the Responses API. Usage may incur charges. Its internal allowance is an estimate. Check billing with your provider.
- `npm run connect -- codex` requires Python 3.10+ and a signed-in Codex CLI available to the running user. Check `codex login status` first. The adapter runs a temporary read-only CLI review and requires the flags used in [review.py](../scripts/review.py).

Restart, open an entry and request a review only if you consent to sending the selected photos, notes, relevant prior meals, matching food library context and recent review messages to the provider. The CLI option also uses a remote model. Check results before saving. Disconnect the current provider before switching.

## Assistant access over MCP

1. Run `npm run connect -- mcp`, save the one-time token securely and restart.
2. In a compatible Streamable HTTP MCP client on the same machine, add `http://127.0.0.1:4310/mcp` with a Bearer authorization header using that token. It grants **read and write access, including photos**. Never place the token in a URL or prompt.
3. List tools and call `digest_logging_schema` without arguments. Confirm the time zone. For a write test, explicitly ask the client to save an example entry, then read back the returned ID. Delete the example from the journal.
4. A remote assistant needs a reachable HTTPS endpoint and compatible authorization. [Hosting and OAuth](hosting.md) covers this. A local address on your computer is inaccessible to a hosted client.

To bring in Apple Health, Renpho or Totem data through an assistant, authorize those sources separately in the client. The Digest endpoint cannot read those accounts itself. Give the assistant explicit instructions such as the following.

> Read the last seven days of my journal. Import only actual measurements from the sources I have connected, preserving dates, source IDs and units. Deduplicate retries. Save a report with coverage, sample counts, gaps and possible associations. Verify the saved report. Do not infer medication use or diagnoses.

If your client supports scheduling, schedule the same request there. Digest does not schedule a hosted assistant or grant it permission automatically. See [the MCP route](../app/mcp/route.ts) for the full tool list and payloads.

### ChatGPT Voice

Connect Digest as a [custom MCP server in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) where your account and workspace allow it. Use a supported connection and authentication method. See [hosted clients and OAuth](hosting.md#hosted-assistant-clients-and-oauth) for the server requirements. Verify the tools in a regular chat before trying Voice.

1. Start [ChatGPT Voice](https://help.openai.com/en/articles/20001274-chatgpt-voice) with Digest available. If the app is unavailable in that conversation, use [dictation](https://help.openai.com/en/articles/12168547-voice-dictation-faq) in a chat with Digest enabled.
2. Say “Use Digest to log one bowl of tomato basil soup at 3:15 PM today. Read it back and flag any estimated amounts.” Review the requested action and approve it on screen if prompted. Check the journal date, time and serving.
3. With a [FoodMarble bridge](#private-ingestion-endpoints) and outbound sharing enabled, check the destination after the bridge processes the meal. The ChatGPT action writes to Digest. The bridge handles FoodMarble separately.
4. Ask “Compare my WHOOP sleep with Govee room temperature over the last 30 nights. Exclude nights with less than 75% sensor coverage. List the dates, missing nights and sample count. Save the result as a report in Digest.”

The journal tool can read meals, symptoms, Throne sessions, imported measurements, sleep windows, weather, pollen and reports. The standalone Function Health and HealthEx lab archive is viewed in **Insights → Lab history** and is separate from the journal tool’s response. Only share report data with an assistant if you intend to send it to that service.
