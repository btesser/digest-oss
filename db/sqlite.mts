import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

let database: DatabaseSync | undefined;

export function dataDirectory(): string {
  const directory = process.env.DIGEST_DATA_DIR;
  if (!directory?.startsWith("/")) throw new Error("Set DIGEST_DATA_DIR to an absolute private path");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  return directory;
}

export function sqlite(): DatabaseSync {
  if (!database) {
    database = new DatabaseSync(join(dataDirectory(), "digest.sqlite"));
    database.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON");
  }
  return database;
}

export function query(sql: string, params: SQLInputValue[], method: string) {
  const statement = sqlite().prepare(sql);
  if (method === "run") return { rows: [], result: statement.run(...params) };
  statement.setReturnArrays(true);
  const rows = statement.all(...params) as unknown as unknown[][];
  return { rows: method === "get" ? rows[0] : rows };
}
