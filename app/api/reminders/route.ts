import { getDb } from "@/db";
import { preferences } from "@/db/schema";
import { defaultPreferences, preferencesInput } from "@/lib/journal";
import { eq } from "drizzle-orm";
import { fail, owner } from "@/lib/server";
export async function GET() {
  try {
    const userId = await owner();
    const row = await getDb().select().from(preferences).where(eq(preferences.userId, userId)).get();
    const p = row ? preferencesInput.parse(JSON.parse(row.value)) : defaultPreferences;
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .format(new Date())
      .replaceAll("-", "");
    const events: { name: string; time: string }[] = [];
    if (p.mealReminders)
      p.windows.forEach((w) => {
        const [h, m] = w.end.split(":").map(Number);
        const mins = (h * 60 + m - 30 + 1440) % 1440;
        events.push({
          name: `Digest: ${w.label} check-in`,
          time: `${String(Math.floor(mins / 60)).padStart(2, "0")}${String(mins % 60).padStart(2, "0")}00`,
        });
      });
    if (p.eveningReminder)
      events.push({ name: "Digest: evening check-in", time: p.eveningTime.replace(":", "") + "00" });
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Digest//Journal reminders//EN",
      "CALSCALE:GREGORIAN",
      "X-WR-CALNAME:Digest check-ins",
    ];
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      lines.push(
        "BEGIN:VEVENT",
        `UID:digest-${i}-${userId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 80)}@journal`,
        `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").split(".")[0]}Z`,
        `DTSTART:${today}T${e.time}`,
        "DURATION:PT5M",
        "RRULE:FREQ=DAILY",
        `SUMMARY:${e.name.replace(/[\r\n,;\\]/g, " ")}`,
        "DESCRIPTION:Open Digest for a quick check-in. Calendar reminders cannot skip entries already logged.",
        "BEGIN:VALARM",
        "TRIGGER:PT0M",
        "ACTION:DISPLAY",
        "DESCRIPTION:Quick check-in",
        "END:VALARM",
        "END:VEVENT",
      );
    }
    lines.push("END:VCALENDAR");
    return new Response(lines.join("\r\n") + "\r\n", {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'attachment; filename="digest-reminders.ics"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return fail(e);
  }
}
