"use client";

import { ArrowRight, Droplets } from "lucide-react";
import { ThroneVisibleRed } from "./throne-visible-red";
import type { ThroneObservation } from "@/lib/throne-store.mts";

const time = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
});

export function ThroneDay({
  sessions,
  latestDayLabel,
  onLatest,
}: {
  sessions: ThroneObservation[];
  latestDayLabel?: string;
  onLatest: () => void;
}) {
  if (!sessions.length && !latestDayLabel) return null;

  return (
    <section className="throne-day" aria-label="Throne bowel movements">
      <div className="section-head">
        <div className="heading-with-dot">
          <Droplets size={17} />
          <h3>Throne bowel movements</h3>
        </div>
        {!sessions.length && latestDayLabel && (
          <button className="text-btn" onClick={onLatest}>
            Latest: {latestDayLabel} <ArrowRight size={15} />
          </button>
        )}
      </div>
      {sessions.length > 0 && (
        <ul className="throne-day-list">
          {sessions.map((session) => (
            <li key={session.id}>
              <time dateTime={session.completedAt}>{time.format(new Date(session.completedAt))}</time>
              <span>Bowel movement</span>
              {session.scores.bristolStoolScale != null && (
                <span>Bristol {session.scores.bristolStoolScale}</span>
              )}
              <ThroneVisibleRed detected={session.visibleRedDetected} />
              {session.linkedEntryIds.length > 0 && <span>Journal note linked</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
