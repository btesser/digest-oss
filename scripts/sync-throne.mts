import { readFileSync } from "node:fs";
import { z } from "zod/v3";
import { sqlite } from "../db/sqlite.mts";
import { utcTimestamp } from "../lib/throne-matching.mts";
import { reconcileThrone, recordThroneSync } from "../lib/throne-store.mts";

const session = z.object({
  id: z.string().startsWith("SE-"),
  startTime: z.string(),
  endTime: z.string(),
  updated: z.string(),
  status: z.literal("DONE"),
  hasStool: z.boolean(),
  type: z.enum(["THRONE_DEVICE", "APP_IMAGE", "MANUAL"]),
  scores: z.object({
    gutHealthScore: z.number().nullable().optional(),
    hydrationScore: z.number().nullable().optional(),
    bristolStoolScale: z.number().nullable().optional(),
    bathroomHabitsScore: z.number().nullable().optional(),
  }),
});
const page = z.object({ sessions: z.array(session), nextPageToken: z.string().nullish() });

async function sync() {
  const user = process.env.DIGEST_OWNER_ID;
  const tokenFile = process.env.DIGEST_THRONE_TOKEN_FILE;
  if (!user || !tokenFile) throw new Error("Throne sync needs an owner and server credential file");
  const token = readFileSync(tokenFile, "utf8").trim();
  if (!token) throw new Error("Throne credential is empty");
  const history = process.argv[2] === "--all";
  const end = utcTimestamp(process.argv[3] ?? new Date().toISOString());
  const start = utcTimestamp(
    (history ? undefined : process.argv[2]) ?? new Date(Date.now() - 14 * 86400000).toISOString(),
  );
  if (start >= end || Date.parse(end) - Date.parse(start) > 92 * 86400000) {
    throw new Error("Use an ordered backfill window of at most 92 days");
  }
  const database = sqlite();
  const write = database.prepare(`INSERT INTO throne_sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id,id) DO UPDATE SET started_at=excluded.started_at, completed_at=excluded.completed_at,
      source_type=excluded.source_type, has_stool=excluded.has_stool, scores=excluded.scores, updated_at=excluded.updated_at
    WHERE excluded.updated_at >= throne_sessions.updated_at`);
  const cursors = new Set<string>();
  let cursor: string | undefined;
  do {
    const url = new URL("https://api.thronescience.com/personal/v1/me/sessions");
    url.search = new URLSearchParams(
      history ? { pageSize: "200" } : { startAfter: start, startBefore: end, pageSize: "100" },
    ).toString();
    if (cursor) url.searchParams.set("pageToken", cursor);
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`Throne request failed (HTTP ${response.status})`);
    const result = page.parse(await response.json());
    database.exec("BEGIN IMMEDIATE");
    try {
      for (const row of result.sessions)
        write.run(
          user,
          row.id,
          utcTimestamp(row.startTime),
          utcTimestamp(row.endTime),
          row.type,
          Number(row.hasStool),
          JSON.stringify(row.scores),
          utcTimestamp(row.updated),
        );
      reconcileThrone(user);
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
    cursor = result.nextPageToken || undefined;
    if (cursor && cursors.has(cursor)) throw new Error("Throne pagination repeated a cursor");
    if (cursor) cursors.add(cursor);
  } while (cursor);
}

const owner = process.env.DIGEST_OWNER_ID;
const configuredInterval = Number(process.env.DIGEST_THRONE_SYNC_INTERVAL_MINUTES);
const interval =
  Number.isSafeInteger(configuredInterval) && configuredInterval > 0 ? configuredInterval : null;

try {
  await sync();
  if (owner) recordThroneSync(owner, "success", interval);
  console.log("Throne sync completed");
} catch {
  try {
    if (owner) recordThroneSync(owner, "failed", interval);
  } catch {
    console.error("Could not record Throne sync status");
  }
  console.error("Throne sync failed; the next scheduled run can retry the same window");
  process.exitCode = 1;
}
