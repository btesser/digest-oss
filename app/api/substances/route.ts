import { fail, guardOrigin, json, owner } from "@/lib/server";
import { listSubstances, saveSubstance } from "@/lib/substance-server";
export async function GET() {
  try {
    return json({ substances: await listSubstances(await owner()) });
  } catch (e) {
    return fail(e);
  }
}
export async function POST(request: Request) {
  try {
    guardOrigin(request);
    return json({ substance: await saveSubstance(await owner(), await request.json()) }, 201);
  } catch (e) {
    return fail(e);
  }
}
