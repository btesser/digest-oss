import { z } from "zod/v3";
import { sqlite } from "@/db/sqlite.mts";
import { fail, guardOrigin, HttpError, json, owner } from "@/lib/server";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    guardOrigin(request);
    const user = await owner();
    const { id } = await params;
    const { sessionId } = z
      .object({ sessionId: z.string().startsWith("SE-").max(128).nullable() })
      .parse(await request.json());
    const db = sqlite();
    const result = db
      .prepare(
        `INSERT INTO throne_links SELECT user_id, id, ?, 1 FROM entries
      WHERE id = ? AND user_id = ? AND kind = 'stool' AND (? IS NULL OR EXISTS
        (SELECT 1 FROM throne_sessions WHERE user_id = ? AND id = ? AND has_stool = 1))
      ON CONFLICT(user_id, entry_id) DO UPDATE SET session_id = excluded.session_id, manual = 1`,
      )
      .run(sessionId, id, user, sessionId, user, sessionId);
    if (!result.changes) throw new HttpError(404, "Stool entry or session not found");
    return json({ saved: true });
  } catch (error) {
    return fail(error);
  }
}
