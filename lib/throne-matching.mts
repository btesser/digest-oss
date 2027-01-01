export type ThroneSession = {
  id: string;
  kind: string;
  status: string;
  completedAt: string;
};

export type ThroneNote = {
  kind: string;
  occurredAt: string;
  explicitSessionId?: string;
  manualSessionId?: string | null;
};

const matchWindowMs = 15 * 60 * 1000;

export function utcTimestamp(value: string): string {
  if (!/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new RangeError("Expected an ISO timestamp with a timezone");
  }
  return new Date(value).toISOString();
}

export function matchThroneSession(note: ThroneNote, sessions: ThroneSession[]): string | null {
  if (note.kind !== "stool") return null;
  const eligible = sessions.filter((session) => session.kind === "stool" && session.status === "completed");
  if (note.manualSessionId !== undefined) {
    return eligible.find((session) => session.id === note.manualSessionId)?.id ?? null;
  }

  const noteTime = Date.parse(utcTimestamp(note.occurredAt));
  const candidates = new Map<string, number>();
  for (const session of eligible) {
    const difference = noteTime - Date.parse(utcTimestamp(session.completedAt));
    if (Math.abs(difference) <= matchWindowMs) candidates.set(session.id, difference);
  }
  if (note.explicitSessionId !== undefined) {
    return candidates.has(note.explicitSessionId) ? note.explicitSessionId : null;
  }

  const ranked = [...candidates].sort(
    ([, left], [, right]) => Math.abs(left) - Math.abs(right) || right - left,
  );
  const [first, second] = ranked;
  if (!first || first[1] === second?.[1]) return null;
  return first[0];
}
