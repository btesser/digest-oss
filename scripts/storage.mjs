import { DatabaseSync, backup } from "node:sqlite";
import { join, resolve } from "node:path";
import { existsSync, copyFileSync, readdirSync, lstatSync, renameSync, rmSync, statSync } from "node:fs";
import {
  database,
  data,
  snapshots,
  home,
  configPath,
  folder,
  initialize,
  save,
  read,
  token,
  requireThat,
} from "./home.mjs";

export const migrations = () =>
  readdirSync("drizzle")
    .filter((name) => name.endsWith(".sql"))
    .sort();
export function inspect(file = database) {
  requireThat(
    existsSync(file),
    "Database missing. Check DIGEST_HOME and restore your last backup if needed.",
  );
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    requireThat(
      db.prepare("PRAGMA quick_check").get().quick_check === "ok",
      "SQLite check failed. Restore a backup into a new home.",
    );
    const applied = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='digest_migrations'")
      .get()
      ? new Set(
          db
            .prepare("SELECT name FROM digest_migrations")
            .all()
            .map((row) => row.name),
        )
      : new Set();
    requireThat(
      [...applied].every((name) => migrations().includes(name)),
      "This journal needs a newer Digest version.",
    );
    const pending = migrations().filter((name) => !applied.has(name));
    if (!pending.length) {
      for (const name of [
        "entries",
        "photos",
        "preferences",
        "measurements",
        "foods",
        "reports",
        "substances",
        "digest_passkeys",
        "digest_phones",
        "digest_phone_pairing",
      ])
        db.prepare("SELECT 1 FROM " + name + " LIMIT 0").all();
      requireThat(!db.prepare("PRAGMA foreign_key_check").get(), "Database references failed validation.");
    }
    return pending;
  } finally {
    db.close();
  }
}

function checkPhotos(folderPath) {
  const db = new DatabaseSync(join(folderPath, "digest.sqlite"), { readOnly: true });
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='photos'").get()) return;
    for (const { object_key: key } of db.prepare("SELECT object_key FROM photos").iterate()) {
      requireThat(
        /^photos\/[a-f0-9-]{36}$/i.test(key) &&
          existsSync(join(folderPath, key)) &&
          lstatSync(join(folderPath, key)).isFile() &&
          statSync(join(folderPath, key)).size > 0,
        "A referenced photo is missing. Check your private backup.",
      );
    }
  } finally {
    db.close();
  }
}
export function checkFiles() {
  checkPhotos(data);
}

const archives = ["lab-archive.json", "lab-notes.json", "food-aliases.json", "whoop-archive.json"];
function copyRecords(from, to) {
  function copy(file) {
    requireThat(lstatSync(join(from, file)).isFile(), "Unexpected file in the journal.");
    copyFileSync(join(from, file), join(to, file));
  }
  for (const file of archives) if (existsSync(join(from, file))) copy(file);
  for (const name of ["photos", "foodmarble-plans"]) {
    const dir = join(from, name);
    if (!existsSync(dir)) continue;
    requireThat(lstatSync(dir).isDirectory(), "Expected a private directory.");
    folder(join(to, name));
    for (const file of readdirSync(dir)) {
      if (name === "photos" ? /^[a-f0-9-]{36}$/i.test(file) : /^[a-f0-9]{64}\.json$/.test(file))
        copy(join(name, file));
    }
  }
  checkPhotos(to);
}

export async function snapshot(c, automatic = false) {
  folder(snapshots);
  const date = new Date().toISOString().replace(/:/g, "-");
  const name = automatic ? "daily-" + date.slice(0, 10) : "manual-" + date;
  const target = join(snapshots, name);
  if (automatic && existsSync(target)) return;
  inspect();
  const stage = join(snapshots, ".pending-" + token());
  folder(stage);
  try {
    const file = join(stage, "digest.sqlite");
    const source = new DatabaseSync(database, { readOnly: true });
    try {
      await backup(source, file);
    } finally {
      source.close();
    }
    const db = new DatabaseSync(file);
    try {
      db.exec("PRAGMA secure_delete=ON");
      for (const table of [
        "digest_passkeys",
        "digest_browser_sessions",
        "digest_passkey_challenges",
        "digest_phones",
        "digest_phone_pairing",
      ])
        if (db.prepare("SELECT 1 FROM sqlite_master WHERE name=?").get(table))
          db.exec("DELETE FROM " + table);
      db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    } finally {
      db.close();
    }
    inspect(file);
    copyRecords(data, stage);
    save(join(stage, "snapshot.json"), { version: 1, zone: c.zone });
    renameSync(stage, target);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  if (automatic) {
    const daily = readdirSync(snapshots)
      .filter((s) => /^daily-\d{4}-\d{2}-\d{2}$/.test(s))
      .sort();
    for (const old of daily.slice(0, -3)) rmSync(join(snapshots, old), { recursive: true });
  } else console.log("Saved a private backup in the backups folder as " + name);
}

export function restore(path) {
  requireThat(
    path && !existsSync(data) && !existsSync(configPath),
    "Use npm run restore -- /path/to/snapshot with an empty DIGEST_HOME. Existing journals cannot be overwritten.",
  );
  const src = resolve(path);
  const meta = read(join(src, "snapshot.json"));
  requireThat(
    meta.version === 1 && meta.zone && lstatSync(join(src, "digest.sqlite")).isFile(),
    "Invalid Digest backup.",
  );
  inspect(join(src, "digest.sqlite"));
  const c = initialize(false, meta.zone);
  const stage = join(home, "restore-" + token());
  folder(stage);
  try {
    copyFileSync(join(src, "digest.sqlite"), join(stage, "digest.sqlite"));
    copyRecords(src, stage);
    inspect(join(stage, "digest.sqlite"));
    renameSync(stage, data);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  console.log("Restored journal. Connections are off. Run npm start.");
  return c;
}
