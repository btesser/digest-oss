"use client";

import { useEffect, useState } from "react";
import { Moon, ArrowRight } from "lucide-react";
import { clientApi } from "@/lib/client-api";
import type { Night } from "@/lib/sleep-air.mts";

const metrics = [
  ["room_temperature", "Temperature", "°F"],
  ["relative_humidity", "Humidity", "%"],
  ["pm25", "PM2.5", " µg/m³"],
  ["fan_speed", "Fan level", ""],
  ["purifier_power", "Purifier on", "%"],
] as const;
type Metric = (typeof metrics)[number][0];
type Data = { nights: Night[]; latest: { source: string; date: string }[] };
const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  hour: "numeric",
  minute: "2-digit",
});
const date = new Intl.DateTimeFormat("en-US", {
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  month: "short",
  day: "numeric",
});
const hours = (mins: number) => Math.floor(mins / 60) + "h " + (mins % 60) + "m";
const display = (n: number) => Number(n.toFixed(1));
const score = (n: number | null) => (n == null ? "—" : n + "%");

function opportunity(n: Night) {
  return (Date.parse(n.end) - Date.parse(n.start)) / 60000;
}

function compare(nights: Night[], metric: Metric) {
  const pairs = nights
    .flatMap((n) => {
      const reading = n.air[metric];
      return reading && reading.coverage >= 75 && n.efficiency != null
        ? [{ value: reading.mean, eff: n.efficiency, mins: n.minutes, window: opportunity(n) }]
        : [];
    })
    .sort((a, b) => a.value - b.value);
  if (pairs.length < 10) return null;
  const threshold = pairs[Math.floor(pairs.length / 2)].value;
  const groups = [pairs.filter((p) => p.value < threshold), pairs.filter((p) => p.value >= threshold)];
  if (groups.some((g) => g.length < 5)) return null;
  return groups.map((g) => ({
    count: g.length,
    low: g[0].value,
    high: g.at(-1)!.value,
    window: Math.round(g.reduce((a, b) => a + b.window, 0) / g.length),
    efficiency: display(g.reduce((a, b) => a + b.eff, 0) / g.length),
    mins: Math.round(g.reduce((a, b) => a + b.mins, 0) / g.length),
  }));
}

export function SleepAir({ day, openDay }: { day?: string; openDay?: (d: string) => void }) {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState("");
  const [metric, setMetric] = useState<Metric>("room_temperature");
  useEffect(() => {
    const controller = new AbortController();
    clientApi<Data>("/api/sleep-air", { signal: controller.signal })
      .then((r) => setData(r))
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, []);
  if (!data)
    return day ? null : (
      <p role="status">{error ? "Could not load overnight readings." : "Loading your nights…"}</p>
    );
  const night = day
    ? data.nights.find((n) => n.day === day)
    : (data.nights.find((n) => n.day === selected) ?? data.nights[0]);
  if (!night)
    return day ? null : (
      <section className="card connected-trends">
        <h2>Sleep & room conditions</h2>
        <p className="plot-note">No recorded WHOOP sleep windows in the last 90 days.</p>
      </section>
    );
  const groups = compare(data.nights, metric);
  const [, label, unit] = metrics.find((m) => m[0] === metric)!;
  const matched = data.nights.filter(
    (n) => (n.air[metric]?.coverage ?? 0) >= 75 && n.efficiency != null,
  ).length;
  const short = data.nights.filter((n) => opportunity(n) < 420).length;
  const values = data.nights.flatMap((n) =>
    (n.air[metric]?.coverage ?? 0) >= 75 && n.efficiency != null ? [n.air[metric]!.mean] : [],
  );
  const fixed = matched >= 10 && new Set(values).size === 1;
  return (
    <section className="card connected-trends sleep-air">
      <header className="trends-heading">
        <div>
          <span className="eyebrow">
            <Moon size={13} /> OVERNIGHT · WHOOP
          </span>
          <h2>Sleep &amp; room conditions</h2>
        </div>
        {!day && (
          <label>
            Woke up{" "}
            <select aria-label="Wake date" value={night.day} onChange={(e) => setSelected(e.target.value)}>
              {data.nights.map((n) => (
                <option key={n.day} value={n.day}>
                  {date.format(new Date(n.end))}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>
      <div className="night-summary">
        <strong>{hours(night.minutes)} asleep</strong>
        <span>{hours(Math.round(opportunity(night)))} in bed</span>
        <span>
          {clock.format(new Date(night.start))} – {clock.format(new Date(night.end))}
        </span>
        <span>{score(night.efficiency)} efficiency</span>
        <span>{score(night.performance)} performance</span>
        {!day && (
          <button className="text-btn" onClick={() => openDay?.(night.day)}>
            Open journal <ArrowRight size={14} />
          </button>
        )}
      </div>
      <div className="night-facts">
        {metrics.map(([key, title, suffix]) => {
          const r = night.air[key];
          return (
            <div key={key}>
              <span>{title}</span>
              <strong>{r ? display(r.mean) + suffix : "—"}</strong>
              {r ? (
                <>
                  <small>
                    {key === "purifier_power"
                      ? "Share of samples"
                      : display(r.low) + "–" + display(r.high) + suffix}
                  </small>
                  <small>
                    {r.samples} samples · {r.coverage < 75 ? "partial · " : ""}
                    {r.coverage}% covered
                  </small>
                </>
              ) : (
                <small>No readings during sleep</small>
              )}
            </div>
          );
        })}
      </div>
      {!day && (
        <>
          <p className="plot-note">
            Means use the recorded interval from bedtime to wake, including time awake. Latest readings{" "}
            {data.latest
              .map(
                (l) =>
                  (l.source === "govee" ? "Govee " : "Levoit ") +
                  date.format(new Date(l.date)) +
                  " at " +
                  clock.format(new Date(l.date)),
              )
              .join(" · ")}
            .
          </p>
          <div className="night-compare">
            <h3>Compare your nights</h3>
            <select
              aria-label="Condition to compare"
              value={metric}
              onChange={(e) => setMetric(e.target.value as Metric)}
            >
              {metrics.map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
          </div>
          {groups ? (
            <div className="night-groups">
              {groups.map((g, i) => (
                <div key={i}>
                  <span>
                    {g.low === g.high ? g.low : g.low + "–" + g.high}
                    {unit} · {g.count} nights
                  </span>
                  <strong>{g.efficiency}% efficiency</strong>
                  <span>
                    {hours(g.mins)} asleep · {hours(g.window)} in bed on average
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="plot-note">
              {fixed
                ? label +
                  " was the same across all " +
                  matched +
                  " qualifying nights. There are no different levels to compare."
                : "Waiting for at least five nights on each side of the median with distinct readings."}
            </p>
          )}
          <p className="plot-note">
            {matched} of {data.nights.length} recorded nights in the last 90 days have sleep efficiency and
            at least 75% {label.toLowerCase()} coverage.{" "}
            {groups
              ? "Groups split at your median. Bedtime, sleep opportunity and other factors may explain differences."
              : ""}
          </p>
          <p className="night-tip">
            {short >= 5 ? (
              <>
                <b>
                  Time in bed was under seven hours on {short} of {data.nights.length} nights.
                </b>{" "}
                Try winding down 30 minutes earlier for one week. Keep your wake time and room settings
                consistent, then compare sleep duration and how rested you feel.
              </>
            ) : metric === "purifier_power" || metric === "fan_speed" ? (
              "Keep your usual purifier routine and note noise or awakenings in your journal."
            ) : metric === "pm25" ? (
              "Check whether higher particle readings coincide with awakenings. Note unusual smoke, cooking or open windows."
            ) : (
              "For a clearer comparison, keep your bedtime and wake time similar for a week. Change one comfort setting at a time and note how rested you feel."
            )}
          </p>
        </>
      )}
    </section>
  );
}
