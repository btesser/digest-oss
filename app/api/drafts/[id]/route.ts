import { getDb } from "@/db";
import { aiAttempts, aiSessions, entries, photos } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { z } from "zod/v3";
import { deleteUnusedPhoto, bucket, fail, guardOrigin, HttpError, json, owner } from "@/lib/server";
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    guardOrigin(request);
    const userId = await owner();
    const id = z
      .string()
      .uuid()
      .parse((await params).id);
    const a = z
      .object({
        photoId: z.string().uuid().nullable(),
        photoIds: z.array(z.string().uuid()).max(12).optional(),
      })
      .parse(await request.json());
    const db = getDb();
    const existing = await db.select().from(entries).where(eq(entries.id, id)).get();
    if (existing && existing.userId !== userId) throw new HttpError(404, "Entry not found.");
    if (!existing) {
      await db.delete(aiSessions).where(and(eq(aiSessions.entryId, id), eq(aiSessions.userId, userId)));
      await db.delete(aiAttempts).where(and(eq(aiAttempts.entryId, id), eq(aiAttempts.userId, userId)));
    }
    for (const photoId of new Set(
      [a.photoId, ...(a.photoIds || [])].filter((id): id is string => Boolean(id)),
    ))
      await deleteUnusedPhoto(userId, photoId);
    return json({ discarded: true });
  } catch (e) {
    return fail(e);
  }
}
