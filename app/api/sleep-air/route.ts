import { sqlite } from "@/db/sqlite.mts";
import { fail, json, owner } from "@/lib/server";
import { sleepNights } from "@/lib/sleep-air.mts";
import { journalDate } from "@/lib/journal-date.mts";

export async function GET() {
  try {
    const user = await owner(),
      db = sqlite(),
      today = journalDate(Date.now()).slice(0, 10);
    const from = new Date(Date.parse(today) - 89 * 86400000).toISOString().slice(0, 10);
    const latest = db
      .prepare(
        `SELECT source,max(date) AS date FROM measurements
      WHERE user_id=? AND source IN ('govee','levoit') GROUP BY source`,
      )
      .all(user);
    return json({ nights: sleepNights(db, user, from, today), latest });
  } catch (error) {
    return fail(error);
  }
}
