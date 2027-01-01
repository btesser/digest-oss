import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { parse } from "node-html-parser";
import { sqlite } from "../db/sqlite.mts";
import {
  forecastLocation,
  forecastSource,
  forecastUnit,
  forecastUrl,
  metricFor,
  speciesNames,
  type Forecast,
  type Scores,
} from "../lib/allergens.mts";
import { journalDate } from "../lib/journal-date.mts";

const dayLabel = new Intl.DateTimeFormat("en-GB", {
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  year: "numeric",
  month: "long",
  day: "numeric",
});
const clean = (value: string) => value.trim().replace(/\s+/g, " ");

export function parseForecast(html: string, now: Date): Forecast {
  const root = parse(html);
  const date = journalDate(now.getTime()).slice(0, 10);
  const metadata = root
    .querySelectorAll('script[type="application/ld+json"]')
    .map((node) => JSON.parse(node.rawText));
  const page = metadata.find((item) => item?.["@type"] === "WebPage");
  if (page?.url !== forecastUrl || page?.about?.name !== forecastLocation) {
    throw new Error("Unexpected forecast location");
  }
  // The page's clock is a render timestamp. Check the dated local forecast itself.
  const faq = metadata.find((item) => item?.["@type"] === "FAQPage");
  const today = faq?.mainEntity?.find((item: { name?: string }) =>
    item.name?.startsWith("Which pollen types are currently active"),
  )?.acceptedAnswer?.text;
  if (
    typeof today !== "string" ||
    !clean(today)
      .replace(/^On 0/, "On ")
      .startsWith("On " + dayLabel.format(now) + ",")
  ) {
    throw new Error("No dated forecast for the current journal day");
  }
  const sections = root
    .querySelectorAll("section")
    .filter(
      (node) => clean(node.querySelector("h3")?.text ?? "") === "Today" && node.querySelector("table"),
    );
  const table = sections.length === 1 ? sections[0].querySelector("table") : null;
  if (
    !table ||
    table
      .querySelectorAll("th")
      .map((cell) => clean(cell.text))
      .join("|") !== "Pollen species|Level|Value"
  ) {
    throw new Error("Daily forecast table unavailable");
  }
  const scores: Scores = {};
  for (const row of table.querySelectorAll("tbody tr")) {
    const cells = row.querySelectorAll("td").map((cell) => clean(cell.text));
    const name = speciesNames.find(
      (key) => cells[0]?.startsWith(key + " (") || cells[0] === "Mold (" + key + ")",
    );
    if (!name) continue;
    const match = /^(100|[1-9]?\d)\s*\/\s*100$/.exec(cells[2] ?? "");
    if (cells.length !== 3 || !match || scores[name] !== undefined)
      throw new Error("Invalid or duplicate forecast score");
    scores[name] = Number(match[1]);
  }
  if (speciesNames.some((name) => scores[name] === undefined)) throw new Error("Incomplete daily forecast");
  return { date, importedAt: now.toISOString(), scores };
}

export function saveForecast(db: DatabaseSync, user: string, day: Forecast) {
  const insert = db.prepare(`INSERT INTO measurements(id,user_id,date,source,metric,value,unit,imported_at)
    VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value, imported_at=excluded.imported_at
    WHERE measurements.user_id=excluded.user_id AND measurements.source=excluded.source
      AND measurements.imported_at<=excluded.imported_at`);
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const name of speciesNames) {
      const score = day.scores[name];
      if (score == null || !Number.isInteger(score) || score < 0 || score > 100)
        throw new Error("Invalid forecast");
      const metric = metricFor(name);
      const id = createHash("sha256")
        .update(JSON.stringify([user, forecastSource, day.date, metric]))
        .digest("hex");
      insert.run(id, user, day.date, forecastSource, metric, String(score), forecastUnit, day.importedAt);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export async function fetchForecast() {
  const response = await fetch(forecastUrl, {
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: { Accept: "text/html", "User-Agent": "Digest/1.0 (personal journal)" },
  });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("text/html") || !response.body) {
    throw new Error("Forecast unavailable (HTTP " + response.status + ")");
  }
  const chunks: Uint8Array[] = [];
  let length = 0;
  const reader = response.body.getReader();
  while (true) {
    const { done, value: chunk } = await reader.read();
    if (done) break;
    length += chunk.byteLength;
    if (length > 1_000_000) {
      await reader.cancel();
      throw new Error("Forecast response too large");
    }
    chunks.push(chunk);
  }
  return parseForecast(Buffer.concat(chunks).toString("utf8"), new Date());
}

if (import.meta.main) {
  try {
    const user = process.env.DIGEST_OWNER_ID;
    if (!user) throw new Error("Missing journal owner");
    const forecast = await fetchForecast();
    saveForecast(sqlite(), user, forecast);
    console.log("Synced outdoor forecast for", forecast.date);
  } catch (error) {
    console.error(
      "Outdoor forecast sync failed.",
      error instanceof SyntaxError ? "Invalid source data" : (error as Error).message,
    );
    process.exitCode = 1;
  }
}
