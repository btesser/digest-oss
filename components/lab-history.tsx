"use client";
import { useState, useEffect, useMemo } from "react";
import { LabChart, RangeCells } from "./lab-ranges";
import { coverage } from "@/lib/lab-coverage.mts";
import { clientApi } from "@/lib/client-api";
import { type DashboardDay, mean, numbers, metricByKey } from "@/lib/dashboard";
import { screenDays } from "@/lib/patterns";
import { shiftCalendarDay } from "@/lib/journal-trends";
import { byValue, labResult } from "@/lib/lab-results.mts";
import type { LabRow } from "@/lib/lab-archive.mts";

const sources: Record<string, string> = {
  rythm_health: "Rythm",
  function_health: "Function",
  healthex: "HealthEx",
};
function LabExplorer({ rows, history }: { rows: LabRow[]; history: DashboardDay[] }) {
  const [focus, select] = useState("");
  const [query, search] = useState("");
  const [flagged, flag] = useState(false);
  const [onlySelected, setOnlySelected] = useState(false);
  const [ascending, setAscending] = useState(false);
  const [measure, setMeasure] = useState("sleep_duration");
  const screened = useMemo(() => screenDays(history), [history]);
  const { results, markers, groups } = useMemo(() => {
    const results = rows
      .map(labResult)
      .sort((a, b) => b.date.localeCompare(a.date) || a.label.localeCompare(b.label));
    const groups = Map.groupBy(results, (r) => r.key);
    const markers = Array.from(groups.values(), (visits) => visits[0]).sort(
      (a, b) =>
        a.label.localeCompare(b.label, "en", { sensitivity: "base" }) ||
        a.unitLabel.localeCompare(b.unitLabel),
    );
    return { results, markers, groups };
  }, [rows]);
  const sorted = useMemo(() => results.slice().sort(byValue(ascending)), [results, ascending]);
  const marker =
    groups.get(focus)?.[0] ??
    results.find(
      (r) => r.exact != null && groups.get(r.key)!.some((v) => v.exact != null && v.date !== r.date),
    ) ??
    results[0];
  if (!marker) return <p>No lab reports saved.</p>;
  const visits = groups.get(marker.key)!;
  const totals = coverage(results);
  const variants = markers.filter((m) => m.label === marker.label);
  const term = query.trim().toLowerCase();
  const filtered = sorted.filter(
    (r) =>
      (!onlySelected || r.key === marker.key) &&
      (!flagged || r.flag) &&
      (!term ||
        [
          r.label,
          r.marker,
          r.reported,
          r.code,
          r.specimen,
          r.panel,
          r.method,
          r.date,
          r.unit,
          r.value,
          r.provider,
        ]
          .join(" ")
          .toLowerCase()
          .includes(term)),
  );
  function valueHeading() {
    return (
      <th aria-sort={ascending ? "ascending" : "descending"}>
        <button
          className="hp-order"
          onClick={() => setAscending(!ascending)}
          aria-label={ascending ? "Sort values highest first" : "Sort values lowest first"}
        >
          Value {ascending ? "↑" : "↓"}
        </button>
      </th>
    );
  }
  const fields = [
    "sleep_duration",
    "resting_heart_rate",
    "hrv",
    "strain",
    "workout_minutes",
    "exercise_minutes",
    "atypical",
    "bedtime",
    "glucose",
    "sugars_g",
    "carbs_g",
    "fiber_g",
    "severity",
    "stools",
  ];
  return (
    <>
      <details className="lab-source lab-coverage">
        <summary>
          Range coverage · {totals.labels} labels · {markers.length} series
        </summary>
        <p>
          {totals.original} results have a lab reference. {totals.other} have no supplied range, including
          metadata, detection cutoffs and missing units.
        </p>
        <p>
          {totals.performance} results have exploratory vendor ranges. No established performance range was
          identified. {totals.clinical} have imported clinical notes. Lab flags are unchanged.
        </p>
        <p>
          Different sample types, methods and scales have separate histories. Groups marked “grouped”
          describe test families inferred from the report.
        </p>
      </details>
      <div className="hp-split">
        <div>
          <select
            aria-label="Lab history marker"
            value={marker.key}
            onChange={(e) => select(e.target.value)}
          >
            {markers.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
                {r.unitLabel ? " · " + r.unitLabel : ""}
                {r.series && " · " + r.series} ({groups.get(r.key)!.length})
              </option>
            ))}
          </select>
          {variants.length > 1 && (
            <details className="lab-source">
              <summary>{variants.length} histories for this test</summary>
              {variants.map((v) => (
                <button key={v.key} onClick={() => select(v.key)} aria-pressed={v.key === marker.key}>
                  {v.unitLabel || "No unit"} · {v.series || "Method unspecified"} (
                  {groups.get(v.key)!.length})
                </button>
              ))}
            </details>
          )}
          <LabChart visits={visits} key={marker.key} />
        </div>
        <div>
          <h3>28 days before each test</h3>
          <select aria-label="Before lab test" value={measure} onChange={(e) => setMeasure(e.target.value)}>
            {fields.map((k) => (
              <option key={k} value={k}>
                {metricByKey[k].label} · {metricByKey[k].unit}
              </option>
            ))}
          </select>
          <div className="nd-scroll" key={marker.key + ascending}>
            <table>
              <thead>
                <tr>
                  <th>Test date</th>
                  {valueHeading()}
                  <th>Reference</th>
                  <th>Performance</th>
                  <th>Prior avg</th>
                  <th>Days</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {visits
                  .slice()
                  .sort(byValue(ascending))
                  .map((r, i) => {
                    const start = shiftCalendarDay(r.date, -28);
                    const xs = numbers(
                      screened
                        .filter((d) => d.day >= start && d.day < r.date && !d.incomplete.includes(measure))
                        .map((d) => d.values[measure]),
                    );
                    return (
                      <tr key={i}>
                        <td>{r.date}</td>
                        <td>
                          {r.value} {r.unitLabel}
                        </td>
                        <RangeCells r={r} />
                        <td>{xs.length >= 7 ? Number(mean(xs)!.toFixed(2)) : "—"}</td>
                        <td>{xs.length}/28</td>
                        <td>{sources[r.source] ?? r.source}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          <p>
            Averages use at least 7 recorded days in the loaded {history.length}-day window. The same food
            and glucose coverage filters apply here. Change the dashboard end date to check earlier periods.
            Each result stays on its own date.
          </p>
        </div>
      </div>
      <div className="hp-controls">
        <input
          type="search"
          placeholder="Search tests, values or dates"
          aria-label="Search labs"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <label>
          <input
            type="checkbox"
            checked={onlySelected}
            onChange={(e) => setOnlySelected(e.target.checked)}
          />{" "}
          Selected test only
        </label>
        <label>
          <input type="checkbox" checked={flagged} onChange={(e) => flag(e.target.checked)} /> Flagged by
          lab
        </label>
      </div>
      <p>
        {filtered.length} of {results.length} results · {ascending ? "Lowest first" : "Highest first"} · Tap
        Value to reverse the order.
      </p>
      <div
        className="nd-scroll"
        key={JSON.stringify([ascending, flagged, query, onlySelected && marker.key])}
      >
        <table aria-label="Lab results by value">
          <thead>
            <tr>
              <th>Marker</th>
              {valueHeading()}
              <th>Date</th>
              <th>Lab flag</th>
              <th>Reference</th>
              <th>Performance</th>
              <th>Source</th>
              <th>Provider</th>
              <th>Reported name</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r, i) => (
              <tr key={i}>
                <td>
                  <button
                    onClick={() => {
                      select(r.key);
                      document.getElementById("lab-section")?.scrollIntoView();
                    }}
                  >
                    {r.label}
                  </button>
                </td>
                <td>
                  {r.value} {r.unitLabel}
                </td>
                <td>{r.date}</td>
                <td className="hp-flag">{r.flag || ""}</td>
                <RangeCells r={r} />
                <td>{sources[r.source] ?? r.source}</td>
                <td>{r.provider}</td>
                <td>{r.reported}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Values sort by the printed number, including limits such as &lt;5. Text results come last. The chart
        shows exact values over time for each compatible series. Each row keeps its original source and
        reference range.
      </p>
    </>
  );
}
export function LabHistory({ history }: { history: DashboardDay[] }) {
  const [data, setData] = useState<LabRow[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    clientApi<LabRow[]>("/api/labs", { signal: controller.signal })
      .then((rows) => {
        if (!controller.signal.aborted) setData(rows);
      })
      .catch(() => {
        if (!controller.signal.aborted) setData(null);
      });
    return () => controller.abort();
  }, []);
  return (
    <section id="lab-section" className="nd-panel hp-labs">
      <div className="nd-row">
        <h2>Lab history</h2>
        <span className="hp-meta">{data ? data.length + " results" : "All saved dates"}</span>
      </div>
      {data === null ? (
        <p role="alert">Couldn’t load lab history. Refresh to retry.</p>
      ) : data ? (
        <LabExplorer rows={data} history={history} />
      ) : (
        <p>Loading results…</p>
      )}
    </section>
  );
}
