// Journal range queries use the journal calendar date prefix. Preserve the
// offset and milliseconds to distinguish the two occurrences of the fall-back hour.
const journalFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZoneName: "longOffset",
});
export function journalDate(ms: number) {
  const p = Object.fromEntries(journalFormatter.formatToParts(ms).map((part) => [part.type, part.value]));
  const stamp = `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}.${String(ms % 1000).padStart(3, "0")}${p.timeZoneName.slice(3) || "+00:00"}`;
  if (Date.parse(stamp) !== ms) throw new Error("Invalid journal timestamp");
  return stamp;
}
