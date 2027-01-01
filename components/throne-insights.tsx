"use client";
import { digestPath } from "@/lib/digest-path";

import { useState } from "react";
import type { JournalEntry } from "@/lib/journal";
import { ThroneVisibleRed } from "./throne-visible-red";
import type { ThroneObservation } from "@/lib/throne-store.mts";

const scoreLabels: Record<string, string> = {
  gutHealthScore: "Gut health",
  hydrationScore: "Hydration",
  bathroomHabitsScore: "Bathroom habits",
  bristolStoolScale: "Bristol type",
};
const time = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
});
const previewSize = 15;

export function ThroneInsights({
  sessions,
  entries,
}: {
  sessions: ThroneObservation[];
  entries: JournalEntry[];
}) {
  const [entryId, setEntryId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [showAll, setShowAll] = useState(false);
  const stools = entries.filter((entry) => entry.kind === "stool");
  if (!sessions.length) return null;
  const visibleSessions = showAll ? sessions : sessions.slice(0, previewSize);

  async function save() {
    setSaving(true);
    setFeedback("");
    try {
      const response = await fetch(digestPath(`/api/throne/links/${encodeURIComponent(entryId)}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sessionId || null }),
      });
      if (!response.ok) throw new Error("Correction failed");
      setFeedback("Correction saved. Reload to see the updated link.");
    } catch {
      setFeedback("Could not save the correction. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card measurements">
      <h2>Throne sessions</h2>
      <p>
        {sessions.filter((session) => session.hasStool).length} stool sessions recorded by Throne in the
        last 90 days
      </p>
      <ul id="throne-session-list">
        {visibleSessions.map((session) => (
          <li key={session.id}>
            {time.format(new Date(session.completedAt))} · {session.hasStool ? "Stool" : "Other"}
            {Object.entries(session.scores)
              .filter(([, value]) => value !== null)
              .map(([name, value]) => (
                <span key={name}>
                  {" "}
                  · {scoreLabels[name] ?? name} {value}
                </span>
              ))}
            <ThroneVisibleRed detected={session.visibleRedDetected} />
            {session.linkedEntryIds.length > 0 && <span> · Journal note linked</span>}
          </li>
        ))}
      </ul>
      {sessions.length > previewSize && (
        <button
          type="button"
          className="btn secondary"
          aria-expanded={showAll}
          aria-controls="throne-session-list"
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? "Show recent sessions" : `Show all ${sessions.length} sessions`}
        </button>
      )}
      {stools.length > 0 && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label>
            Stool note{" "}
            <select
              value={entryId}
              onChange={(event) => {
                const id = event.target.value;
                setEntryId(id);
                setSessionId(sessions.find((session) => session.linkedEntryIds.includes(id))?.id ?? "");
              }}
            >
              <option value="">Choose a note</option>
              {stools.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {time.format(new Date(entry.occurredAt))} · {entry.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Throne session{" "}
            <select value={sessionId} onChange={(event) => setSessionId(event.target.value)}>
              <option value="">Leave unlinked</option>
              {sessions
                .filter((session) => session.hasStool)
                .map((session) => (
                  <option key={session.id} value={session.id}>
                    {time.format(new Date(session.completedAt))}
                  </option>
                ))}
            </select>
          </label>
          <button className="btn" disabled={!entryId || saving}>
            Save correction
          </button>
          <p role="status">{feedback}</p>
        </form>
      )}
    </section>
  );
}
