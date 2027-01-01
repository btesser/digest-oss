import { sqlite } from "@/db/sqlite.mts";
import { fail, HttpError, json, owner } from "@/lib/server";
import { readDetails } from "@/lib/throne-details.mts";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await owner();
    const data = readDetails(sqlite(), user, (await params).id);
    if (!data) throw new HttpError(404, "Visit unavailable");
    return json(data);
  } catch (error) {
    return fail(error);
  }
}
