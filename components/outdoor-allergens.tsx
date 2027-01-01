"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Wind } from "lucide-react";
import { clientApi } from "@/lib/client-api";
import { dateKey } from "@/lib/journal";
import type { CityDay } from "@/lib/pollen-history.mts";
import type { Forecast, ForecastStatus, peaks } from "@/lib/allergens.mts";
import "./outdoor-allergens.css";

type DayData = Forecast & { peaks: ReturnType<typeof peaks> };
type Result = { day: string; forecast?: DayData | null; city?: CityDay | null; error?: boolean };
const groups = [
  ["tree", "Tree pollen"],
  ["grass", "Grass pollen"],
  ["weed", "Weed pollen"],
  ["mold", "Outdoor mold"],
] as const;
const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  hour: "numeric",
  minute: "2-digit",
});

export function OutdoorAllergens({ day, status }: { day: string; status: ForecastStatus }) {
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    const controller = new AbortController();
    clientApi<{ forecast: DayData | null; city: CityDay | null }>(
      "/api/allergens?day=" + encodeURIComponent(day),
      { signal: controller.signal },
    )
      .then(({ forecast, city }) => {
        if (!controller.signal.aborted) setResult({ day, forecast, city });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ day, error: true });
      });
    return () => controller.abort();
  }, [day, status]);
  const current = result?.day === day ? result : undefined;
  const forecast = current?.forecast;
  const city = current?.city;
  const message = !current
    ? "Checking the forecast…"
    : current.error
      ? "Couldn’t load this forecast. Refresh the journal to retry."
      : day === dateKey()
        ? "Today’s forecast hasn’t arrived yet."
        : "No forecast saved for this day.";

  return (
    <section className="card outdoor-card" aria-label="Outdoor allergens">
      <header>
        <div>
          <Wind size={18} aria-hidden="true" />
          <h2>Pollen &amp; mold</h2>
        </div>
        {(!city || forecast) && <span>{status.location} · Outdoor forecast</span>}
      </header>
      {!forecast ? (
        !city && (
          <p className="plot-note" role="status">
            {message}
          </p>
        )
      ) : (
        <>
          <div className="outdoor-scores">
            {groups.map(([group, label]) => {
              const peak = forecast.peaks.find((item) => item.group === group);
              return (
                <div key={group}>
                  <div>
                    <span>{label}</span>
                    <strong>
                      {peak ? (
                        <>
                          {peak.score}
                          <small>/100</small>
                        </>
                      ) : (
                        "—"
                      )}
                    </strong>
                  </div>
                  <div className="outdoor-meter" aria-hidden="true">
                    <i style={{ width: (peak?.score ?? 0) + "%" }} />
                  </div>
                </div>
              );
            })}
          </div>
          <details key={day}>
            <summary>
              <ChevronDown size={15} aria-hidden="true" />
              Species scores
              <span>Airmine · {clock.format(new Date(forecast.importedAt))}</span>
            </summary>
            <p className="plot-note">
              Each group shows its highest species score. Higher scores mean a higher forecast level. Your
              personal exposure and indoor conditions can differ.
            </p>
            <dl>
              {Object.entries(forecast.scores)
                .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                .map(([name, score]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{score}</dd>
                  </div>
                ))}
            </dl>
            <a href={status.url} target="_blank" rel="noreferrer">
              Current neighborhood forecast on Airmine ↗
            </a>
          </details>
        </>
      )}
      {city && (
        <div className="outdoor-city">
          <h3>
            City pollen · Daily mean <span>grains/m³</span>
          </h3>
          <dl>
            {(["tree", "grass", "weed"] as const).map((key) => (
              <div key={key}>
                <dt>{key.charAt(0).toUpperCase() + key.slice(1)}</dt>
                <dd>{city[key]}</dd>
              </div>
            ))}
          </dl>
          <p className="plot-note">
            Pollen Monitor · Citywide estimates from {city.hours} of {city.expectedHours} hours.
            {!forecast && " No neighborhood forecast or mold data saved for this day."}
          </p>
        </div>
      )}
    </section>
  );
}
