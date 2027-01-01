import { drizzle } from "drizzle-orm/sqlite-proxy";
import type { SQLInputValue } from "node:sqlite";
import { query, sqlite } from "./sqlite.mts";
import * as schema from "./schema";

const database = drizzle(
  async (sql, params, method) => query(sql, params as SQLInputValue[], method) as { rows: unknown[] },
  async (queries) => {
    const connection = sqlite();
    connection.exec("BEGIN IMMEDIATE");
    try {
      const results = queries.map(
        ({ sql, params, method }) => query(sql, params as SQLInputValue[], method) as { rows: unknown[] },
      );
      connection.exec("COMMIT");
      return results;
    } catch (error) {
      connection.exec("ROLLBACK");
      throw error;
    }
  },
  { schema },
);

export function getDb() {
  return database;
}
