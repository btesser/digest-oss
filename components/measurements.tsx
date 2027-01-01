"use client";

import { useEffect, useState } from "react";
import { RangeSummary } from "./lab-ranges";
import { labResult } from "@/lib/lab-results.mts";
import type { LabRow } from "@/lib/lab-archive.mts";
import { clientApi } from "@/lib/client-api";
import { dateKey } from "@/lib/journal";
import { shiftCalendarDay } from "@/lib/journal-trends";

type Row = {
  lab?: LabRow;
  id: string;
  date: string;
  source: string;
  metric: string;
  value: string;
  unit: string;
};
type Page = { rows: Row[]; sources: string[]; total: number; nextOffset: number | null };

const sourceNames: Record<string, string> = {
  pollen_monitor_city: "Pollen Monitor · City",
  apple_health: "Apple Health",
  totem_whoop: "WHOOP via Totem",
  renpho: "Renpho",
  govee: "Govee",
  levoit: "Levoit",
  lingo: "Lingo",
  foodmarble: "FoodMarble",
  rythm_health: "Rythm Health",
};
const sourceName = (source: string) =>
  source.startsWith("airmine_")
    ? "Airmine · " +
      source
        .slice(8)
        .split("_")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ")
    : (sourceNames[source] ?? source.replaceAll("_", " "));
const dateTime = new Intl.DateTimeFormat("en-US", {
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  dateStyle: "medium",
  timeStyle: "short",
});

export function Measurements({ refresh }: { refresh: unknown }) {
  const today = dateKey();
  const [end, setEnd] = useState(today);
  const [source, setSource] = useState("");
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: Page; error?: boolean }>();
  const start = shiftCalendarDay(end, -89);
  const key = end + "/" + source + "/" + offset;
  const data = result?.key === key ? result.data : undefined;
  const failed = result?.key === key && result.error;
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ start, end, offset: String(offset) });
    if (source) params.set("source", source);
    clientApi<Page>("/api/measurements?" + params.toString(), { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key, error: true });
      });
    return () => controller.abort();
  }, [start, end, source, offset, key, refresh]);

  return (
    <section className="card measurements">
      <div className="section-head">
        <h2>Connected measurements</h2>
        <span className="count-label">{data?.total ?? "…"}</span>
      </div>
      <div className="filter-row">
        <label>
          Source{" "}
          <select
            aria-label="Measurement source"
            value={source}
            onChange={(event) => {
              setSource(event.target.value);
              setOffset(0);
            }}
          >
            <option value="">All sources</option>
            {[...new Set([...(result?.data?.sources ?? []), ...(source ? [source] : [])])].map((value) => (
              <option key={value} value={value}>
                {sourceName(value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Through{" "}
          <input
            aria-label="Measurement period end date"
            type="date"
            min="2020-03-30"
            max={today}
            value={end}
            onChange={(event) => {
              if (event.target.value) {
                setEnd(event.target.value);
                setOffset(0);
              }
            }}
          />
        </label>
      </div>
      <p className="plot-note">
        {start} to {end} · journal time · hover over a timestamp for the source timestamp
      </p>
      {!data ? (
        <p role={failed ? "alert" : "status"}>
          {failed ? "Measurements could not load. Refresh the journal to retry." : "Loading measurements…"}
        </p>
      ) : data.rows.length ? (
        <>
          <div className="metric-list">
            {data.rows.map((row) => (
              <div key={row.id}>
                <span>
                  <strong>
                    {row.metric === "pm25_history"
                      ? "PM2.5 · history"
                      : row.metric === "pm25"
                        ? "PM2.5"
                        : row.metric === "purifier_power"
                          ? "Purifier"
                          : row.metric.replaceAll("_", " ")}
                  </strong>
                  <small>
                    {sourceName(row.source)} ·{" "}
                    <time dateTime={row.date} title={row.date}>
                      {row.date.length === 10 ? row.date : dateTime.format(new Date(row.date))}
                    </time>
                  </small>
                  {row.lab && <RangeSummary r={labResult(row.lab)} />}
                </span>
                <b>
                  {row.metric === "sleep_start" && row.unit === "epoch_ms" ? (
                    dateTime.format(new Date(Number(row.value)))
                  ) : row.metric === "sleep_asleep" && row.unit === "ms" ? (
                    Math.round(Number(row.value) / 60000) + " min"
                  ) : row.metric === "purifier_power" ? (
                    row.value === "100" ? (
                      "On"
                    ) : (
                      "Off"
                    )
                  ) : (
                    <>
                      {row.value} <small>{row.unit}</small>
                    </>
                  )}
                </b>
              </div>
            ))}
          </div>
          <div className="section-head">
            <span>
              {offset + 1}–{offset + data.rows.length} of {data.total}
            </span>
            <div className="measurement-pages">
              <button
                type="button"
                className="btn secondary"
                disabled={!offset}
                onClick={() => setOffset(Math.max(0, offset - 40))}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn secondary"
                disabled={data.nextOffset === null}
                onClick={() => setOffset(data.nextOffset ?? offset)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      ) : (
        <p>No measurements in this period.</p>
      )}
    </section>
  );
}
