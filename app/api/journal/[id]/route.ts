import { getDb } from "@/db";
import { aiAttempts, aiSessions, entries, photos } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import {
  entryPhotoIds,
  deleteUnusedPhoto,
  bucket,
  fail,
  guardOrigin,
  HttpError,
  json,
  owner,
} from "@/lib/server";
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    guardOrigin(request);
    const userId = await owner();
    const { id } = await params;
    const db = getDb();
    const row = await db
      .select()
      .from(entries)
      .where(and(eq(entries.id, id), eq(entries.userId, userId)))
      .get();
    if (!row) throw new HttpError(404, "Entry not found.");
    await db.delete(entries).where(and(eq(entries.id, id), eq(entries.userId, userId)));
    await db.delete(aiSessions).where(and(eq(aiSessions.entryId, id), eq(aiSessions.userId, userId)));
    await db.delete(aiAttempts).where(and(eq(aiAttempts.entryId, id), eq(aiAttempts.userId, userId)));
    for (const photoId of entryPhotoIds({ photoId: row.photoId, details: JSON.parse(row.details) }))
      await deleteUnusedPhoto(userId, photoId);
    return json({ deleted: true });
  } catch (e) {
    return fail(e);
  }
}
