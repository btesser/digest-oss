import { readFile, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { archiveRows } from "../lib/lab-archive.mts";
import { dataDirectory } from "../db/sqlite.mts";

// Replace only a reviewed, full export. Keep a backup of the previous archive.
const owner = process.env.DIGEST_OWNER_ID;
if (!owner || !process.argv[2])
  throw new Error("Supply DIGEST_OWNER_ID, DIGEST_DATA_DIR and the reviewed JSON file path");
const rows = archiveRows.parse(JSON.parse(await readFile(process.argv[2], "utf8")));
if (!rows.length) throw new Error("No rows");
const file = join(dataDirectory(), "lab-archive.json");
const id = randomUUID();
try {
  const previous = await readFile(file, "utf8");
  if (JSON.parse(previous).owner !== owner) throw new Error("Different archive owner");
  await writeFile(file + "." + id + ".bak", previous, { mode: 0o600, flag: "wx" });
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
const temp = file + "." + id + ".tmp";
await writeFile(temp, JSON.stringify({ owner, rows }), { mode: 0o600, flag: "wx" });
await rename(temp, file);
console.log("Saved", rows.length, "lab observations");
