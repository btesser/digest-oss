# Add your own integration

Suppose a smart bottle exports a daily water total but has no public API. You want to compare that total with exercise or sleep. You can write a small converter and register the measure once. Digest handles validation, storage, corrections and charts. No server endpoint, provider login or database migration is needed.

| What your integration does | Start here |
| --- | --- |
| Converts an export into one number per metric per day | [Daily adapter template](../scripts/integration-template.mjs) and the walkthrough below |
| Supplies supported Apple Health, Renpho, Rythm or WHOOP readings | [Existing measurement format](connections.md#measurement-example) |
| Delivers FoodMarble or indoor air readings as they arrive | [Private ingestion endpoints](connections.md#private-ingestion-endpoints) |
| Reads and writes journal entries or saves a report with user approval | [MCP tools](connections.md#assistant-access-over-mcp) |

## Try the template in a disposable journal

Run the following from the project root in a new terminal. Use an isolated checkout with no running server. This example sets a temporary journal home and port for this shell only. Keep using the same shell until you finish.

```sh
export DIGEST_HOME="$(mktemp -d)"
export DIGEST_PORT=4311
export DIGEST_TIMEZONE=UTC
npm run setup
```

Create an invented two-day export outside the checkout. The converter accepts an array of daily totals, validates the source fields and writes a new file with owner-only permissions. It refuses to overwrite an existing file.

```sh
cat > "$DIGEST_HOME/bottle.json" <<'JSON'
[
  {"day":"2026-06-08","milliliters":650},
  {"day":"2026-06-09","milliliters":800}
]
JSON

node scripts/integration-template.mjs "$DIGEST_HOME/bottle.json" "$DIGEST_HOME/batch.json"
npm run import -- measurements "$DIGEST_HOME/batch.json"
npm run import -- measurements "$DIGEST_HOME/batch.json"
npm start
```

Open the address printed in the terminal. Sign in as `digest` with the password from setup. In **Insights → Overview → Connected measurements**, set the end date to June 9, 2026. Filter by **custom bottle**. You should see two readings even though you imported the batch twice. In **Insights**, select a period ending June 9 and look for **Water from bottle** under **Daily data**. Correlations need a second measure and at least seven paired days with variation.

To test a correction, stop the server, change 800 to 825 in the input file, convert to a **new** output path and import it. The June 9 row should now read 825 mL. When finished, stop the server and close the test shell. The temporary folder is separate from your regular journal.

## The shared measurement format

The [schema](../lib/import-measurements.mts) validates the whole batch before writing it. Every daily adapter emits the same six fields. Here is the first row from the converter.

```json
{
  "measurements": [
    {
      "source": "custom_bottle",
      "source_id": "2026-06-08",
      "date": "2026-06-08",
      "metric": "custom_bottle_water",
      "value": 650,
      "unit": "mL"
    }
  ]
}
```

- **Source and metric** must match an entry in [the registry](../lib/custom-series.mts). Source names begin with `custom_` and use lowercase letters, numbers and underscores. Start the unique metric name with the full source plus an underscore.
- **Date and source ID** both use the same journal calendar date, `YYYY-MM-DD`. Convert timestamps to the journal time zone before grouping. A corrected value with the same owner, source, ID and metric replaces its predecessor.
- **Value and unit** must be a finite number and the exact registered unit. Normalize units in your adapter. Validate the device’s own bounds there too. Omit missing observations and preserve measured zeroes.
- Emit **1–5,000 rows** in each batch. Duplicate custom metrics on the same day in a batch are rejected. Aggregate repeated samples in your adapter and document whether the value is a mean, total or other summary.

## Register another device

1. Copy [the template](../scripts/integration-template.mjs) to a new file under `scripts/`. Replace its input schema and `toBatch` mapping. Keep the shared `measurementBatch.parse` call. If the upstream device needs authentication, retrieve its export separately with your authorized client.
2. Add one tuple per measure to `customSeries` in [lib/custom-series.mts](../lib/custom-series.mts). The fields are source, unique metric, display name and unit. For example, a daily light meter could add this line.

   ```ts
   ["custom_light", "custom_light_bright_minutes", "Bright light exposure", "min"],
   ```

3. Test a known value, a correction, a missing day, a duplicate day and a wrong unit. [The adapter tests](../tests/integration.test.mjs) cover the format. Run `npm test` and `npm run typecheck`. The [smoke test](../tests/smoke.mjs) also converts a file, imports a correction and checks the dashboard in a disposable server.
4. Restart Digest to rebuild after changing the registry. Convert and import the real file locally. Check the source filter, units and dates before using the new metric in **Insights → Correlations**.

Keep your adapter in a fork or separate development checkout so you can maintain it across updates. The registry contains display metadata only and ships to the browser. Never put records, local paths or credentials there. Imported measurements are private journal data and can be read by authorized MCP clients. Custom series do not add remote write access, automatic polling or vendor write-back.

## When you need two-way sync

An app-specific bridge handles the provider side. For example, the [FoodMarble integration](connections.md#private-ingestion-endpoints) accepts breath readings and symptom groups. With explicit outbound access, a bridge can also request the [journal feed](../lib/foodmarble-feed.mts) or [care feed](../lib/foodmarble-care.mts).

Keep separate credentials for each service. Use stable record identifiers so retries update the intended record. Save a feed cursor only after the destination acknowledges delivery. Test retries and revoked access with invented data. A successful journal write confirms only that Digest saved it. Verify the destination separately.
