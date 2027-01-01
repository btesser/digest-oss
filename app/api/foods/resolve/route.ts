import { z } from "zod/v3";
import { fail, guardOrigin, json, owner } from "@/lib/server";
import { resolveMealFoods } from "@/lib/food-server";
export async function POST(r: Request) {
  try {
    guardOrigin(r);
    const a = z
      .object({
        meal: z.unknown(),
        photoId: z.string().uuid().nullable().default(null),
        labelPhotoIds: z.array(z.string().uuid()).max(12).default([]),
      })
      .parse(await r.json());
    return json({ meal: await resolveMealFoods(await owner(), a.meal, a.photoId, a.labelPhotoIds) });
  } catch (e) {
    return fail(e);
  }
}
