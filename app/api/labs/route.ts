import { annotateLabs } from "@/lib/lab-notes.mts";
import { dataDirectory, sqlite } from "@/db/sqlite.mts";
import { labArchive, rythmRows } from "@/lib/lab-archive.mts";
import { owner, fail, json } from "@/lib/server";

export async function GET() {
  try {
    const user = await owner();
    const rows = await labArchive(dataDirectory(), user);
    return json(await annotateLabs(dataDirectory(), user, [...rythmRows(sqlite(), user), ...rows]));
  } catch (error) {
    return fail(error);
  }
}
