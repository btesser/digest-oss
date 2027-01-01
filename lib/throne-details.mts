import type { DatabaseSync } from "node:sqlite";
import { setTimeout as pause } from "node:timers/promises";
import { z } from "zod/v3";
import { utcTimestamp } from "./throne-matching.mts";

const detail = z.object({
  id: z.string(),
  userId: z.string().min(1),
  status: z.literal("DONE"),
  updated: z.string(),
  deletedAt: z.null().optional(),
  startTime: z.string(),
  metrics: z
    .array(
      z.object({
        series: z.string().min(1),
        timestamp: z.string().datetime({ offset: true }),
        value: z.string(),
      }),
    )
    .nullish(),
});

export async function collectDetails(
  db: DatabaseSync,
  owner: string,
  token: string,
  request = fetch,
  wait: () => Promise<void> = () => pause(900),
) {
  if (!owner || !token.trim()) throw new Error("Missing Throne configuration");
  const get = async (path: string) => {
    const res = await request("https://api.thronescience.com/personal/v1/me" + path, {
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Throne detail HTTP ${res.status}`);
    return res.json();
  };
  const visits = db
    .prepare(
      `SELECT s.id, s.updated_at, s.started_at
    FROM throne_sessions s LEFT JOIN throne_details d
      ON s.user_id=d.user_id AND s.id=d.session_id AND d.session_updated_at=s.updated_at
    WHERE s.user_id=? AND d.session_id IS NULL ORDER BY s.started_at DESC LIMIT 300`,
    )
    .all(owner);
  const insert = db.prepare(`INSERT INTO throne_details(user_id,session_id,session_updated_at,detail)
    SELECT user_id,id,updated_at,? FROM throne_sessions WHERE user_id=? AND id=? AND updated_at=?
    ON CONFLICT(user_id,session_id) DO UPDATE SET session_updated_at=excluded.session_updated_at,
    detail=excluded.detail, fetched_at=CURRENT_TIMESTAMP`);
  const result = { saved: 0, samples: 0, skipped: 0 };
  if (!visits.length) return result;
  const me = z.object({ id: z.string().min(1) }).parse(await get(""));
  for (const row of visits) {
    if (!/^SE-[\da-f-]{36}$/i.test(String(row.id))) throw new Error("Invalid session ID");
    await wait();
    const body = await get("/sessions/" + row.id);
    const parsed = detail.safeParse(body);
    if (!parsed.success) {
      result.skipped++;
      continue;
    }
    const entry = parsed.data;
    if (entry.userId !== me.id || entry.id !== row.id || utcTimestamp(entry.startTime) !== row.started_at) {
      throw new Error("Throne session mismatch");
    }
    if (
      utcTimestamp(entry.updated) !== row.updated_at ||
      !insert.run(JSON.stringify(body), owner, row.id, row.updated_at).changes
    ) {
      result.skipped++;
      continue;
    }
    result.saved++;
    result.samples += entry.metrics?.length ?? 0;
  }
  return result;
}

export function readDetails(db: DatabaseSync, owner: string, id: string) {
  const row = db
    .prepare(
      `SELECT s.id, s.updated_at, d.detail, a.readings, v.detected, v.source
    FROM throne_sessions s
    LEFT JOIN throne_details d ON d.user_id=s.user_id AND d.session_id=s.id AND d.session_updated_at=s.updated_at
    LEFT JOIN throne_android_details a ON a.user_id=s.user_id AND a.session_id=s.id AND a.session_updated_at=s.updated_at
    LEFT JOIN throne_visible_red v ON v.user_id=s.user_id AND v.session_id=s.id AND v.session_updated_at=s.updated_at
    WHERE s.user_id=? AND s.id=?`,
    )
    .get(owner, id);
  if (!row) return null;
  const personal = row.detail ? JSON.parse(String(row.detail)) : null;
  if (personal) delete personal.userId;
  return {
    id: row.id,
    updated: row.updated_at,
    personal,
    android: row.readings ? JSON.parse(String(row.readings)) : null,
    visibleRedDetected: row.detected == null ? null : row.detected === 1,
    visibleRedSource: row.detected == null ? null : row.source,
  };
}
