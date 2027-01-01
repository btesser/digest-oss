"use client";
import type { EnvironmentDay } from "@/lib/environment.mts";
import { fields, fieldKeys, feelings, feelingKeys, type Feeling } from "@/lib/environment-fields.mts";
import { useEffect, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { clientApi } from "@/lib/client-api";
import { dateKey, type JournalEntry } from "@/lib/journal";
import { shiftCalendarDay } from "@/lib/journal-trends";
import { readingTime } from "@/lib/lingo-csv.mts";
import {
  series,
  trendRows,
  type GlucoseWindow,
  type Measure,
  type TrendRow,
} from "@/lib/connected-trends.mts";
import type { LingoStatus } from "./lingo-import";

const dayName = (day: string) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  hour: "numeric",
  minute: "2-digit",
});
const green = "#286451",
  rust = "#ab502c",
  blue = "#426a97";
const axis = { fontSize: 10, fill: "#647265" };
const tooltip = { borderRadius: 10, fontSize: 12, border: "1px solid #dfe5d9", background: "#fffefa" };
type WindowData = GlucoseWindow & { metrics?: Measure[]; environment?: EnvironmentDay[] };

function useWindow(start: string, end: string, version: Measure[]) {
  const [data, setData] = useState<{ key: string; result?: WindowData; error?: string }>();
  const key = start + "/" + end;
  useEffect(() => {
    const controller = new AbortController();
    clientApi<WindowData>(`/api/lingo?start=${start}&end=${end}`, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setData({ key, result });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setData({ key, error: "Could not load measurements. Refresh to retry." });
      });
    return () => controller.abort();
  }, [key, start, end, version]);
  return data?.key === key ? data : undefined;
}

type Channel = { key: string; label: string; color: string };
function DailyPlot({
  rows,
  title,
  unit,
  channels,
  openDay,
  action,
}: {
  rows: TrendRow[];
  title: string;
  unit: string;
  channels: Channel[];
  openDay: (day: string) => void;
  action?: React.ReactNode;
}) {
  const recorded = rows.filter((row) => channels.some((c) => row[c.key] != null));
  const last = recorded.at(-1);
  return (
    <section className="metric-plot" aria-label={title}>
      <div className="plot-header">
        <h3>{title}</h3>
        <span>{unit}</span>
      </div>
      {last ? (
        <>
          <div className="plot-last">
            {channels.map((c) => {
              const row = recorded.findLast((r) => r[c.key] != null);
              return (
                <span key={c.key}>
                  <i style={{ background: c.color }} />
                  {c.label} <b>{row?.[c.key] ?? "—"}</b>
                  {title === "WHOOP" || title === "Renpho" ? " " + unit : ""}
                  {row && row !== last ? " · " + dayName(row.day) : ""}
                </span>
              );
            })}
            <small>{dayName(last.day)}</small>
          </div>
          <div
            className="plot-area"
            onClick={(event) => {
              // Derive the nearest date even when a touch has no active hover tooltip.
              const rect = event.currentTarget.getBoundingClientRect();
              const left = 1 + 40 + 8,
                right = 15 + 8; // chart margins, Y axis and X padding below
              const fraction = (event.clientX - rect.left - left) / (rect.width - left - right);
              const index = Math.round(Math.max(0, Math.min(1, fraction)) * (rows.length - 1));
              if (rows[index]) openDay(rows[index].day);
            }}
          >
            <ResponsiveContainer
              width="100%"
              height="100%"
              minWidth={0}
              initialDimension={{ width: 300, height: 166 }}
            >
              <LineChart data={rows} margin={{ right: 15, left: 1, top: 10, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e5e9e0" strokeDasharray="3 3" />
                <XAxis
                  dataKey="day"
                  tickFormatter={dayName}
                  tick={axis}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={16}
                  padding={{ left: 8, right: 8 }}
                />
                <YAxis
                  width={40}
                  tick={axis}
                  tickLine={false}
                  axisLine={false}
                  domain={unit === "/10" ? [0, 10] : unit === "Forecast /100" ? [0, 100] : ["auto", "auto"]}
                  tickCount={4}
                />
                <Tooltip
                  contentStyle={tooltip}
                  labelFormatter={(value) => dayName(String(value))}
                  cursor={{ stroke: "#a3aca2" }}
                />
                {channels.map((c) => (
                  <Line
                    key={c.key}
                    dataKey={c.key}
                    name={c.label}
                    type="linear"
                    stroke={c.color}
                    strokeWidth={2.2}
                    isAnimationActive={false}
                    connectNulls={false}
                    dot={{ r: rows.length > 30 ? 1.8 : 3, fill: c.color, strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <details className="plot-values">
            <summary>
              {recorded.length} of {rows.length} days with readings
            </summary>
            {recorded.map((row) => (
              <button key={row.day} onClick={() => openDay(row.day)}>
                <b>{dayName(row.day)}</b>
                <span>
                  {channels.map((c) => c.label + " " + (row[c.key] ?? "—")).join(" · ")} {unit}
                </span>
              </button>
            ))}
          </details>
        </>
      ) : (
        <div className="plot-empty">No readings in this period.{action}</div>
      )}
    </section>
  );
}

const environmentOptions = [
  ["biggest6h", "Largest 6h pressure change", "hPa"],
  ["pressureRange", "Pressure range", "hPa"],
  ["temperatureRange", "Temperature range", "°F"],
  ["sunshineHours", "Sunshine", "h"],
  ["daylightSamples", "Daylight hours sampled", "h"],
  ["precipitationIn", "Precipitation", "in"],
  ...fieldKeys
    .filter(
      (k) =>
        !["weather_code", "is_day", "sunshine_duration", "precipitation", "wind_direction_10m"].includes(k),
    )
    .map((k) => [k, fields[k][0], fields[k][1]]),
  ["time_in_daylight", "Time in daylight · Apple Health", "min"],
  ["environmental_audio_exposure", "Noise · Apple Health", "dBA"],
];

function EnvironmentPlots({
  days,
  rows,
  openDay,
}: {
  days: EnvironmentDay[];
  rows: TrendRow[];
  openDay: (day: string) => void;
}) {
  const [metric, setMetric] = useState("biggest6h");
  const [feeling, setFeeling] = useState<Feeling>("energy");
  const [, label, unit] = environmentOptions.find((o) => o[0] === metric)!;
  const byDay = new Map(days.map((d) => [d.day, d]));
  const data = rows.map((row) => {
    const d = byDay.get(row.day);
    return {
      ...row,
      ...d?.means,
      pressureRange: d?.pressureRange ?? null,
      temperatureRange: d?.temperatureRange ?? null,
      biggest6h: d?.biggest6h ?? null,
      sunshineHours: d?.sunshineHours ?? null,
      daylightSamples: d?.daylightSamples ?? null,
      precipitationIn: d?.precipitationIn ?? null,
      morning: d?.checkins.morning?.[feeling] ?? null,
      evening: d?.checkins.evening?.[feeling] ?? null,
    } as TrendRow;
  });
  const matched = data.filter((r) => r[metric] != null && (r.morning != null || r.evening != null));
  return (
    <>
      <div className="plot-choice env-plot">
        <label>
          <select
            aria-label="Environmental measurement"
            value={metric}
            onChange={(e) => setMetric(e.target.value)}
          >
            {environmentOptions.map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <DailyPlot
          rows={data}
          title="Environment"
          unit={unit}
          channels={[{ key: metric, label: label + " " + unit, color: blue }]}
          openDay={openDay}
        />
        <p className="plot-note">
          {metric === "biggest6h"
            ? "Signed change with the largest magnitude ending that day. Negative values mean falling pressure."
            : metric === "time_in_daylight" || metric === "environmental_audio_exposure"
              ? "Daily summaries when imported from Apple Health."
              : "Open-Meteo and CAMS estimates. Daily means unless a total or range is shown. Today is partial."}
        </p>
      </div>
      <div className="plot-choice env-plot">
        <label>
          <select
            aria-label="Check-in rating"
            value={feeling}
            onChange={(e) => setFeeling(e.target.value as Feeling)}
          >
            {feelingKeys.map((k) => (
              <option key={k} value={k}>
                {feelings[k]}
              </option>
            ))}
          </select>
        </label>
        <DailyPlot
          rows={data}
          title="Check-ins"
          unit="/10"
          channels={[
            { key: "morning", label: "Morning", color: green },
            { key: "evening", label: "Evening", color: rust },
          ]}
          openDay={openDay}
        />
        <p className="plot-note">
          {matched.length} {matched.length === 1 ? "day" : "days"} with both {label.toLowerCase()} and{" "}
          {feelings[feeling].toLowerCase()}. Compare the same dates across charts. Missing ratings stay
          blank.
        </p>
      </div>
    </>
  );
}

export function ConnectedTrends({
  metrics,
  latest,
  openDay,
  connect,
}: {
  metrics: Measure[];
  latest: LingoStatus;
  openDay: (day: string) => void;
  connect: () => void;
}) {
  const today = dateKey();
  const [days, setDays] = useState(7);
  const [end, setEnd] = useState(today);
  const [whoop, setWhoop] = useState("recovery");
  const [room, setRoom] = useState("room_temperature");
  const [purifier, setPurifier] = useState("pm25");
  const [scale, setScale] = useState("weight");
  const dates = Array.from({ length: days }, (_, i) => shiftCalendarDay(end, i - days + 1));
  const data = useWindow(dates[0], end, metrics);
  const rows = trendRows(data?.result?.metrics ?? metrics, dates, data?.result?.daily ?? []);
  const choose = (source: string, pick: string, set: (key: string) => void, color: string) => {
    const all = series.filter((item) => item[0] === source);
    const recorded = all.filter(([, metric]) => rows.some((row) => row[metric] != null));
    const options = source === "totem_whoop" && recorded.length ? recorded : all;
    const [, key, label, unit] = options.find((item) => item[1] === pick) ?? options[0];
    const name =
      source === "totem_whoop"
        ? "WHOOP"
        : source === "govee"
          ? "Govee"
          : source === "levoit"
            ? "Levoit"
            : "Renpho";
    return (
      <div className="plot-choice">
        <label>
          <select
            aria-label={name + " measurement"}
            value={key}
            onChange={(event) => set(event.target.value)}
          >
            {options.map((option) => (
              <option key={option[1]} value={option[1]}>
                {option[2]}
              </option>
            ))}
          </select>
        </label>
        <DailyPlot
          rows={rows}
          title={name}
          unit={unit}
          channels={[{ key, label, color }]}
          openDay={openDay}
        />
      </div>
    );
  };
  return (
    <section className="card connected-trends">
      <header className="trends-heading">
        <div>
          <span className="eyebrow">CONNECTED MEASUREMENTS</span>
          <h2>Daily trends</h2>
          <div className="plot-dates">
            <button aria-label="Previous period" onClick={() => setEnd(shiftCalendarDay(end, -days))}>
              <ChevronLeft size={16} />
            </button>
            <span>
              {dayName(dates[0])} –{" "}
              <input
                aria-label="Chart period end date"
                type="date"
                min="2020-03-30"
                max={today}
                value={end}
                onChange={(event) => {
                  if (event.target.value) setEnd(event.target.value);
                }}
              />
            </span>
            <button
              aria-label="Next period"
              disabled={end >= today}
              onClick={() => setEnd([today, shiftCalendarDay(end, days)].sort()[0])}
            >
              <ChevronRight size={16} />
            </button>
            {end !== today && (
              <button className="text-btn" onClick={() => setEnd(today)}>
                Today
              </button>
            )}
          </div>
        </div>
        <div className="trends-period" role="group" aria-label="Connected chart period">
          {[7, 30, 90].map((n) => (
            <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>
              {n} days
            </button>
          ))}
        </div>
      </header>
      <p className="plot-note">
        Glucose includes Apple Health and Lingo imports. Dates use journal time. Neighborhood forecasts show
        the highest species score per group. City pollen shows modeled daily averages for completed days in
        grains/m³. Gaps indicate missing days. Tap a date on a chart to open the journal.
      </p>
      {!data ? (
        <p role="status">Loading readings…</p>
      ) : data.error ? (
        <p role="alert">{data.error}</p>
      ) : (
        <div className="plot-grid">
          <DailyPlot
            rows={rows}
            title="Blood glucose"
            unit="mg/dL"
            channels={[{ key: "glucose", label: "Glucose", color: green }]}
            openDay={openDay}
            action={
              latest ? (
                <button className="text-btn" onClick={() => openDay(dateKey(latest.date))}>
                  Open latest reading
                </button>
              ) : (
                <button className="text-btn" onClick={connect}>
                  Import a Lingo CSV →
                </button>
              )
            }
          />
          <DailyPlot
            rows={rows}
            title="FoodMarble breath tests"
            unit="ppm"
            channels={[
              { key: "hydrogen_ppm", label: "Hydrogen", color: blue },
              { key: "methane_ppm", label: "Methane", color: rust },
            ]}
            openDay={openDay}
          />
          {choose("totem_whoop", whoop, setWhoop, green)}
          {choose("renpho", scale, setScale, "#786398")}
          <EnvironmentPlots rows={rows} days={data.result?.environment ?? []} openDay={openDay} />
          <DailyPlot
            rows={rows}
            title="Outdoor pollen"
            unit="Forecast /100"
            channels={[
              { key: "tree_peak", label: "Trees", color: green },
              { key: "grass_peak", label: "Grass", color: rust },
              { key: "weed_peak", label: "Weeds", color: blue },
            ]}
            openDay={openDay}
          />
          <DailyPlot
            rows={rows}
            title="Outdoor mold"
            unit="Forecast /100"
            channels={[{ key: "mold_peak", label: "Mold", color: "#786398" }]}
            openDay={openDay}
          />
          <div className="city-pollen-trend">
            <DailyPlot
              rows={rows}
              title="City pollen · daily mean"
              unit="grains/m³"
              channels={[
                { key: "city_tree_pollen", label: "Trees", color: green },
                { key: "city_grass_pollen", label: "Grass", color: rust },
                { key: "city_weed_pollen", label: "Weeds", color: blue },
              ]}
              openDay={openDay}
            />
            <p className="plot-note">
              Pollen Monitor · Ambee estimates for the configured city. Open a day to check hourly coverage.
            </p>
          </div>
          {choose("govee", room, setRoom, "#197e84")}
          {choose("levoit", purifier, setPurifier, "#566ba1")}
        </div>
      )}
    </section>
  );
}

export function GlucoseDayChart({
  day,
  entries,
  metrics,
}: {
  day: string;
  entries: JournalEntry[];
  metrics: Measure[];
}) {
  const data = useWindow(day, day, metrics);
  if (data?.error) return <p role="alert">{data.error}</p>;
  const stats = data?.result?.daily[0];
  if (!stats) return null;
  const points: { ms: number; glucose: number | null }[] = [];
  for (const [timestamp, glucose] of data?.result?.readings ?? []) {
    const ms = Date.parse(timestamp),
      prior = points.at(-1);
    if (prior && ms - prior.ms > 6 * 60000) points.push({ ms: prior.ms + 300000, glucose: null });
    points.push({ ms, glucose });
  }
  const meals = entries.filter(
    (e) => e.kind === "meal" && ["confirmed", "partial"].includes(e.details.meal?.consumption ?? ""),
  );
  const lo = readingTime(day + " 00:00", "MDY", "journal")!,
    hi = readingTime(shiftCalendarDay(day, 1) + " 00:00", "MDY", "journal")!;
  return (
    <section className="card glucose-day">
      <div className="plot-header">
        <h2>Blood glucose</h2>
        <span>mg/dL</span>
      </div>
      <div className="plot-last">
        <span>
          Average <b>{stats.mean}</b>
        </span>
        <span>
          Range{" "}
          <b>
            {stats.low}–{stats.high}
          </b>
        </span>
        <small>{stats.samples} readings</small>
      </div>
      <div className="plot-area">
        <ResponsiveContainer
          width="100%"
          height="100%"
          minWidth={0}
          initialDimension={{ width: 300, height: 166 }}
        >
          <LineChart data={points} margin={{ top: 8, right: 18, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#e5e9e0" strokeDasharray="3 3" />
            <XAxis
              dataKey="ms"
              type="number"
              domain={[lo, hi]}
              ticks={[0, 6, 12, 18, 23].map((h) => readingTime(day + " " + h + ":00", "MDY", "journal")!)}
              tickFormatter={(v) => clock.format(v).replace(":00", "")}
              tick={axis}
              axisLine={false}
              tickLine={false}
            />
            <YAxis domain={["auto", "auto"]} tick={axis} width={38} axisLine={false} tickLine={false} />
            <Tooltip labelFormatter={(v) => clock.format(Number(v))} contentStyle={tooltip} />
            {meals.map((e) => (
              <ReferenceLine key={e.id} x={Date.parse(e.occurredAt)} stroke={rust} strokeDasharray="4 3" />
            ))}
            <Line
              dataKey="glucose"
              name="Glucose"
              unit=" mg/dL"
              type="linear"
              stroke={green}
              strokeWidth={2}
              isAnimationActive={false}
              dot={{ r: 1.2, fill: green, strokeWidth: 0 }}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {meals.length > 0 && (
        <div className="glucose-meals">
          {meals.map((e) => (
            <span key={e.id}>
              {clock.format(new Date(e.occurredAt))} · {e.title}
            </span>
          ))}
        </div>
      )}
      <p className="plot-note">
        Sensor readings in journal time.{meals.length > 0 ? " Dashed lines mark logged meals." : ""} Gaps
        show where no numeric readings were available.
      </p>
    </section>
  );
}
