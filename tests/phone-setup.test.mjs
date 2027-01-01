import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";

test("phone setup, backups and revocation stay isolated from journal records", async (t) => {
  const home = mkdtempSync(join(tmpdir(), "digest-phone-test-"));
  process.env.DIGEST_HOME = home;
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const { save, token, read, configPath, data, database, snapshots } = await import("../scripts/home.mjs");
  const config = {
    version: 1,
    port: 4310,
    zone: "UTC",
    password: token(),
    connections: {},
  };
  save(configPath, config);
  const run = (args, status = 0) => {
    const child = spawnSync(process.execPath, args, {
      encoding: "utf8",
      env: { ...process.env, DIGEST_DATA_DIR: data },
    });
    assert.equal(child.status, status, child.stderr);
    assert(!child.stdout.includes(config.password));
  };
  const phone = (option, status) => run(["scripts/launch.mjs", "phone", option], status);
  run(["scripts/migrate.mts"]);
  chmodSync(database, 0o600);
  for (const address of [
    "http://example.org",
    "https://example.org/page",
    "https://user@server",
    "https://localhost",
  ]) {
    phone(address, 1);
  }
  assert.equal(read(configPath).origin, undefined);
  phone("https://journal.example.org/");
  assert.equal(read(configPath).origin, "https://journal.example.org");
  const db = new DatabaseSync(database);
  try {
    const hash = () => randomBytes(32).toString("hex");
    db.prepare("INSERT INTO digest_phones VALUES (?,?,?,?,?)").run(
      "one",
      hash(),
      "iPhone",
      Date.now(),
      Date.now() + 50000,
    );
    db.prepare("INSERT INTO digest_phone_pairing VALUES (1,?,?)").run(hash(), Date.now() + 50000);
    run(["scripts/launch.mjs", "backup"]);
    const snapshot = new DatabaseSync(join(snapshots, readdirSync(snapshots)[0], "digest.sqlite"), {
      readOnly: true,
    });
    const count = (source, table) => source.prepare("SELECT count(*) AS n FROM " + table).get().n;
    const tables = ["digest_phones", "digest_phone_pairing"];
    try {
      for (const table of tables) {
        assert.equal(count(snapshot, table), 0);
        assert.equal(count(db, table), 1);
      }
    } finally {
      snapshot.close();
    }
    phone("--revoke-all");
    for (const table of tables) assert.equal(count(db, table), 0);
    phone("--local");
    assert.equal(read(configPath).origin, undefined);
    assert.equal(read(configPath).password, config.password);
  } finally {
    db.close();
  }
});
