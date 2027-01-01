import { readdirSync, readFileSync } from "node:fs";
import { sqlite } from "../db/sqlite.mts";

const database = sqlite();
database.exec("CREATE TABLE IF NOT EXISTS digest_migrations (name TEXT PRIMARY KEY)");
for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
  .filter((name) => name.endsWith(".sql"))
  .sort()) {
  database.exec("BEGIN IMMEDIATE");
  try {
    if (!database.prepare("SELECT 1 FROM digest_migrations WHERE name = ?").get(name)) {
      database.exec(readFileSync(new URL(`../drizzle/${name}`, import.meta.url), "utf8"));
      database.prepare("INSERT INTO digest_migrations VALUES (?)").run(name);
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}
