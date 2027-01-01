import { readingTime } from "./lingo-csv.mts";

export function measurementBounds(start: string, end: string): [string, string, string, string] {
  const next = new Date(end + "T00:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  const exclusive = next.toISOString().slice(0, 10);
  const midnight = (date: string) =>
    new Date(readingTime(date + " 00:00", "MDY", "journal") ?? NaN).toISOString();
  return [start, exclusive, midnight(start), midnight(exclusive)];
}

export const measurementRangeSql = `(
  (length(date)=10 AND date>=? AND date<?)
  OR (length(date)>10 AND julianday(date)>=julianday(?) AND julianday(date)<julianday(?))
)`;
