import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod/v3";

export const careRequest = z
  .object({
    careAfter: z
      .object({ updated: z.string().datetime(), key: z.string().min(1).max(140) })
      .strict()
      .nullable(),
  })
  .strict();
type Cursor = z.infer<typeof careRequest>["careAfter"];
const short = z.string().trim().max(180);
const quantity = z.number().finite().nonnegative().nullish();
const dose = z.object({
  amountPerUnit: quantity,
  amountUnit: short.optional(),
  numberOfUnits: quantity,
  unitName: short.optional(),
});
const substance = z.object({
  id: short.optional(),
  name: short.optional(),
  substanceId: short.optional(),
  change: short.optional(),
  doseRecord: dose.optional(),
  doseAmount: quantity,
  doseUnit: short.optional(),
});
const details = substance.extend({
  medication: short.optional(),
  substanceCategory: short.optional(),
  intakeId: short.optional(),
  linkedMealId: short.nullish(),
  supplements: z.array(substance).max(20).optional(),
  enzymeConfirmed: z.boolean().optional(),
  enzymeCount: z.number().int().min(0).max(100).nullish(),
  fodzyme: z.boolean().nullish(),
  lactaid: z.boolean().nullish(),
  meal: z.object({ consumption: short }).optional(),
});
type Intake = z.infer<typeof substance>;
type Event =
  | { key: string; occurred: number; kind: "stool"; score: number | null; aliases: string[] }
  | {
      key: string;
      occurred: number;
      kind: "medication";
      name: string;
      amount: number | null;
      unit: string;
    };
const allowed = new Set(["medicine", "supplement", "peptide"]);
function identifier(key: string) {
  return createHash("sha256")
    .update("digest:care:v1:" + key)
    .digest("hex");
}
function standard(name: string) {
  if (/^fodzyme$/i.test(name)) return "FODZYME";
  if (/^(?:lactaid|lactase|lactaid\s*\/\s*lactase)$/i.test(name)) return "Lactaid / lactase";
  return name.trim();
}
function recordedDose(s: Intake) {
  const r = s.doseRecord;
  const count = r?.numberOfUnits;
  if (count === 0 || s.doseAmount === 0 || r?.amountPerUnit === 0) return null;
  if (s.doseAmount && s.doseUnit) return { amount: s.doseAmount, unit: s.doseUnit };
  if (count && r?.amountPerUnit && r.amountUnit)
    return { amount: Number((count * r.amountPerUnit).toPrecision(12)), unit: r.amountUnit };
  if (count && r?.unitName) return { amount: count, unit: r.unitName };
  return { amount: null, unit: "" };
}
function score(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 7 ? value : null;
}

// Keep a separate cursor so existing meal and symptom deliveries are untouched.
export function careFeed(db: DatabaseSync, owner: string, start: string, after: Cursor) {
  const floor = z.string().datetime().parse(start);
  const rows = db
    .prepare(
      `SELECT * FROM (
    SELECT 'e:'||e.id AS key,e.id,e.kind,e.occurred_at AS occurred,e.updated_at AS updated,
      e.details,e.title FROM entries e
      WHERE e.user_id=? AND e.created_at>=? AND e.kind IN ('meal','medication','stool')
      AND coalesce(json_extract(e.details,'$.source'),'')<>'foodmarble'
    UNION ALL
    SELECT 't:'||s.id,s.id,'throne',s.completed_at,s.updated_at,s.scores,''
      FROM throne_sessions s WHERE s.user_id=? AND s.has_stool=1 AND s.completed_at>=?
    ) WHERE (updated,key)>(?,?) ORDER BY updated,key LIMIT 41`,
    )
    .all(owner, floor, owner, floor, after?.updated ?? floor, after?.key ?? "");
  const page = rows.slice(0, 40);
  const events = new Map<string, Event>();
  function emit(event: Event) {
    events.set(event.key, event);
  }
  const category = db.prepare(
    "SELECT json_extract(value,'$.category') AS category FROM substances WHERE user_id=? AND id=?",
  );
  const linked = db.prepare(`SELECT id,details FROM entries WHERE user_id=? AND kind='medication'
    AND json_extract(details,'$.linkedMealId')=?`);
  for (const row of page) {
    const occurred = Date.parse(String(row.occurred));
    const id = String(row.id);
    if (row.kind === "stool" || row.kind === "throne") {
      const t =
        row.kind === "throne"
          ? id
          : db
              .prepare(
                `SELECT s.id FROM throne_links l JOIN throne_sessions s
        ON s.user_id=l.user_id AND s.id=l.session_id WHERE l.user_id=? AND l.entry_id=? AND s.has_stool=1 AND s.completed_at>=?`,
              )
              .get(owner, id, floor)?.id;
      if (t) {
        const records = db
          .prepare(
            `SELECT s.completed_at, json_extract(s.scores,'$.bristolStoolScale') AS form,
          e.id AS note,json_extract(e.details,'$.bristol') AS fallback
          FROM throne_sessions s LEFT JOIN throne_links l ON l.user_id=s.user_id AND l.session_id=s.id
          LEFT JOIN entries e ON e.user_id=l.user_id AND e.id=l.entry_id AND e.kind='stool' AND e.created_at>=?
          AND coalesce(json_extract(e.details,'$.source'),'')<>'foodmarble'
          WHERE s.user_id=? AND s.id=? ORDER BY e.id`,
          )
          .all(floor, owner, String(t));
        emit({
          key: identifier("throne:" + t),
          kind: "stool",
          occurred: Date.parse(String(records[0].completed_at)),
          score:
            score(records[0].form) ?? records.map((r) => score(r.fallback)).find((x) => x !== null) ?? null,
          aliases: records.filter((r) => r.note).map((r) => identifier("stool:" + r.note)),
        });
      } else {
        emit({
          key: identifier("stool:" + id),
          kind: "stool",
          occurred,
          score: score(JSON.parse(String(row.details)).bristol),
          aliases: [],
        });
      }
      continue;
    }
    const d = details.parse(JSON.parse(String(row.details)));
    function add(key: string, name: string, s: Intake) {
      const dose = recordedDose(s);
      if (!name.trim() || !dose || s.change !== "taken") return;
      emit({ key: identifier("dose:" + key), kind: "medication", occurred, name: standard(name), ...dose });
    }
    if (row.kind === "medication") {
      const group =
        d.substanceCategory || (d.substanceId ? category.get(owner, d.substanceId)?.category : null);
      if (group && !allowed.has(String(group))) continue;
      add(d.intakeId || id, d.medication || String(row.title), d);
      continue;
    }
    if (d.meal && !["confirmed", "partial"].includes(d.meal.consumption)) continue;
    // A separately recorded intake takes precedence over its linked meal copy.
    const paired = linked
      .all(owner, id)
      .map((r) => ({ id: String(r.id), d: details.parse(JSON.parse(String(r.details))) }));
    const seen = new Set(paired.map((p) => standard(p.d.medication || "").toLowerCase()));
    for (const s of d.supplements ?? []) {
      if (!s.id || !s.name) continue;
      const name = standard(s.name);
      const group = s.substanceId ? category.get(owner, s.substanceId)?.category : null;
      if (group && !allowed.has(String(group))) continue;
      const duplicate = paired.some(
        (p) =>
          p.id === s.id ||
          p.d.intakeId === s.id ||
          (!p.d.intakeId && standard(p.d.medication || "").toLowerCase() === name.toLowerCase()),
      );
      seen.add(name.toLowerCase());
      if (!duplicate) add(s.id, name, s);
    }
    if (
      d.enzymeConfirmed &&
      d.enzymeCount &&
      ![...seen].some((n) => /^(zenpep|creon|pancreatic enzyme|pancrelipase|pancreaze)/.test(n))
    )
      add(id + ":enzyme", "Pancreatic enzymes", {
        change: "taken",
        doseRecord: { numberOfUnits: d.enzymeCount, unitName: "capsule" },
      });
    for (const [flag, name] of [
      [d.fodzyme, "FODZYME"],
      [d.lactaid, "Lactaid / lactase"],
    ] as const) {
      if (flag === true && !seen.has(name.toLowerCase())) add(id + ":" + name, name, { change: "taken" });
    }
  }
  const last = page.at(-1);
  return {
    events: [...events.values()],
    more: rows.length > 40,
    cursor: last ? { updated: last.updated, key: last.key } : after,
  };
}

// Another sender can check the same feed. Serialize the remote read + insert pair,
// because FoodMarble accepts duplicate medication logs with identical IDs.
export const leaseRequest = z
  .object({ careLease: z.string().uuid(), release: z.boolean().optional() })
  .strict();
export function careLease(
  db: DatabaseSync,
  owner: string,
  request: z.infer<typeof leaseRequest>,
  now = Date.now(),
) {
  db.exec(`CREATE TABLE IF NOT EXISTS foodmarble_care_lease(
    user_id TEXT PRIMARY KEY, holder TEXT NOT NULL, expires INTEGER NOT NULL)`);
  if (request.release) {
    db.prepare("DELETE FROM foodmarble_care_lease WHERE user_id=? AND holder=?").run(
      owner,
      request.careLease,
    );
    return { held: false };
  }
  const result = db
    .prepare(
      `INSERT INTO foodmarble_care_lease(user_id,holder,expires) VALUES(?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET holder=excluded.holder,expires=excluded.expires
    WHERE holder=excluded.holder OR expires<=?`,
    )
    .run(owner, request.careLease, now + 180000, now);
  return { held: result.changes === 1 };
}
