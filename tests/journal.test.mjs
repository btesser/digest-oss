import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { parseLingo } from "../lib/lingo-csv.mts";
import { airBatch, importAir } from "../lib/air.mts";
import { importMeasurements } from "../lib/import-measurements.mts";
import { breathBatch, importBreaths } from "../lib/foodmarble.mts";
import { symptomBatch, importSymptoms } from "../lib/foodmarble-symptoms.mts";
import { serverEnv, token, read, hash } from "../scripts/home.mjs";

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), "digest-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function run(dir, ...args) {
  const result = spawnSync(process.execPath, args, {
    encoding: "utf8",
    env: {
      ...process.env,
      DIGEST_HOME: dir,
      DIGEST_OWNER_ID: "local",
      DIGEST_DATA_DIR: join(dir, "data"),
      NEXT_PUBLIC_DIGEST_TIMEZONE: "UTC",
    },
  });
  return { status: result.status, log: result.stdout + result.stderr };
}

test("launcher isolates the server from ambient credentials and personal settings", () => {
  const prior = process.env.OPENAI_API_KEY;
  try {
    process.env.OPENAI_API_KEY = token();
    const c = { password: token(), port: 4310, zone: "UTC", connections: {} };
    const env = serverEnv(c);
    assert.equal(env.OPENAI_API_KEY, undefined);
    assert.equal(env.DIGEST_BRIDGE_MCP_SHA256, undefined);
    assert.equal(env.DIGEST_LOGIN_SHA256, hash(c.password));
    assert.equal(env.DIGEST_WEB_ORIGIN, "http://127.0.0.1:4310");
    assert(!JSON.stringify(env).includes(c.password));
  } finally {
    if (prior) process.env.OPENAI_API_KEY = prior;
    else delete process.env.OPENAI_API_KEY;
  }
});

test("never creates journal data in the checkout, even through symlinks", async (t) => {
  const dir = workspace(t);
  const { symlinkSync } = await import("node:fs");
  symlinkSync(process.cwd(), join(dir, "repo"));
  for (const path of [process.cwd(), join(dir, "repo", "public", "example-data")]) {
    const result = run(path, "scripts/digest.mjs", "setup");
    assert.notEqual(result.status, 0);
    assert.match(result.log, /outside the checkout/);
  }
});

test("time zones include non-hour offsets, gaps and repeated wall times", () => {
  for (const [zone, expected] of [
    ["UTC", "+00:00"],
    ["Asia/Kathmandu", "+05:45"],
    ["Australia/Adelaide", "+10:30"],
  ]) {
    const code =
      "import {journalDate} from './lib/journal-date.mts'; import {readingTime} from './lib/lingo-csv.mts'; const s=journalDate(Date.UTC(2024,0,1)); if(readingTime(s.slice(0,19),'MDY','journal')!==Date.UTC(2024,0,1)) process.exit(1); console.log(s.slice(-6))";
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
      encoding: "utf8",
      env: { ...process.env, NEXT_PUBLIC_DIGEST_TIMEZONE: zone },
    });
    assert.equal(result.stdout.trim(), expected);
  }
  const code =
    "import {readingTime as r} from './lib/lingo-csv.mts';if(r('2024-10-27 02:30','MDY','journal')!==null || !Number.isNaN(r('2024-03-31 02:30','MDY','journal')))process.exit(1)";
  assert.equal(
    spawnSync(process.execPath, ["--input-type=module", "-e", code], {
      env: { ...process.env, NEXT_PUBLIC_DIGEST_TIMEZONE: "Europe/Paris" },
    }).status,
    0,
  );
});

test("glucose preview rejects conflicting duplicates and ignores unrelated columns", () => {
  const text = "Reading date,Glucose mg/dL,Notes\n2024-01-02 12:00Z,100,synthetic\n";
  const result = parseLingo(text + "2024-01-02 12:00Z,100,other");
  assert.equal(result.duplicates, 1);
  assert.equal(result.readings.length, 1);
  assert(!JSON.stringify(result).includes("synthetic"));
  assert.throws(() => parseLingo(text + "2024-01-02 12:00Z,110,other"));
});

test("migrations and local health imports can be safely repeated", (t) => {
  const dir = workspace(t);
  const migrate = () => assert.equal(run(dir, "scripts/migrate.mts").status, 0);
  migrate();
  migrate();
  const db = new DatabaseSync(join(dir, "data", "digest.sqlite"));
  t.after(() => db.close());
  const ms = Date.UTC(2024, 0, 2);
  const measurements = [
    {
      source: "apple_health",
      source_id: "example",
      date: "2024-01-02",
      metric: "step_count",
      value: 1000,
      unit: "steps",
    },
  ];
  for (let i = 0; i < 2; i++) {
    importMeasurements(db, "local", { measurements });
    importAir(
      db,
      "local",
      airBatch.parse({ readings: [{ source: "govee", ms, room_temperature: 70, relative_humidity: 45 }] }),
    );
    importBreaths(
      db,
      "local",
      breathBatch.parse({ readings: [{ ms, fermentation: 2, hydrogen: null, methane: null }] }),
    );
    importSymptoms(
      db,
      "local",
      symptomBatch.parse({ checkins: [[{ created: ms, occurred: ms, label: "example", score: 2 }]] }),
    );
  }
  assert.equal(db.prepare("select count(*) as n from measurements").get().n, 4);
  assert.equal(db.prepare("select count(*) as n from entries").get().n, 1);
  assert.throws(() =>
    importMeasurements(db, "local", { measurements: [{ ...measurements[0], date: "bad" }] }),
  );
  assert.equal(db.prepare("select count(*) as n from measurements").get().n, 4);
});

test("invalid settings fail closed, without echoing secrets or silently resetting", (t) => {
  const dir = workspace(t);
  const path = join(dir, "settings.json");
  const secret = token();
  writeFileSync(path, '{"password":"' + secret + '"', { mode: 0o600 });
  const result = run(dir, "scripts/digest.mjs", "doctor", "--fix");
  assert.notEqual(result.status, 0);
  assert(!result.log.includes(secret));
  assert(!existsSync(join(dir, "data")));
  assert.throws(() => read(path));
  chmodSync(path, 0o644);
  assert.match(run(dir, "scripts/digest.mjs", "doctor").log, /permissions/);
});

test("cloud sensor units and status are checked before importing a sample", async () => {
  const { sample } = await import("../scripts/sync-govee.mts");
  const caps = [
    { instance: "online", state: { value: true } },
    { instance: "sensorTemperature", state: { value: 20, unit: "C" } },
    { instance: "sensorHumidity", state: { value: 40 } },
  ];
  assert.equal(sample("test", caps).readings[0].room_temperature, 68);
  caps[1].state.unit = "?";
  assert.throws(() => sample("test", caps));
  caps[0].state.value = false;
  assert.throws(() => sample("test", caps));
});
