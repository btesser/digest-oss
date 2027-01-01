"use client";
import { ArrowRight, CheckCircle2, ClipboardList } from "lucide-react";
import { type JournalEntry } from "@/lib/journal";
import { compareEntriesNewestFirst } from "@/lib/chronology";
export function JournalFollowups({
  entries,
  onOpen,
}: {
  entries: JournalEntry[];
  onOpen: (entry: JournalEntry) => void;
}) {
  const pending = entries
    .filter((e) => e.kind === "meal" && e.occurredAt)
    .sort(compareEntriesNewestFirst)
    .flatMap((e) => {
      const meal = e.details.meal;
      const reason = !meal?.components.length
        ? "Add a food breakdown"
        : meal.consumption !== "confirmed" && meal.consumption !== "partial"
          ? "Confirm what you ate"
          : null;
      return reason ? [{ entry: e, reason }] : [];
    });
  return (
    <section className="card journal-followups">
      <div className="section-head">
        <h2>Meal follow-ups</h2>
        <ClipboardList size={17} />
      </div>
      {pending.length ? (
        <>
          <p>
            {pending.length} saved {pending.length === 1 ? "meal has" : "meals have"} details to finish.
          </p>
          <div className="followup-list">
            {pending.slice(0, 4).map(({ entry, reason }) => (
              <button key={entry.id} onClick={() => onOpen(entry)}>
                <span>
                  <strong>{entry.title}</strong>
                  <small>
                    {new Date(entry.occurredAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
                    })}{" "}
                    · {reason}
                  </small>
                </span>
                <ArrowRight size={15} />
              </button>
            ))}
          </div>
          {pending.length > 4 && (
            <small>Showing the 4 most recent. Search your journal to find the rest.</small>
          )}
        </>
      ) : (
        <div className="followups-clear">
          <CheckCircle2 size={22} />
          <p>No unfinished meals in your loaded journal.</p>
        </div>
      )}
      <small>Planned meals stay out of intake totals until you confirm consumption.</small>
    </section>
  );
}
