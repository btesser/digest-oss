import { getDb } from "@/db";
import { photos } from "@/db/schema";
import { eq } from "drizzle-orm";
import { bucket, HttpError } from "@/lib/server";
export async function storePhoto(userId: string, id: string, bytes: Uint8Array) {
  if (!bytes.length || bytes.length > 3_500_000) throw new HttpError(400, "Choose a photo under 3.5 MB.");
  const db = getDb(),
    prior = await db.select().from(photos).where(eq(photos.id, id)).get();
  if (prior) {
    if (prior.userId !== userId) throw new HttpError(404, "Photo not found.");
    return { id, url: `/api/photos/${id}`, alreadyExists: true };
  }
  const contentType =
    bytes[0] === 255 && bytes[1] === 216
      ? "image/jpeg"
      : bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71
        ? "image/png"
        : String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
            String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
          ? "image/webp"
          : null;
  if (!contentType) throw new HttpError(400, "Use a JPEG, PNG, or WebP photo.");
  const objectKey = `photos/${id}`,
    b = bucket();
  await b.put(objectKey, bytes);
  try {
    await db
      .insert(photos)
      .values({ id, userId, objectKey, contentType, createdAt: new Date().toISOString() });
  } catch (e) {
    await b.delete(objectKey);
    throw e;
  }
  return { id, url: `/api/photos/${id}`, alreadyExists: false };
}
