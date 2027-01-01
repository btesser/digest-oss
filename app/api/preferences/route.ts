import { sqlite } from "@/db/sqlite.mts";
import { preferencesInput } from "@/lib/journal";
import { strategyInput } from "@/lib/strategy-schema";
import { fail, guardOrigin, HttpError, json, owner } from "@/lib/server";

// An older Settings screen must not overwrite a newer check-in or day correction.
// Synchronous read/modify/write keeps the two parts of this owner's JSON independent.
async function update(request: Request, strategyOnly: boolean) {
  try {
    guardOrigin(request);
    const userId = await owner();
    const body = await request.json();
    const db = sqlite();
    db.exec("BEGIN IMMEDIATE");
    try {
      const row = db.prepare("SELECT value FROM preferences WHERE user_id=?").get(userId);
      const current = preferencesInput.parse(row ? JSON.parse(String(row.value)) : {});
      let preferences = current;
      if (strategyOnly) {
        const next = strategyInput.parse(body);
        if (next.revision !== (current.strategy?.revision ?? 0))
          throw new HttpError(
            409,
            "Your nutrition settings changed on another screen. Refresh before saving.",
          );
        const existing = new Set(current.strategy?.photos.map((p) => p.id));
        const ownsPhoto = db.prepare("SELECT 1 FROM photos WHERE id=? AND user_id=?");
        for (const { id } of next.photos)
          if (!existing.has(id) && !ownsPhoto.get(id, userId))
            throw new HttpError(400, "That progress photo is unavailable.");
        preferences.strategy = { ...next, revision: next.revision + 1 };
      } else {
        preferences = { ...preferencesInput.parse(body), strategy: current.strategy };
      }
      db.prepare(
        "INSERT INTO preferences(user_id,value,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at",
      ).run(userId, JSON.stringify(preferences), new Date().toISOString());
      db.exec("COMMIT");
      return json({ preferences });
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } catch (error) {
    return fail(error);
  }
}
export const PUT = (request: Request) => update(request, false);
export const PATCH = (request: Request) => update(request, true);
