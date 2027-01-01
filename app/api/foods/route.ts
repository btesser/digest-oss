import { z } from "zod/v3";
import { fail, guardOrigin, json, owner } from "@/lib/server";
import { listFoods, saveFood } from "@/lib/food-server";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    return json({ foods: await listFoods(await owner()) });
  } catch (e) {
    return fail(e);
  }
}
export async function POST(request: Request) {
  try {
    guardOrigin(request);
    const a = z
      .object({ food: z.unknown(), expectedUpdatedAt: z.string().optional() })
      .parse(await request.json());
    return json({ food: await saveFood(await owner(), a.food, a.expectedUpdatedAt) }, 201);
  } catch (e) {
    return fail(e);
  }
}
