"use client";
import { useMemo, useState } from "react";
import { ArrowUpRight, BarChart3 } from "lucide-react";
import { dateKey, type JournalEntry } from "@/lib/journal";
import { journalTrends } from "@/lib/journal-trends";
import type { ThroneObservation } from "@/lib/throne-store.mts";
import "@/app/trends.css";

type Props = {
  entries: JournalEntry[];
  throneSessions?: ThroneObservation[];
  selectedDay?: string;
  endDay?: string;
  entriesLimited?: boolean;
  onSelectDay: (day: string) => void;
};
const label = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const plural = (count: number, singular: string, pluralForm = `${singular}s`) =>
  `${count} ${count === 1 ? singular : pluralForm}`;

export function JournalTrends({
  entries,
  throneSessions,
  selectedDay,
  endDay = dateKey(),
  entriesLimited = false,
  onSelectDay,
}: Props) {
  const [windowDays, setWindowDays] = useState<7 | 30>(7);
  const data = useMemo(
    () => journalTrends(entries, endDay, windowDays, throneSessions),
    [entries, endDay, windowDays, throneSessions],
  );
  const max = Math.max(1, ...data.days.map((day) => day.total));
  const missing = data.plannedMeals + data.unknownMeals + data.mealsMissingBreakdown;
  return (
    <section className="card journal-trends" aria-labelledby="journal-trends-title">
      <header className="trends-heading">
        <div>
          <span className="eyebrow">YOUR JOURNAL OVER TIME</span>
          <h2 id="journal-trends-title">A little perspective.</h2>
          <p>
            {label(data.startDay)} – {label(endDay)} · {process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC"}
          </p>
        </div>
        <div className="trends-period" role="group" aria-label="Trend period">
          {([7, 30] as const).map((value) => (
            <button key={value} aria-pressed={windowDays === value} onClick={() => setWindowDays(value)}>
              {value} days
            </button>
          ))}
        </div>
      </header>
      <div className="trends-summary">
        <div>
          <strong>
            {data.loggedDays}
            <small> / {windowDays}</small>
          </strong>
          <span>Days with observations</span>
        </div>
        <div>
          <strong>{data.confirmedMeals}</strong>
          <span>Confirmed meals & snacks</span>
        </div>
        <div>
          <strong>{data.stools}</strong>
          <span>Bowel movements logged</span>
        </div>
        <div>
          <strong>
            {data.averageSeverity === null ? "—" : data.averageSeverity.toFixed(1)}
            <small>{data.averageSeverity !== null ? " / 10" : ""}</small>
          </strong>
          <span>Average symptom rating</span>
          <small>
            {data.severityCount
              ? `${plural(data.severityCount, "rating")} · range ${data.severityRange![0]}–${data.severityRange![1]}`
              : "No symptom ratings recorded"}
          </small>
        </div>
      </div>
      <div className="trends-chart-heading">
        <h3>Daily observations</h3>
        <span>
          {plural(data.observedEntries, "entry", "entries")} · tap a day to open it{" "}
          <ArrowUpRight size={13} />
        </span>
      </div>
      <div className="trends-chart-scroll">
        <div
          className={`trends-chart ${windowDays === 30 ? "trends-chart-month" : ""}`}
          role="group"
          aria-label="Daily saved observations"
        >
          {data.days.map((day, index) => (
            <button
              key={day.day}
              className={`trends-day ${day.day === selectedDay ? "selected" : ""}`}
              onClick={() => onSelectDay(day.day)}
              aria-label={`${label(day.day)}: ${plural(day.meals, "confirmed meal")}, ${plural(day.stools, "bowel movement")}, ${plural(day.symptoms, "symptom entry", "symptom entries")}, ${plural(day.medications, "medicine or routine event")}${day.pendingMeals ? `, ${plural(day.pendingMeals, "meal with unconfirmed intake")}` : ""}. Open day.`}
            >
              <span className="trends-day-count">{day.total || ""}</span>
              <span className="trends-bar-track">
                <span className="trends-bar" style={{ height: `${(day.total / max) * 100}%` }}>
                  {day.meals > 0 && <span className="trends-segment-meal" style={{ flex: day.meals }} />}
                  {day.stools > 0 && <span className="trends-segment-stool" style={{ flex: day.stools }} />}
                  {day.symptoms > 0 && (
                    <span className="trends-segment-symptom" style={{ flex: day.symptoms }} />
                  )}
                  {day.medications > 0 && (
                    <span className="trends-segment-medication" style={{ flex: day.medications }} />
                  )}
                </span>
              </span>
              <span className="trends-day-label">
                {windowDays === 7 || index % 5 === 0 || index === windowDays - 1 ? label(day.day) : " "}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="trends-legend">
        <span>
          <i className="trends-segment-meal" />
          Meals
        </span>
        <span>
          <i className="trends-segment-stool" />
          Bowel movements
        </span>
        <span>
          <i className="trends-segment-symptom" />
          Symptoms
        </span>
        <span>
          <i className="trends-segment-medication" />
          Meds & routine events
        </span>
      </div>
      {!data.observedEntries && (
        <p className="trends-empty">
          <BarChart3 size={18} />
          {data.savedEntries
            ? "Only planned or unconfirmed intake is saved in this window. Confirm what happened to include it here."
            : "No observations in this window yet. Your saved entries will build this picture over time."}
        </p>
      )}
      <div className="trends-detail-grid">
        <div>
          <h3>Bristol types</h3>
          {data.bristolCount ? (
            <>
              <div className="trends-bristol">
                {data.bristol.map((value) => (
                  <div key={value.type}>
                    <span className="trends-bristol-track">
                      <span
                        style={{
                          height: `${(value.count / Math.max(...data.bristol.map((item) => item.count))) * 100}%`,
                        }}
                      />
                    </span>
                    <strong>{value.type}</strong>
                    <small>{value.count}</small>
                  </div>
                ))}
              </div>
              <p>
                {plural(data.bristolCount, "rated bowel movement")} of {data.stools} logged. Counts by type,
                1–7.
              </p>
            </>
          ) : (
            <p>No Bristol ratings recorded in this window.</p>
          )}
        </div>
        <div>
          <h3>What’s still missing</h3>
          {missing ? (
            <ul>
              {data.plannedMeals > 0 && <li>{plural(data.plannedMeals, "meal")} marked planned</li>}
              {data.unknownMeals > 0 && (
                <li>{plural(data.unknownMeals, "meal")} with intake unconfirmed</li>
              )}
              {data.mealsMissingBreakdown > 0 && (
                <li>{plural(data.mealsMissingBreakdown, "confirmed meal")} without a food breakdown</li>
              )}
            </ul>
          ) : (
            <p>
              {data.confirmedMeals
                ? "Saved confirmed meals have a food breakdown. Individual nutrient amounts may still be unknown."
                : "No confirmed meals in this window yet."}
            </p>
          )}
          {data.plannedDoses > 0 && (
            <p>{plural(data.plannedDoses, "planned dose")} excluded from daily observations.</p>
          )}
        </div>
      </div>
      <p className="trends-footnote">
        This describes saved observations. Days without symptom entries are unrecorded, not symptom-free.
        Planned and unconfirmed food are excluded from meal counts.
        {entriesLimited && " Only the latest loaded entries are included; earlier days may be incomplete."}
      </p>
    </section>
  );
}
