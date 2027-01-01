import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { entries } from "@/db/schema";
import { measurementBounds } from "./measurement-window.mts";
import { entryTimeOrder, parseEntry } from "./server";
import { throneInsights } from "./throne-store.mts";

// Use local midnight boundaries, including 23- and 25-hour days. Only return
// records for this owner, independent of the page currently loaded in Journal.
export async function journalWindow(user: string, start: string, end: string) {
  const [, , from, to] = measurementBounds(start, end);
  const rows = await getDb()
    .select()
    .from(entries)
    .where(
      and(
        eq(entries.userId, user),
        sql`julianday(${entries.occurredAt}) >= julianday(${from}) AND julianday(${entries.occurredAt}) < julianday(${to})`,
      ),
    )
    .orderBy(...entryTimeOrder);
  return { entries: rows.map(parseEntry), throneSessions: throneInsights(user, from, to) };
}
