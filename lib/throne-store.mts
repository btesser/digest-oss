import { sqlite } from "../db/sqlite.mts";
import { matchThroneSession, utcTimestamp } from "./throne-matching.mts";

export type ThroneObservation = {
  id: string;
  completedAt: string;
  hasStool: boolean;
  visibleRedDetected?: boolean | null;
  scores: Record<string, number | null>;
  linkedEntryIds: string[];
};

export function reconcileThrone(user: string) {
  const db = sqlite();
  const sessions = db
    .prepare("SELECT id, completed_at, has_stool FROM throne_sessions WHERE user_id = ?")
    .all(user)
    .map((row) => ({
      id: String(row.id),
      kind: row.has_stool ? "stool" : "urine",
      status: "completed",
      completedAt: String(row.completed_at),
    }));
  const notes = db
    .prepare(
      `SELECT e.id, e.occurred_at, e.notes, e.details FROM entries e
    LEFT JOIN throne_links l ON l.entry_id = e.id AND l.user_id = e.user_id
    WHERE e.user_id = ? AND e.kind = 'stool' AND COALESCE(l.manual, 0) = 0`,
    )
    .all(user);
  const write = db.prepare(`INSERT INTO throne_links VALUES (?, ?, ?, 0)
    ON CONFLICT(user_id, entry_id) DO UPDATE SET session_id = excluded.session_id WHERE manual = 0`);
  for (const note of notes) {
    const explicitIds = [
      ...new Set(
        (String(note.notes) + " " + (JSON.parse(String(note.details)).sourceText ?? "")).match(
          /\bSE-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi,
        ) ?? [],
      ),
    ];
    let sessionId: string | null = null;
    try {
      if (explicitIds.length <= 1)
        sessionId = matchThroneSession(
          {
            kind: "stool",
            occurredAt: utcTimestamp(String(note.occurred_at)),
            explicitSessionId: explicitIds[0],
          },
          sessions,
        );
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
    write.run(user, note.id, sessionId);
  }
}

export function throneInsights(user: string, start: string, end: string) {
  const db = sqlite();
  return db
    .prepare(
      `SELECT s.id, s.started_at, s.completed_at, s.has_stool, s.source_type, s.scores, v.detected, v.source AS visible_red_source,
    (SELECT json_group_array(entry_id) FROM throne_links l WHERE l.user_id = s.user_id AND l.session_id = s.id) AS entry_ids
    FROM throne_sessions s
    LEFT JOIN throne_visible_red v ON v.user_id = s.user_id AND v.session_id = s.id AND v.session_updated_at = s.updated_at
    WHERE s.user_id = ? AND s.completed_at >= ? AND s.completed_at < ?
    ORDER BY s.completed_at DESC`,
    )
    .all(user, start, end)
    .map((row) => ({
      id: String(row.id),
      startedAt: String(row.started_at),
      completedAt: String(row.completed_at),
      hasStool: Boolean(row.has_stool),
      source: "throne",
      captureType: row.source_type,
      scores: JSON.parse(String(row.scores)),
      visibleRedDetected: row.detected == null ? null : row.detected === 1,
      visibleRedSource: row.detected == null ? null : String(row.visible_red_source),
      linkedEntryIds: JSON.parse(String(row.entry_ids)),
    }));
}

export type ThroneSyncStatus = {
  lastAttemptAt: string;
  lastSuccessAt: string | null;
  result: "success" | "failed";
  intervalMinutes: number | null;
};

export function throneSyncStatus(user: string): ThroneSyncStatus | null {
  const row = sqlite()
    .prepare(
      `SELECT
    last_attempt_at AS lastAttemptAt, last_success_at AS lastSuccessAt,
    result, interval_minutes AS intervalMinutes
    FROM throne_sync_status WHERE user_id = ?`,
    )
    .get(user);

  return (row as ThroneSyncStatus | undefined) ?? null;
}

export function recordThroneSync(
  user: string,
  result: ThroneSyncStatus["result"],
  intervalMinutes: number | null,
) {
  const at = new Date().toISOString();
  sqlite()
    .prepare(
      `INSERT INTO throne_sync_status VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      last_attempt_at = excluded.last_attempt_at,
      last_success_at = COALESCE(excluded.last_success_at, throne_sync_status.last_success_at),
      result = excluded.result,
      interval_minutes = COALESCE(excluded.interval_minutes, throne_sync_status.interval_minutes)`,
    )
    .run(user, at, result === "success" ? at : null, result, intervalMinutes);
}
