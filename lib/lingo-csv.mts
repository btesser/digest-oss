// Only normalized timestamps and glucose values leave the file picker.
export type GlucosePair = [number, number];
export type LingoPreview = {
  readings: GlucosePair[];
  skipped: number;
  duplicates: number;
  unit: string;
  ambiguous: number;
};

function fields(row: string, sep: string) {
  const cells: string[] = [];
  let quoted = false,
    value = "";
  for (let i = 0; i < row.length; i++) {
    const c = row[i];
    if (c === '"') {
      if (quoted && row[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === sep) {
      cells.push(value.trim());
      value = "";
    } else value += c;
  }
  if (quoted) throw new Error("Unclosed CSV field. Choose the original Lingo file.");
  return [...cells, value.trim()];
}

// UTC offsets for contemporary journal dates. Reject ambiguous fall-back
// times without offsets instead of merging two readings an hour apart.
const journalFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  timeZoneName: "longOffset",
  hour: "numeric",
});
function offset(ms: number) {
  const text = journalFormatter.formatToParts(ms).find((p) => p.type === "timeZoneName")!.value;
  if (text === "GMT") return 0;
  return (text[3] === "-" ? -1 : 1) * (Number(text.slice(4, 6)) * 60 + Number(text.slice(7))) * 60000;
}
export function readingTime(raw: string, order: "MDY" | "DMY", zone: "journal" | "UTC") {
  const match = raw
    .trim()
    .match(
      /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})[,T\s]+(\d{1,2}):(\d\d)(?::(\d\d)(?:\.(\d+))?)?\s*(AM|PM)?\s*(Z|UTC|GMT|(?:GMT|UTC)?[+-]\d\d:?\d\d)?$/i,
    );
  if (!match) return NaN;
  const [, a, b, c, h, m, s, frac, meridian, tz] = match;
  const [year, month, day] = a.length === 4 ? [+a, +b, +c] : order === "MDY" ? [+c, +a, +b] : [+c, +b, +a];
  if (
    year < 2020 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    +m >= 60 ||
    +(s || 0) >= 60 ||
    (meridian ? +h < 1 || +h > 12 : +h > 23)
  )
    return NaN;
  const hour = meridian ? (+h % 12) + (meridian.toUpperCase() === "PM" ? 12 : 0) : +h;
  const wall = Date.UTC(
    year,
    month - 1,
    day,
    hour,
    +m,
    +(s || 0),
    Number((frac || "").padEnd(3, "0").slice(0, 3)),
  );
  if (new Date(wall).getUTCDate() !== day) return NaN;
  if (tz) {
    const parts = tz.match(/([+-])(\d\d):?(\d\d)$/);
    if (!parts) return wall;
    if (+parts[2] > 14 || +parts[3] >= 60) return NaN;
    return wall - (parts[1] === "+" ? 1 : -1) * (+parts[2] * 60 + +parts[3]) * 60000;
  }
  if (zone === "UTC") return wall;
  // Resolve both sides of a potential transition. This also handles half-hour zones.
  const offsets = new Set([offset(wall - 86400000), offset(wall), offset(wall + 86400000)]);
  const candidates = [...offsets].map((o) => wall - o).filter((t) => t + offset(t) === wall);
  return candidates.length > 1 ? null : (candidates[0] ?? NaN);
}

export function parseLingo(
  text: string,
  order: "MDY" | "DMY" = "MDY",
  zone: "journal" | "UTC" = "journal",
): LingoPreview {
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n?|\n/);
  let header = -1,
    delimiter = ",",
    date = -1,
    glucose = -1,
    unit = "",
    time = -1,
    utc = false;
  for (let i = 0; i < Math.min(lines.length, 20) && header < 0; i++) {
    if (!/glucose|measurement/i.test(lines[i])) continue;
    for (const sep of [",", ";", "\t"]) {
      const row = fields(lines[i], sep).map((v) => v.toLowerCase().replace(/[_\s]+/g, " "));
      date = row.findIndex((v) => /reading date|date|timestamp|^time\b/.test(v));
      time = row.findIndex((v, j) => j !== date && /^(reading )?time$/.test(v));
      glucose = row.findIndex((v) => /measurement|glucose/.test(v) && /mg\s*\/\s*dl|mmol\s*\/\s*l/.test(v));
      if (date >= 0 && glucose >= 0 && date !== glucose) {
        unit = row[glucose].includes("mmol") ? "mmol/L" : "mg/dL";
        utc = row[date].includes("utc");
        delimiter = sep;
        header = i;
        break;
      }
    }
  }
  if (header < 0)
    throw new Error("Choose a Lingo CSV with a reading date and a glucose column labeled mg/dL or mmol/L.");
  let skipped = 0,
    duplicates = 0,
    ambiguous = 0;
  const unique = new Map<number, number>();
  for (let i = header + 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cols = fields(lines[i], delimiter);
    const raw = cols[glucose];
    if (raw !== undefined && /^(?:out of range|high|low|lo|hi|n\/?a|-+|[<>].*|)$/i.test(raw)) {
      skipped++;
      continue;
    }
    const ms = readingTime(
      (cols[date] || "") + (time < 0 ? "" : " " + cols[time]),
      order,
      utc ? "UTC" : zone,
    );
    if (ms === null) {
      ambiguous++;
      continue;
    }
    if (!Number.isFinite(ms) || ms > Date.now() + 86400000)
      throw new Error(`Check the date and time on row ${i + 1} or change the date order.`);
    if (!/^\d+(?:[.,]\d+)?$/.test(raw)) throw new Error(`Unrecognized glucose value on row ${i + 1}.`);
    const value = Number(raw.replace(",", "."));
    const mg = unit === "mg/dL" ? value : Math.round(value * 18.01559 * 100) / 100;
    if (mg <= 0 || mg > 1000) throw new Error(`Invalid glucose value on row ${i + 1}.`);
    if (unique.has(ms)) {
      if (unique.get(ms) !== mg) throw new Error(`Conflicting values for the same time on row ${i + 1}.`);
      duplicates++;
    }
    unique.set(ms, mg);
  }
  if (!unique.size) throw new Error("No numeric glucose readings found in this export.");
  return { readings: [...unique].sort((a, b) => a[0] - b[0]), skipped, duplicates, ambiguous, unit };
}
