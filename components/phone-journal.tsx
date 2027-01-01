"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  Activity,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Droplets,
  Leaf,
  Link2,
  MoreHorizontal,
  Pill,
  Plus,
  Settings2,
  Utensils,
  X,
} from "lucide-react";
import { type Kind, type JournalEntry } from "@/lib/journal";
import type { Substance } from "@/lib/substances";

const query = "(max-width: 760px)";
function subscribe(update: () => void) {
  const media = matchMedia(query);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}
export function usePhoneLayout() {
  return useSyncExternalStore(
    subscribe,
    () => matchMedia(query).matches,
    () => false,
  );
}

type Tab = "journal" | "routine" | "insights" | "foods" | "connections" | "settings";
type Open = (kind: Kind, cannabis?: boolean) => void;
const actions = [
  ["meal", "Meal", Utensils, "peach"],
  ["stool", "Bowel", Droplets, "sage"],
  ["symptom", "Symptom", Activity, "lavender"],
  ["medication", "Dose", Pill, "sand"],
  ["medication", "Cannabis", Leaf, "sage"],
] as const;

function QuickLog({ open }: { open: Open }) {
  return (
    <div className="phone-actions">
      {actions.map(([kind, label, Icon, color]) => (
        <button
          key={label}
          aria-label={"Log " + (kind === "stool" ? "bowel movement" : label.toLowerCase())}
          onClick={() => open(kind, label === "Cannabis")}
        >
          <span className={"icon-tile " + color}>
            <Icon size={22} strokeWidth={1.8} />
          </span>
          {label}
        </button>
      ))}
    </div>
  );
}

type Nav = {
  meals: JournalEntry[];
  repeat: (meal: JournalEntry) => void;
  tab: Tab;
  go: (tab: Tab) => void;
  open: Open;
};
export function PhoneNavigation({ tab, go, open, meals, repeat }: Nav) {
  const [sheet, setSheet] = useState<"more" | "log" | null>(null);
  useEffect(() => {
    if (!sheet) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheet(null);
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [sheet]);
  const repeats = sheet === "log" ? meals.filter((m) => m.details.meal?.components.length).slice(0, 3) : [];
  const tabs = [
    ["journal", "Journal", BookOpen],
    ["routine", "Routine", Pill],
    ["log", "Log", Plus],
    ["insights", "Insights", Activity],
    ["more", "More", MoreHorizontal],
  ] as const;
  return (
    <>
      <nav className="phone-nav" aria-label="Main">
        {tabs.map(([key, label, Icon]) => (
          <button
            key={key}
            className={"phone-" + key}
            aria-current={
              tab === key || (key === "more" && ["foods", "connections", "settings"].includes(tab))
                ? "page"
                : undefined
            }
            onClick={() => (key === "more" || key === "log" ? setSheet(key) : go(key))}
          >
            <Icon size={23} />
            {label}
          </button>
        ))}
      </nav>
      {sheet && (
        <div className="phone-shade" onClick={() => setSheet(null)}>
          <section
            role="dialog"
            aria-modal="true"
            className="phone-sheet"
            aria-label={sheet === "log" ? "Log entry" : "More"}
          >
            <div>
              <h2>{sheet === "log" ? "Log entry" : "More"}</h2>
              <button autoFocus aria-label="Close">
                <X size={20} />
              </button>
            </div>
            {sheet === "log" ? (
              <>
                <QuickLog open={open} />
                {!!repeats.length && <h3>Repeat a meal</h3>}
                {repeats.map((meal) => (
                  <button key={meal.id} onClick={() => repeat(meal)}>
                    <Utensils size={18} />
                    <span className="phone-repeat">{meal.title}</span>
                    <ChevronRight size={17} />
                  </button>
                ))}
              </>
            ) : (
              (
                [
                  ["foods", "Foods", Leaf],
                  ["connections", "Connections", Link2],
                  ["settings", "Settings", Settings2],
                ] as const
              ).map(([key, label, Icon]) => (
                <button key={key} onClick={() => go(key)}>
                  <Icon size={20} />
                  {label}
                  <ChevronRight size={17} />
                </button>
              ))
            )}
          </section>
        </div>
      )}
    </>
  );
}

type JournalProps = {
  day: string;
  today: string;
  week: string[];
  entries: Map<string, JournalEntry[]>;
  select: (day: string) => void;
  items: Substance[];
  log: (item: Substance) => void;
  routine: () => void;
  open: Open;
  details: boolean;
  showDetails: (value: boolean) => void;
};

export function PhoneJournal({
  day,
  today,
  week,
  entries,
  select,
  items,
  log,
  routine,
  open,
  details,
  showDetails,
}: JournalProps) {
  const date = new Date(day + "T12:00:00Z");
  const active = items.filter((item) => item.status === "current" || item.status === "as_needed");
  const events = entries.get(today) ?? [];
  return (
    <div className="phone-journal">
      <div className="phone-date">
        <h1>
          {day === today
            ? "Today"
            : date.toLocaleDateString(undefined, {
                weekday: "long",
                timeZone: "UTC",
              })}
        </h1>
        {day !== today && <button onClick={() => select(today)}>Today</button>}
        <label>
          <CalendarDays size={16} />
          {date.toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          })}
          <input
            aria-label="Journal date"
            type="date"
            value={day}
            max={today}
            onChange={(e) => e.target.value && select(e.target.value)}
          />
        </label>
      </div>
      <div className="phone-week">
        {week.map((d) => (
          <button key={d} aria-label={"View " + d} aria-pressed={d === day} onClick={() => select(d)}>
            <small>
              {new Date(d + "T12:00:00Z").toLocaleDateString(undefined, {
                weekday: "short",
                timeZone: "UTC",
              })}
            </small>
            {Number(d.slice(-2))}
            <i className={entries.has(d) ? "logged" : ""} />
          </button>
        ))}
      </div>
      <h2>Quick log{day !== today && <small> · Records for now</small>}</h2>
      <QuickLog open={open} />
      <button className="phone-routine-link" onClick={routine}>
        <Pill size={17} />
        Your routine
        <small>{items.length ? "Manage" : "Add an item"}</small>
        <ChevronRight size={15} />
      </button>
      {!!active.length && (
        <div className="phone-presets">
          {active.map((item) => {
            const last = events.find(
              (entry) => entry.kind === "medication" && entry.details.substanceId === item.id,
            );
            return (
              <button key={item.id} onClick={() => log(item)}>
                <strong>{item.name}</strong>
                <small>
                  {last
                    ? `Today · ${last.details.change?.replaceAll("_", " ") ?? "Logged"} · ${new Date(last.occurredAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC" })}`
                    : item.schedule || (item.status === "as_needed" ? "As needed" : "Record event")}
                </small>
              </button>
            );
          })}
        </div>
      )}
      <div className="phone-segments">
        <button aria-pressed={!details} onClick={() => showDetails(false)}>
          Timeline
        </button>
        <button aria-pressed={details} onClick={() => showDetails(true)}>
          Daily overview
        </button>
      </div>
    </div>
  );
}
