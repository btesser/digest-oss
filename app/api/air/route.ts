import { sqlite } from "@/db/sqlite.mts";
import { airAuthorized } from "@/lib/vps-auth.mts";
import { airBatch, importAir } from "@/lib/air.mts";

function reply(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const owner = process.env.DIGEST_OWNER_ID;
  if (!owner || !airAuthorized(request.headers.get("authorization")))
    return reply({ error: "Unauthorized" }, 401);
  if (
    request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    !(Number(request.headers.get("content-length") ?? Infinity) <= 65536)
  ) {
    return reply({ error: "Expected a bounded JSON batch" }, 400);
  }
  const batch = airBatch.safeParse(await request.json().catch(() => null));
  if (!batch.success) return reply({ error: "Invalid indoor air readings" }, 400);
  try {
    return reply(importAir(sqlite(), owner, batch.data));
  } catch {
    return reply({ error: "Air import failed" }, 500);
  }
}
