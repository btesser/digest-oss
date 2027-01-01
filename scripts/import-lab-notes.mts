// Merge only reviewed annotations for exact matches against the private store.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { readFile, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { labArchive, rythmRows } from "../lib/lab-archive.mts";
import { labNotes, observationKey } from "../lib/lab-notes.mts";
const dir = process.env.DIGEST_DATA_DIR,
  owner = process.env.DIGEST_OWNER_ID;
if (!dir || !owner) throw Error("Set DIGEST_DATA_DIR and DIGEST_OWNER_ID");
const db = new DatabaseSync(join(dir, "digest.sqlite"), { readOnly: true });
const archive = await labArchive(dir, owner);
const rows = [...rythmRows(db, owner), ...archive];
db.close();
const keys = new Set(rows.map(observationKey));
const file = join(dir, "lab-notes.json");
const proposed = labNotes.shape.notes.parse(JSON.parse(readFileSync(0, "utf8")));
const incoming = Object.keys(proposed);
if (!incoming.length || incoming.some((k) => !keys.has(k)))
  throw Error("Expected reviewed rows for this owner");
let previous: string | undefined;
try {
  previous = await readFile(file, "utf8");
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
}
const existing = previous ? labNotes.parse(JSON.parse(previous)) : { owner, notes: {} as typeof proposed };
if (existing.owner !== owner) throw Error("Different owner");
let added = 0;
for (const [key, note] of Object.entries(proposed)) {
  const old = existing.notes[key];
  if (old && JSON.stringify(old) !== JSON.stringify(note))
    throw Error("Conflicting report notes. Review before replacing.");
  if (!old) {
    existing.notes[key] = note;
    added++;
  }
}
if (added && process.argv[2] === "--apply") {
  const opts = { mode: 0o600, flag: "wx" };
  const id = randomUUID();
  if (previous) await writeFile(file + "." + id + ".bak", previous, opts);
  const temp = file + "." + id + ".tmp";
  await writeFile(temp, JSON.stringify(existing), opts);
  await rename(temp, file);
}
console.log({ matched: incoming.length, added, applied: process.argv[2] === "--apply" });
