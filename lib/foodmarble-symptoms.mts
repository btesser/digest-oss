import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod/v3";

const ms = z
  .number()
  .int()
  .min(Date.UTC(2010, 0))
  .refine((v) => v <= Date.now() + 86400000);
const rating = z
  .object({
    created: ms,
    occurred: ms,
    label: z.string().trim().min(1).max(100),
    score: z.number().finite().min(0).max(10),
  })
  .strict();

export const symptomBatch = z
  .object({
    checkins: z.array(z.array(rating).min(1).max(100)).max(100),
  })
  .strict()
  .refine(({ checkins }) => {
    const rows = checkins.flat();
    return rows.length <= 500 && new Set(rows.map((r) => r.created)).size === rows.length;
  });

type Rating = z.infer<typeof rating>;
const aliases: Record<string, string> = {
  gas: "flatulence",
  burping: "belching",
  bloated: "bloating",
  diarrhoea: "diarrhea",
  "acid reflux": "reflux",
  distension: "distention",
};
function canonical(label: string) {
  const key = label.trim().toLowerCase();
  return Object.hasOwn(aliases, key) ? aliases[key] : key;
}

// Stable, owner-scoped UUID. A retry can update only this source's rows.
function checkinId(owner: string, created: number) {
  const hex = createHash("sha256")
    .update(JSON.stringify(["foodmarble", owner, created]))
    .digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    "5" + hex.slice(13, 16),
    "a" + hex.slice(17, 20),
    hex.slice(20, 32),
  ].join("-");
}

export function importSymptoms(db: DatabaseSync, owner: string, batch: z.infer<typeof symptomBatch>) {
  const now = new Date().toISOString();
  const nearby =
    db.prepare(`SELECT id,details,title,occurred_at FROM entries WHERE user_id=? AND kind='symptom'
    AND abs((julianday(occurred_at)-julianday(?))*86400)<=60.001`);
  const existing = db.prepare(
    "SELECT details,occurred_at FROM entries WHERE id=? AND user_id=? AND kind='symptom'",
  );
  const insert =
    db.prepare(`INSERT INTO entries (id,user_id,kind,title,occurred_at,details,created_at,updated_at)
    VALUES (?,?,'symptom','Symptom check-in',?,?,?,?)`);
  const update = db.prepare(
    "UPDATE entries SET details=?,occurred_at=?,updated_at=? WHERE id=? AND user_id=?",
  );
  let changed = 0,
    matched = 0;
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const group of batch.checkins) {
      const sorted = [...group].sort((a, b) => a.created - b.created);
      const first = sorted[0];
      const occurred = new Date(first.occurred).toISOString();
      let id = checkinId(owner, first.created);
      const manual = new Set<string>();
      for (const row of nearby.all(owner, occurred)) {
        const d = JSON.parse(String(row.details));
        if (d.source === "foodmarble") {
          // A repeated download or a removed first item can change the anchor.
          const old: Rating[] = d.foodMarbleRatings ?? [];
          if (
            old.some((a) =>
              sorted.some(
                (b) =>
                  a.created === b.created ||
                  (a.occurred === b.occurred && canonical(a.label) === canonical(b.label)),
              ),
            )
          )
            id = String(row.id);
        } else {
          for (const label of d.symptoms?.length ? d.symptoms : [row.title])
            manual.add(canonical(String(label)));
        }
      }
      const prior = existing.get(id, owner);
      const previous = prior ? JSON.parse(String(prior.details)) : {};
      if (prior && previous.source !== "foodmarble") throw new Error("Entry ID conflict");
      const ratings = sorted.filter((r) => !manual.has(canonical(r.label)));
      matched += sorted.length - ratings.length;
      const positive = ratings.filter((r) => r.score > 0);
      if (!ratings.length || (!positive.length && sorted.some((r) => r.score > 0))) continue;
      const symptoms = positive.length ? positive.map((r) => r.label) : ["All recorded ratings were 0"];
      const details = JSON.stringify({
        ...previous,
        source: "foodmarble",
        analysisStatus: "not_analyzed",
        symptoms,
        foodMarbleRatings: ratings,
      });
      if (!prior) {
        insert.run(id, owner, occurred, details, now, now);
        changed++;
      } else if (prior.details !== details || prior.occurred_at !== occurred) {
        update.run(details, occurred, now, id, owner);
        changed++;
      }
    }
    db.exec("COMMIT");
    return { accepted: batch.checkins.length, changed, matched };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
