"use client";

import { useEffect, useState } from "react";
import { Check, ChevronDown, CloudSun, Moon, Sun } from "lucide-react";
import { clientApi } from "@/lib/client-api";
import { dateKey } from "@/lib/journal";
import type { EnvironmentDay } from "@/lib/environment.mts";
import {
  fields,
  fieldKeys,
  feelings,
  feelingKeys,
  lags,
  type Ratings,
  type Slot,
} from "@/lib/environment-fields.mts";
import "./environment.css";

type Reply = { location: string; record: EnvironmentDay | null };
type Checks = EnvironmentDay["checkins"];
const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  hour: "numeric",
  timeZoneName: "short",
});
const show = (v?: number | null, unit = "", signed = false) =>
  v == null ? "—" : (signed && v > 0 ? "+" : "") + v + unit;
const slots = ["morning", "evening"] as const;

function Checkins({ day, initial }: { day: string; initial: Checks }) {
  const [saved, setSaved] = useState(initial);
  const [slot, setSlot] = useState<Slot>();
  const [ratings, setRatings] = useState<Ratings>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save(clear = false) {
    if (!slot || busy) return;
    if (clear && !window.confirm("Remove this " + slot + " check-in?")) return;
    setBusy(true);
    setMessage("");
    try {
      const next = clear ? {} : ratings;
      await clientApi("/api/environment", {
        method: "PUT",
        body: JSON.stringify({ day, slot, ratings: next }),
      });
      setSaved({ ...saved, [slot]: clear ? undefined : next });
      setSlot(undefined);
      setMessage(clear ? "Check-in removed." : "Check-in saved.");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="env-check">
      <div className="env-bar">
        <strong>How do you feel?</strong>
        {slots.map((key) => {
          const Icon = key === "morning" ? Sun : Moon;
          return (
            <button
              key={key}
              disabled={busy || !!slot}
              aria-pressed={slot === key}
              onClick={() => {
                setSlot(key);
                setRatings(saved[key] ?? {});
                setMessage("");
              }}
            >
              <Icon size={14} />
              {key === "morning" ? "Morning" : "Evening"}
              {saved[key] && <Check size={15} aria-label="Saved" />}
            </button>
          );
        })}
      </div>
      {slot && (
        <div className="env-form">
          <p>
            Rate your {slot} on {day}. Tap again to clear a rating. Skip anything you didn’t notice.
          </p>
          {feelingKeys.map((key, index) => (
            <div key={key}>
              {(index === 0 || index === 3) && (
                <p>{index === 0 ? "0 = very low · 10 = excellent" : "0 = none · 10 = severe"}</p>
              )}
              <div className="env-rating" role="group" aria-label={feelings[key]}>
                <strong>{feelings[key]}</strong>
                {Array.from({ length: 11 }, (_, n) => (
                  <button
                    key={n}
                    disabled={busy}
                    aria-pressed={ratings[key] === n}
                    aria-label={feelings[key] + " " + n}
                    onClick={() => {
                      const next = { ...ratings };
                      if (next[key] === n) delete next[key];
                      else next[key] = n;
                      setRatings(next);
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="env-bar">
            {saved[slot] && (
              <button disabled={busy} onClick={() => save(true)}>
                Remove
              </button>
            )}
            <button
              disabled={busy}
              onClick={() => {
                setSlot(undefined);
                setMessage("");
              }}
            >
              Cancel
            </button>
            <button
              className="env-save"
              disabled={busy || !Object.keys(ratings).length}
              onClick={() => save()}
            >
              {busy ? "Saving…" : "Save check-in"}
            </button>
          </div>
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}

function weather(code: number) {
  const sky: Record<number, string> = {
    0: "Clear",
    1: "Mostly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Icy fog",
  };
  if (sky[code]) return sky[code];
  if ([51, 53, 55].includes(code)) return "Drizzle";
  if ([56, 57, 66, 67].includes(code)) return "Freezing rain or drizzle";
  if ([61, 63, 65, 80, 81, 82].includes(code)) return "Rain";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "Snow";
  return code >= 95 ? "Thunderstorm" : "WMO " + code;
}

function Conditions({ record }: { record: EnvironmentDay }) {
  const hours = record.hours!;
  const [index, setIndex] = useState(hours.length - 1);
  const row = hours[index],
    v = row.values;
  return (
    <>
      <div className="env-stats">
        <div>
          Outside<b>{show(v.temperature_2m, "°F")}</b>
        </div>
        <div>
          Humidity<b>{show(v.relative_humidity_2m, "%")}</b>
        </div>
        <div>
          Pressure · 6h<b>{show(row.changes[6], " hPa", true)}</b>
        </div>
        <div>
          US AQI<b>{show(v.us_aqi)}</b>
        </div>
      </div>
      <details>
        <summary>
          <ChevronDown size={15} />
          Hourly details &amp; indoor comparison <span>{clock.format(new Date(row.date))}</span>
        </summary>
        <label>
          Outdoor estimates
          <select
            aria-label="Outdoor hour"
            value={index}
            onChange={(e) => setIndex(Number(e.target.value))}
          >
            {hours.map((h, i) => (
              <option key={h.date} value={i}>
                {clock.format(new Date(h.date))}
              </option>
            ))}
          </select>
        </label>
        <dl>
          {fieldKeys.map((k) => (
            <div key={k}>
              <dt>{fields[k][0]}</dt>
              <dd>
                {k === "weather_code" && v.weather_code != null
                  ? weather(v.weather_code)
                  : k === "is_day" && v.is_day != null
                    ? v.is_day
                      ? "Day"
                      : "Night"
                    : k === "sunshine_duration" && v[k] != null
                      ? show(Math.round(v[k] / 60), " min")
                      : show(v[k], fields[k][1] ? " " + fields[k][1] : "")}
              </dd>
            </div>
          ))}
        </dl>
        <h3>
          Pressure change <small>hPa</small>
        </h3>
        <div className="env-stats env-pressure">
          {lags.map((n) => (
            <div key={n}>
              {n}h<b>{show(row.changes[n], "", true)}</b>
            </div>
          ))}
        </div>
        <h3>Daily averages · Matched hours</h3>
        <table>
          <thead>
            <tr>
              <th>Measure</th>
              <th>In</th>
              <th>Out</th>
              <th>In − out</th>
              <th>Hours</th>
            </tr>
          </thead>
          <tbody>
            {(["temperature", "humidity", "pm25"] as const).map((key, i) => {
              const pair = record.matched[key];
              return (
                <tr key={key}>
                  <th>{["Temp °F", "Humidity %", "PM2.5 µg/m³"][i]}</th>
                  <td>{show(pair.inside)}</td>
                  <td>{show(pair.outside)}</td>
                  <td>{show(pair.difference, "", true)}</td>
                  <td>{pair.hours}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>
          Humidity differences use percentage points. Each hour with both indoor and outdoor data counts
          once.
        </p>
        <p>
          Available hours out of {record.expected} · Temperature {record.counts.temperature_2m} · PM2.5{" "}
          {record.counts.pm2_5}. Outdoor estimates may differ from what you experienced. A dash means no
          reading.
        </p>
        <a href="https://open-meteo.com/en/docs/air-quality-api" target="_blank" rel="noreferrer">
          Open-Meteo · CAMS global air quality ↗
        </a>
      </details>
    </>
  );
}

export function Environment({ day }: { day: string }) {
  const [data, setData] = useState<Reply>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    clientApi<Reply>("/api/environment?day=" + encodeURIComponent(day), { signal: controller.signal })
      .then((r) => {
        if (!controller.signal.aborted) setData(r);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [day]);
  return (
    <section className="card outdoor-card env-card" aria-label="Environment and check-ins">
      <header>
        <div>
          <CloudSun size={20} />
          <h2>Environment</h2>
        </div>
        <span>
          {data?.location} · {day}
        </span>
      </header>
      {error ? (
        <p role="alert">Couldn’t load conditions or check-ins. Refresh to retry.</p>
      ) : !data ? (
        <p>Loading conditions…</p>
      ) : (
        <>
          {data.record?.hours?.length ? (
            <Conditions record={data.record} />
          ) : (
            <p>No outdoor estimates saved for this date.</p>
          )}
          {day <= dateKey() && <Checkins day={day} initial={data.record?.checkins ?? {}} />}
        </>
      )}
    </section>
  );
}
