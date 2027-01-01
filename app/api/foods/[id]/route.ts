import { z } from "zod/v3";
import { fail, json, owner } from "@/lib/server";
import { readFood } from "@/lib/food-server";
export async function GET(_r: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return json({
      food: await readFood(
        await owner(),
        z
          .string()
          .uuid()
          .parse((await params).id),
      ),
    });
  } catch (e) {
    return fail(e);
  }
}
