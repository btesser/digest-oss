"use client";
import { PairedPhones } from "./paired-phones";
import { PhoneJournal, PhoneNavigation, usePhoneLayout } from "./phone-journal";
import "./phone.css";
import { Environment } from "@/components/environment";
import { OutdoorAllergens } from "@/components/outdoor-allergens";
import type { cityCoverage } from "@/lib/pollen-history.mts";
import type { ForecastStatus } from "@/lib/allergens.mts";
import { Measurements } from "@/components/measurements";
import { digestPath } from "@/lib/digest-path";
import { Welcome, ConnectionSetup } from "@/components/onboarding";

import { compareEntriesNewestFirst } from "@/lib/chronology";
import { preparePhoto } from "@/lib/client-photo";
import { useEffect, useMemo, useRef, useState } from "react";
import { ConnectedTrends, GlucoseDayChart } from "@/components/connected-trends";
import { LingoImport, type LingoStatus } from "@/components/lingo-import";
import { ThroneInsights } from "@/components/throne-insights";

import { SleepAir } from "@/components/sleep-air";
import { FoodMarbleDay, breathTests } from "@/components/foodmarble-day";
import { ThroneDay } from "@/components/throne-day";
import type { ThroneObservation, ThroneSyncStatus } from "@/lib/throne-store.mts";
import { JournalTrends } from "@/components/journal-trends";
import { JournalFollowups } from "@/components/journal-followups";
import { doseSummary } from "@/lib/dose";
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Bell,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Database,
  Download,
  Droplets,
  EyeOff,
  Edit3,
  Heart,
  Leaf,
  Link2,
  Loader2,
  Minus,
  MoreHorizontal,
  Pill,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import {
  stoolColors,
  stoolColorLabels,
  bristolLabels,
  dateKey,
  defaultPreferences,
  type JournalEntry,
  type JournalInput,
  type Kind,
  type Preferences,
} from "@/lib/journal";

import { mealInput, mealIngredients, type MealBreakdown } from "@/lib/meal";
import { FoodsLibrary } from "@/components/foods-library";
import { applyInterpretation } from "@/lib/interpretation";
import { emptyMeal } from "@/lib/meal";
import { MealEntryView } from "@/components/meal-entry-view";
import { MealBreakdownView } from "@/components/meal-breakdown";

import { NutrientFields } from "@/components/nutrient-fields";
import { NutritionShortcuts, QuickMacros } from "./nutrition-shortcuts";
import { emptyStrategy, type Strategy } from "@/lib/strategy-schema";
import type { Section } from "./strategy-shared";
import { NutritionDashboard } from "./nutrition-dashboard";
import { DailyNutritionView } from "@/components/daily-nutrition";
import { MealSupplements } from "@/components/meal-supplements";
import { DoseFields } from "@/components/dose-fields";
import { blankDose } from "@/lib/dose";
import { Routine } from "@/components/routine";
import { statusLabels, type Substance } from "@/lib/substances";

type Report = {
  id: string;
  title: string;
  summary: string;
  startDate: string;
  endDate: string;
  observations: string[];
  sources: string[];
  createdAt: string;
};
type Metric = {
  id: string;
  date: string;
  source: string;
  metric: string;
  value: string;
  unit: string;
  importedAt: string;
};
type State = {
  environment?: { first: string | null; weather: string | null; pollution: string | null };
  cityPollen?: ReturnType<typeof cityCoverage>;
  outdoor?: ForecastStatus;
  measurementCount?: number;
  lingo?: LingoStatus;
  throneSessions?: ThroneObservation[];
  throneSync?: ThroneSyncStatus | null;
  entriesLimited?: boolean;
  archiveOffset?: number | null;
  substances: Substance[];
  entries: JournalEntry[];
  preferences: Preferences;
  reports: Report[];
  measurements: Metric[];
  connections?: {
    enabled?: string[];
    liveAI: string;
    dailyReportScheduled?: boolean;
    photoReviewProvider?: "codex_cli" | "api" | null;
  };
  aiAllowance?: { reservedCents: number; maxCents: number };
};
type Tab = "foods" | "routine" | "journal" | "insights" | "connections" | "settings";
const nav = [
  { id: "journal" as Tab, label: "Journal", icon: Utensils },
  { id: "foods" as Tab, label: "Foods", icon: Leaf },
  { id: "routine" as Tab, label: "Routine", icon: Pill },
  { id: "insights" as Tab, label: "Insights", icon: Activity },
  { id: "connections" as Tab, label: "Connections", icon: Link2 },
  { id: "settings" as Tab, label: "Settings", icon: Settings2 },
];
const kindInfo = {
  meal: { label: "Meal", icon: Utensils, color: "peach" },
  stool: { label: "Bowel movement", icon: Droplets, color: "sage" },
  symptom: { label: "Symptom", icon: Activity, color: "lavender" },
  medication: { label: "Medicine / substance", icon: Pill, color: "sand" },
};
const initial: State = {
  substances: [],
  entries: [],
  preferences: defaultPreferences,
  reports: [],
  measurements: [],
};
const time = (d: string) =>
  new Date(d).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  });
const shortDate = (d: string) =>
  new Date(d.length === 10 ? d + "T12:00:00Z" : d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: d.length === 10 ? "UTC" : process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  });
function shiftDay(d: string, n: number) {
  const dt = new Date(d + "T12:00:00Z");
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}
async function api<T = Record<string, unknown>>(path: string, options?: RequestInit): Promise<T> {
  const r = await fetch(digestPath(path), {
    ...options,
    headers: {
      ...(options?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...options?.headers,
    },
    cache: "no-store",
  });
  const data = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(data.error || "Something went wrong. Please retry.");
  return data;
}
function newId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function Brand() {
  return (
    <div className="brand">
      <span className="brandmark">
        <Leaf size={23} strokeWidth={1.6} />
      </span>
      <span>
        digest<span className="brand-dot">.</span>
      </span>
    </div>
  );
}
function Label({ children }: { children: React.ReactNode }) {
  return <span className="eyebrow">{children}</span>;
}
function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      className={`toggle ${checked ? "on" : ""}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

export default function Digest({
  passkeysEnabled = false,
  paired = false,
}: {
  passkeysEnabled?: boolean;
  paired?: boolean;
}) {
  const [state, setState] = useState<State>(initial),
    [tab, setTab] = useState<Tab>("journal"),
    [day, setDay] = useState(dateKey()),
    [filter, setFilter] = useState("all"),
    [query, setQuery] = useState("");
  const [searchScope, setSearchScope] = useState("all"),
    [matchLimit, setMatchLimit] = useState(50),
    [archiveBusy, setArchiveBusy] = useState(false);
  const [loading, setLoading] = useState(true),
    [loadError, setLoadError] = useState(""),
    [toast, setToast] = useState(""),
    [draft, setDraft] = useState<JournalInput | null>(null),
    [showAdd, setShowAdd] = useState(false),
    [install, setInstall] = useState(false);
  const phone = usePhoneLayout();
  const [addRoutine, setAddRoutine] = useState(false);
  const [overview, setOverview] = useState(false);
  function goTo(tab: Tab, add = false) {
    setAddRoutine(add);
    setTab(tab);
    setShowAdd(false);
    window.scrollTo(0, 0);
  }
  const [section, setSection] = useState<Section>("Overview");
  function explore(value: Section) {
    setSection(value);
    setTab("insights");
    window.scrollTo(0, 0);
  }
  async function saveStrategy(value: Strategy) {
    try {
      const result = await api<{ preferences: Preferences }>("/api/preferences", {
        method: "PATCH",
        body: JSON.stringify(value),
      });
      setState((s) => ({ ...s, preferences: result.preferences }));
      notify("Saved to your journal");
    } catch (e) {
      notify((e as Error).message);
      throw e;
    }
  }
  const pref = state.preferences;
  const today = dateKey();
  const aiReady = state.connections?.liveAI === "configured";
  const codexReview = state.connections?.photoReviewProvider === "codex_cli";
  const dailyReport = state.connections?.dailyReportScheduled;
  function openConnectedDay(value: string) {
    if (tab !== "journal") setOverview(false);
    setDay(value);
    setQuery("");
    setFilter("all");
    setTab("journal");
    window.scrollTo(0, 0);
  }
  const notify = (s: string) => {
    setToast(s);
  };
  // A dashboard date can precede either the paginated entries or the latest Throne sync window.
  const oldestPageEntry = state.entries[(state.archiveOffset ?? state.entries.length) - 1]?.occurredAt;
  const needsWeek =
    (state.entriesLimited && oldestPageEntry && shiftDay(day, -6) <= dateKey(oldestPageEntry)) ||
    day <= shiftDay(today, -90);
  useEffect(() => {
    if (loading || tab !== "journal" || !needsWeek || day < "2020-01-07") return;
    const controller = new AbortController();
    api<{ entries: JournalEntry[]; throneSessions: ThroneObservation[] }>(
      `/api/journal/archive?weekEnding=${day}`,
      { signal: controller.signal },
    )
      .then((week) => {
        if (controller.signal.aborted) return;
        setState((s) => ({
          ...s,
          entries: [...new Map([...s.entries, ...week.entries].map((e) => [e.id, e])).values()],
          throneSessions: [
            ...new Map(
              [...(s.throneSessions ?? []), ...week.throneSessions].map((e) => [e.id, e]),
            ).values(),
          ],
        }));
      })
      .catch(() => {
        if (!controller.signal.aborted) notify("Couldn’t load older entries. Refresh to retry.");
      });
    return () => controller.abort();
  }, [day, tab, needsWeek, loading]);
  async function refresh() {
    setLoading(true);
    try {
      const d = await api<State>("/api/journal");
      setState(d);
      setLoadError("");
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    refresh();
    if (!paired && "serviceWorker" in navigator)
      navigator.serviceWorker.register(digestPath("/sw.js")).catch(() => {});
  }, []);
  useEffect(() => {
    if (!paired) return;
    const resume = () => {
      if (document.visibilityState !== "visible" || document.querySelector('[role="dialog"]')) return;
      if (tab === "journal" || tab === "routine") void refresh();
    };
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [paired, tab]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), phone ? 2800 : 6000);
    return () => clearTimeout(timer);
  }, [toast, phone]);
  function open(kind: Kind, cannabis = false) {
    setShowAdd(false);
    const details: JournalInput["details"] = { analysisStatus: "not_analyzed" };
    if (kind === "meal")
      Object.assign(details, {
        mealType: "meal",
        enzymeCount: pref.mealEnzymes,
        enzymeConfirmed: false,
        fodzyme: null,
        lactaid: null,
      });
    if (kind === "stool")
      Object.assign(details, {
        bristol: null,
        stoolColor: null,
        blood: "uncertain",
        oiliness: "uncertain",
        floating: "uncertain",
        urgency: null,
        straining: null,
        pain: null,
        wiping: null,
      });
    if (kind === "symptom") Object.assign(details, { symptoms: [] });
    if (kind === "medication")
      Object.assign(details, {
        change: "taken",
        medication: "",
        dose: "",
        doseRecord: blankDose(),
        ...(cannabis ? { substanceCategory: "cannabis", medication: "Cannabis" } : {}),
      });
    setDraft({
      id: newId(),
      kind,
      title: kind === "meal" ? "Meal" : cannabis ? "Cannabis" : kindInfo[kind].label,
      occurredAt: new Date().toISOString(),
      photoId: null,
      notes: "",
      details,
      conversation: [],
    });
  }
  const entriesByDay = useMemo(() => {
    const grouped = new Map<string, JournalEntry[]>();
    for (const entry of [...state.entries].sort(compareEntriesNewestFirst)) {
      const key = dateKey(entry.occurredAt);
      const list = grouped.get(key);
      if (list) list.push(entry);
      else grouped.set(key, [entry]);
    }
    return grouped;
  }, [state.entries]);
  const daily = entriesByDay.get(day) || [];
  const throneStools = (state.throneSessions ?? []).filter((session) => session.hasStool);
  const dailyBreaths = useMemo(() => breathTests(state.measurements, day), [state.measurements, day]);
  const dailyThroneStools = throneStools.filter((session) => dateKey(session.completedAt) === day);
  const linkedStoolNotes = new Set(throneStools.flatMap((session) => session.linkedEntryIds));
  const latestThroneDay = throneStools[0] ? dateKey(throneStools[0].completedAt) : null;
  const searching = !!query.trim(),
    allDates = searching && searchScope === "all";
  const visible = useMemo(
    () =>
      (allDates ? [...state.entries].sort(compareEntriesNewestFirst) : daily).filter(
        (e) =>
          (filter === "all" ||
            e.kind === filter ||
            (filter === "cannabis" && e.details.substanceCategory === "cannabis")) &&
          (!query.trim() ||
            `${e.title} ${e.notes} ${JSON.stringify(e.details)}`
              .toLowerCase()
              .includes(query.trim().toLowerCase())),
      ),
    [allDates, state.entries, daily, filter, query],
  );
  useEffect(() => setMatchLimit(50), [query, searchScope, filter, day]);
  async function loadArchive() {
    setArchiveBusy(true);
    try {
      const result = await api<{ entries: JournalEntry[]; hasMore: boolean; nextOffset: number | null }>(
        `/api/journal/archive?offset=${state.archiveOffset ?? 500}`,
      );
      setState((s) => ({
        ...s,
        entries: [...new Map([...s.entries, ...result.entries].map((e) => [e.id, e])).values()],
        entriesLimited: result.hasMore,
        archiveOffset: result.nextOffset,
      }));
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setArchiveBusy(false);
    }
  }
  const recentMeals = useMemo(
    () => state.entries.filter((e) => e.kind === "meal").sort(compareEntriesNewestFirst),
    [state.entries],
  );
  const meals = daily.filter((e) => e.kind === "meal"),
    stools = daily.filter((e) => e.kind === "stool"),
    symptoms = daily.filter((e) => e.kind === "symptom");
  const enzymes = meals.reduce(
    (n, e) => n + (e.details.enzymeConfirmed ? e.details.enzymeCount || 0 : 0),
    0,
  );
  const week = Array.from({ length: 7 }, (_, i) => shiftDay(today, i - 6));
  const loggedDays = week.filter((d) => entriesByDay.has(d)).length;
  const latestMetric = (source: string) =>
    state.measurements
      .filter((m) => source === "all" || m.source === source)
      .sort((a, b) => b.importedAt.localeCompare(a.importedAt))[0];
  async function savePrefs(p: Preferences) {
    try {
      const result = await api<{ preferences: Preferences }>("/api/preferences", {
        method: "PUT",
        body: JSON.stringify(p),
      });
      setState((s) => ({ ...s, preferences: result.preferences }));
      notify("Preferences saved");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function saveSubstance(item: Omit<Substance, "createdAt" | "updatedAt">) {
    await api("/api/substances", { method: "POST", body: JSON.stringify(item) });
    await refresh();
    notify("Routine item saved; no dose was logged.");
  }
  function logSubstance(item: Substance) {
    setDraft({
      id: newId(),
      kind: "medication",
      title: item.name,
      occurredAt: new Date().toISOString(),
      photoId: null,
      notes: "",
      conversation: [],
      details: {
        analysisStatus: "not_analyzed",
        substanceId: item.id,
        substanceCategory: item.category,
        medication: item.name,
        doseRecord: item.dosePreset ? JSON.parse(JSON.stringify(item.dosePreset)) : blankDose(),
        nutrientProfile: item.nutrientProfile
          ? JSON.parse(JSON.stringify(item.nutrientProfile))
          : undefined,
        dose: "",
        route: item.route,
        formulation: item.formulation,
        change: "taken",
      },
    });
  }
  async function copySync() {
    const text =
      "Use my Digest connection to read my journal for the last 30 days. Retrieve actual WHOOP measurements through Totem and available Apple Health/Renpho measurements through Health. Include Apple Health daily time_in_daylight (min), environmental_audio_exposure (dBA), resting_heart_rate (count/min), step_count (count), and apple_exercise_time (min) if available. Use deduplicated Apple daily summaries. For WHOOP include sleep_start (epoch_ms) and sleep_asleep (ms) at the wake timestamp, resting_heart_rate (bpm), hrv (ms), strain (score), and workout_minutes (min) per journal date using complete workout history with overlapping intervals counted once. Never substitute strain for workout time or infer zero from an unavailable day. Import dated measurements with stable source IDs into Digest, then compare saved meal components, ingredient evidence, estimated quantities, macro ranges, intake confirmation, symptoms, and supplements. Treat possible ingredients as uncertain exposures and consider multiple lag windows rather than only the last meal. Save a report with observation counts, missing-data limits, sources, and candidate patterns. Do not invent readings or recommend medication doses. Verify the saved report by reading it back.";
    try {
      await navigator.clipboard.writeText(text);
      notify("Request copied. Paste it into ChatGPT with Digest connected.");
    } catch {
      notify("Ask ChatGPT: Sync Totem and Health into my Digest journal and save a report.");
    }
  }
  useEffect(() => {
    if (loading || loadError) return;
    function shortcut() {
      const action = location.hash.slice(1);
      if (!["meal", "stool", "symptom", "routine"].includes(action)) return;
      history.replaceState(null, "", location.pathname + location.search);
      if (document.querySelector('[role="dialog"]')) {
        notify("Finish your open entry first.");
        return;
      }
      if (action === "routine") goTo("routine");
      else open(action as Kind);
    }
    shortcut();
    window.addEventListener("hashchange", shortcut);
    return () => window.removeEventListener("hashchange", shortcut);
  }, [loading, loadError, draft, pref]);
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <div className="workspace-label">YOUR DAILY PICTURE</div>
        <nav>
          {nav.map((n) => (
            <button
              key={n.id}
              aria-current={tab === n.id ? "page" : undefined}
              className={tab === n.id ? "nav-item active" : "nav-item"}
              onClick={() => {
                setTab(n.id);
                if (n.id === "insights") window.scrollTo(0, 0);
              }}
            >
              <n.icon size={19} />
              <span>{n.label}</span>
              {n.id === "journal" && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="side-bottom">
          <div className="side-note">
            <span className="mini-leaf">
              <Leaf size={18} />
            </span>
            <h3>
              Small notes.
              <br />A clearer picture.
            </h3>
            <p>Every entry helps you understand what works for you.</p>
          </div>
          <div className="private-label">
            <ShieldCheck size={15} /> Sign-in required
          </div>
          <button className="profile" onClick={() => setTab("settings")}>
            <span className="avatar">{pref.name.slice(0, 1) || <Leaf size={15} />}</span>
            <span>
              <strong>{pref.name ? pref.name + "’s journal" : "Your journal"}</strong>
              <small>Personal workspace</small>
            </span>
            <MoreHorizontal size={17} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          {phone && <Brand />}
          <div className="breadcrumb">
            My wellbeing <span>/</span> <strong>{nav.find((n) => n.id === tab)?.label}</strong>
          </div>
          <div className="top-actions">
            <span className="private-pill">
              <ShieldCheck size={13} /> Private journal
            </span>
            <button className="icon-btn refresh" aria-label="Refresh journal" onClick={refresh}>
              {loading ? <Loader2 size={18} className="spin" /> : <RefreshCw size={17} />}
            </button>
            <div className="add-wrap">
              <button className="btn primary top-log" onClick={() => setShowAdd(!showAdd)}>
                <Plus size={17} /> Log entry
              </button>
              {showAdd && (
                <>
                  <button
                    className="menu-dismiss"
                    aria-label="Close entry menu"
                    onClick={() => setShowAdd(false)}
                  />
                  <div className="add-menu">
                    {Object.entries(kindInfo).map(([k, v]) => (
                      <button key={k} onClick={() => open(k as Kind)}>
                        <v.icon size={18} />
                        {v.label}
                      </button>
                    ))}
                    <button onClick={() => open("medication", true)}>
                      <Pill size={18} />
                      Cannabis
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
        <main className="content">
          {loadError && (
            <div className="error-banner" role="alert">
              <span>{loadError}</span>
              <button onClick={refresh}>Retry</button>
            </div>
          )}
          {tab === "journal" && (
            <>
              {phone ? (
                <PhoneJournal
                  day={day}
                  today={today}
                  week={day < week[0] ? Array.from({ length: 7 }, (_, i) => shiftDay(day, i - 6)) : week}
                  entries={entriesByDay}
                  select={openConnectedDay}
                  items={state.substances}
                  log={logSubstance}
                  routine={() => goTo("routine", state.substances.length === 0)}
                  open={open}
                  details={overview}
                  showDetails={setOverview}
                />
              ) : (
                <>
                  <section className="page-heading journal-heading">
                    <div>
                      <Label>YOUR FOOD & GUT JOURNAL</Label>
                      <h1>
                        {day === today ? (pref.name ? `Today, ${pref.name}.` : "Today.") : "Your journal."}
                      </h1>
                      <p>Meals, how you feel, and the details that matter.</p>
                    </div>
                    <div className="journal-date-tools">
                      <label className="date-picker">
                        <Clock size={16} />
                        <input
                          aria-label="Journal date"
                          type="date"
                          max={today}
                          value={day}
                          onChange={(e) => {
                            if (e.target.value) {
                              setDay(e.target.value);
                              setQuery("");
                            }
                          }}
                        />
                      </label>
                      {day !== today && (
                        <button
                          className="btn secondary"
                          onClick={() => {
                            setDay(today);
                            setQuery("");
                          }}
                        >
                          Today
                        </button>
                      )}
                    </div>
                  </section>
                  {!loading && !loadError && !state.entries.length && (
                    <Welcome
                      zone={pref.timezone}
                      settings={() => setTab("settings")}
                      connect={() => setTab("connections")}
                    />
                  )}
                  <div className="quick-grid">
                    {(
                      [
                        {
                          kind: "meal",
                          title: "Meal or snack",
                          sub: "Photo + supplements",
                          color: "peach",
                          icon: Utensils,
                        },
                        {
                          kind: "stool",
                          title: "Bowel movement",
                          sub: "Photo + a quick check",
                          color: "sage",
                          icon: Droplets,
                        },
                        {
                          kind: "symptom",
                          title: "How you’re feeling",
                          sub: "Notice a symptom",
                          color: "lavender",
                          icon: Activity,
                        },
                        {
                          kind: "medication",
                          title: "Dose or change",
                          sub: "Peptides, doses & changes",
                          color: "sand",
                          icon: Pill,
                        },
                        {
                          kind: "medication",
                          title: "Cannabis",
                          sub: "Amount, route, THC & CBD",
                          color: "sage",
                          icon: Pill,
                        },
                      ] as const
                    ).map((q) => (
                      <button
                        className="quick-card"
                        key={q.title}
                        onClick={() => open(q.kind, q.title === "Cannabis")}
                      >
                        <span className={`icon-tile ${q.color}`}>
                          <q.icon size={21} strokeWidth={1.7} />
                        </span>
                        <span>
                          <strong>{q.title}</strong>
                          <small>{q.sub}</small>
                        </span>
                        <Plus size={17} className="quick-plus" />
                      </button>
                    ))}
                  </div>
                </>
              )}
              {(!phone || overview) && (
                <>
                  <NutritionShortcuts
                    entries={daily}
                    day={day}
                    strategy={pref.strategy ?? emptyStrategy}
                    go={explore}
                  />
                  <DailyNutritionView
                    entries={state.entries}
                    day={day}
                    strategy={pref.strategy}
                    entriesLimited={state.entriesLimited}
                    onExplore={() => explore("Overview")}
                  />
                  <Environment key={day} day={day} />
                  {state.outdoor && <OutdoorAllergens day={day} status={state.outdoor} />}
                  <SleepAir day={day} />
                  {state.lingo && (
                    <GlucoseDayChart day={day} entries={daily} metrics={state.measurements} />
                  )}
                </>
              )}
              {(!phone || !overview) && (
                <div className="journal-grid">
                  <section className="card timeline-card">
                    <div className="section-head">
                      <div className="heading-with-dot">
                        <span className="tiny-dot" />
                        <h2>{allDates ? "Search results" : "Your timeline"}</h2>
                      </div>
                      <div className="day-control">
                        <button
                          aria-label="Previous day"
                          onClick={() => {
                            setDay(shiftDay(day, -1));
                            setQuery("");
                          }}
                        >
                          <ChevronLeft size={17} />
                        </button>
                        <span>{day === today ? "Today" : shortDate(day)}</span>
                        <button
                          aria-label="Next day"
                          disabled={day >= today}
                          onClick={() => {
                            setDay(shiftDay(day, 1));
                            setQuery("");
                          }}
                        >
                          <ChevronRight size={17} />
                        </button>
                      </div>
                    </div>
                    <div className="filter-row">
                      <div className="filter-scroll">
                        {[
                          { id: "all", label: "All entries" },
                          { id: "meal", label: "Meals" },
                          { id: "stool", label: "Bowel movements" },
                          { id: "symptom", label: "Symptoms" },
                          { id: "medication", label: "Meds & more" },
                          { id: "cannabis", label: "Cannabis" },
                        ].map((f) => (
                          <button
                            key={f.id}
                            onClick={() => setFilter(f.id)}
                            aria-pressed={filter === f.id}
                            className={filter === f.id ? "filter active" : "filter"}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <label className="search-field journal-search">
                        <Search size={17} />
                        <input
                          aria-label="Search journal"
                          placeholder="Search meals, symptoms, notes…"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                        {query && (
                          <button aria-label="Clear search" onClick={() => setQuery("")}>
                            <X size={16} />
                          </button>
                        )}
                      </label>
                      {searching && (
                        <label className="search-scope">
                          Search in
                          <select
                            aria-label="Search date range"
                            value={searchScope}
                            onChange={(e) => setSearchScope(e.target.value)}
                          >
                            <option value="all">All loaded dates</option>
                            <option value="day">Selected day</option>
                          </select>
                        </label>
                      )}
                    </div>
                    {!searching && filter === "all" && <FoodMarbleDay tests={dailyBreaths} />}
                    {!searching && (filter === "all" || filter === "stool") && latestThroneDay && (
                      <ThroneDay
                        sessions={dailyThroneStools}
                        latestDayLabel={shortDate(latestThroneDay)}
                        onLatest={() => setDay(latestThroneDay)}
                      />
                    )}
                    {loading && state.entries.length === 0 ? (
                      <div className="empty">
                        <Loader2 className="spin" size={25} />
                        <p>Opening your journal…</p>
                      </div>
                    ) : visible.length ? (
                      <div className="timeline">
                        {searching && (
                          <p className="search-summary" role="status">
                            {visible.length} {visible.length === 1 ? "match" : "matches"}
                            {allDates ? " across loaded dates" : " on this day"}
                            {state.entriesLimited && allDates
                              ? " · load older entries to search further"
                              : ""}
                          </p>
                        )}
                        {visible.slice(0, matchLimit).map((e) => (
                          <EntryCard
                            key={e.id}
                            entry={e}
                            showDate={allDates}
                            hidden={pref.hideStoolPhotos}
                            onEdit={() => setDraft(e)}
                          />
                        ))}
                        {visible.length > matchLimit && (
                          <button
                            className="btn secondary more-results"
                            onClick={() => setMatchLimit((n) => n + 50)}
                          >
                            Show more matches ({visible.length - matchLimit})
                          </button>
                        )}
                      </div>
                    ) : !searching &&
                      ((filter === "all" && dailyBreaths.length) ||
                        ((filter === "all" || filter === "stool") && dailyThroneStools.length)) ? null : (
                      <div className="empty">
                        <div className="empty-art">
                          <span />
                          <Utensils size={27} strokeWidth={1.4} />
                          <span />
                        </div>
                        <h3>
                          {query || filter !== "all" ? "No matching entries" : "A fresh page for your day"}
                        </h3>
                        <p>
                          {query || filter !== "all"
                            ? "Try another filter, date, or search."
                            : "Start with a meal, a moment, or how you feel.\nYour daily picture will come together here."}
                        </p>
                        <button className="text-btn" onClick={() => open("meal")}>
                          Add your first entry <ArrowRight size={16} />
                        </button>
                      </div>
                    )}
                    {state.entriesLimited && (
                      <div className="archive-loader">
                        <p>
                          Older entries are available. Load them to include earlier dates in search and
                          totals.
                        </p>
                        <button className="btn secondary" disabled={archiveBusy} onClick={loadArchive}>
                          {archiveBusy ? (
                            <Loader2 size={15} className="spin" />
                          ) : (
                            <ArrowDownToLine size={15} />
                          )}{" "}
                          {archiveBusy ? "Loading…" : "Load older entries"}
                        </button>
                      </div>
                    )}
                    <div className="timeline-footer">
                      <ShieldCheck size={14} />
                      <span>Your observations stay yours. You can edit any entry.</span>
                    </div>
                  </section>
                  <aside className="right-stack">
                    <section className="card snapshot">
                      <div className="section-head">
                        <h2>{day === today ? "The day so far" : shortDate(day)}</h2>
                        <span className="muted-dot" />
                      </div>
                      <div className="stat-grid">
                        <div>
                          <span className="stat-icon peach">
                            <Utensils size={15} />
                          </span>
                          <strong>{meals.length}</strong>
                          <small>Meals & snacks</small>
                        </div>
                        <div>
                          <span className="stat-icon sage">
                            <Droplets size={15} />
                          </span>
                          <strong>
                            {dailyThroneStools.length +
                              stools.filter((entry) => !linkedStoolNotes.has(entry.id)).length}
                          </strong>
                          <small>Bowel movements</small>
                        </div>
                        <div>
                          <span className="stat-icon sand">
                            <Pill size={15} />
                          </span>
                          <strong>{enzymes}</strong>
                          <small>Confirmed capsules</small>
                        </div>
                        <div>
                          <span className="stat-icon lavender">
                            <Activity size={15} />
                          </span>
                          <strong>{symptoms.length}</strong>
                          <small>Symptom entries</small>
                        </div>
                      </div>
                    </section>
                    <section className="card consistency">
                      <div className="section-head">
                        <h2>Showing up for yourself</h2>
                        <Leaf size={17} />
                      </div>
                      <p>
                        <strong>{loggedDays} of 7</strong> days with a little check-in.
                      </p>
                      <div className="week-row">
                        {week.map((d) => (
                          <button
                            key={d}
                            onClick={() => {
                              setDay(d);
                              setQuery("");
                            }}
                            aria-label={`View ${d}`}
                            className={`${entriesByDay.has(d) ? "has-entry" : ""} ${d === day ? "selected" : ""}`}
                          >
                            <small>
                              {new Date(d + "T12:00:00Z").toLocaleDateString("en-US", {
                                weekday: "narrow",
                                timeZone: "UTC",
                              })}
                            </small>
                            <span>{entriesByDay.has(d) ? <Check size={15} /> : Number(d.slice(-2))}</span>
                          </button>
                        ))}
                      </div>
                    </section>
                    <JournalFollowups entries={state.entries} onOpen={setDraft} />
                  </aside>
                </div>
              )}
              <div className="setup-strip">
                <span className="icon-tile small lavender">
                  <Sparkles size={17} />
                </span>
                <span>
                  <strong>
                    {aiReady ? "Live photo review is configured" : "Live photo review is awaiting AI setup"}
                  </strong>
                  <small>
                    {aiReady
                      ? "Add meal and label photos to estimate ingredients, portions, and macros. Your corrections stay with the entry."
                      : "You can log and edit entries now. No automatic classifications are being made yet."}
                  </small>
                </span>
                <button className="text-btn" onClick={() => setTab("connections")}>
                  View setup <ArrowRight size={15} />
                </button>
              </div>
            </>
          )}
          {tab === "insights" && (
            <>
              <NutritionDashboard
                initialEnd={day}
                refresh={state.entries}
                openDay={openConnectedDay}
                section={section}
                go={explore}
                strategy={pref.strategy ?? emptyStrategy}
                save={saveStrategy}
              />
              {section === "Overview" && (
                <>
                  <SleepAir openDay={openConnectedDay} />
                  <ConnectedTrends
                    metrics={state.measurements}
                    latest={state.lingo ?? null}
                    openDay={openConnectedDay}
                    connect={() => {
                      setTab("connections");
                      window.scrollTo(0, 0);
                    }}
                  />
                  <JournalTrends
                    entries={state.entries}
                    throneSessions={state.throneSessions}
                    entriesLimited={state.entriesLimited}
                    onSelectDay={(d) => {
                      setDay(d);
                      setQuery("");
                      setTab("journal");
                    }}
                  />
                  <div className="insight-stats">
                    <MiniStat label="Journal entries" value={state.entries.length} />
                    <MiniStat
                      label="Connected measurements"
                      value={state.measurementCount ?? state.measurements.length}
                    />
                    <MiniStat label="Saved reports" value={state.reports.length} />
                  </div>
                  <div className="journal-grid">
                    <div className="reports-stack">
                      {state.reports.length ? (
                        state.reports.map((r) => (
                          <section className="card report-card" key={r.id}>
                            <Label>
                              {shortDate(r.startDate)} — {shortDate(r.endDate)}
                            </Label>
                            <h2>{r.title}</h2>
                            <p className="report-summary">{r.summary}</p>
                            {r.observations.length > 0 && (
                              <ul>
                                {r.observations.map((o, i) => (
                                  <li key={i}>{o}</li>
                                ))}
                              </ul>
                            )}
                            <div className="report-sources">
                              Sources: {r.sources.join(" · ")}
                              <br />
                              Saved {shortDate(r.createdAt)}
                            </div>
                          </section>
                        ))
                      ) : (
                        <section className="card empty insights-empty">
                          <div className="icon-tile lavender">
                            <Sparkles size={24} />
                          </div>
                          <h2>A clearer picture starts with a few notes.</h2>
                          <p>
                            When ChatGPT has reviewed your journal and connected data, your reports will
                            appear here. There are no inferred findings yet.
                          </p>
                          <button className="btn primary" onClick={copySync}>
                            Copy request for ChatGPT <ArrowRight size={16} />
                          </button>
                        </section>
                      )}
                      <Measurements refresh={state.measurements} />
                      <ThroneInsights sessions={state.throneSessions ?? []} entries={state.entries} />
                    </div>
                    <aside className="right-stack">
                      <section className="card prose-card">
                        <Label>WHAT WE’RE EXPLORING</Label>
                        <h3>
                          Less guessing.
                          <br />
                          More understanding.
                        </h3>
                        <div className="focus-item">
                          <Utensils size={18} />
                          <span>
                            Foods and combinations
                            <br />
                            <small>What repeatedly works for you?</small>
                          </span>
                        </div>
                        <div className="focus-item">
                          <Pill size={18} />
                          <span>
                            Enzymes and supplements
                            <br />
                            <small>Recorded amounts and symptoms</small>
                          </span>
                        </div>
                        <div className="focus-item">
                          <Heart size={18} />
                          <span>
                            Sleep and recovery
                            <br />
                            <small>How routines line up over time</small>
                          </span>
                        </div>
                      </section>
                      <div className="quiet-info">
                        <ShieldCheck size={18} />
                        <p>
                          Reports should show uncertainty and missing data. Associations are clues to
                          explore, not diagnoses or dosing advice.
                        </p>
                      </div>
                    </aside>
                  </div>
                </>
              )}
            </>
          )}
          {tab === "connections" && (
            <>
              <PageHeading
                eyebrow="CONNECTIONS"
                title="Connections"
                description="Check syncs, reconnect devices, and manage imports."
              />
              <PairedPhones />
              <ConnectionSetup enabled={state.connections?.enabled ?? []} />
              <div className="connections-grid">
                <Connection
                  icon={Cloud}
                  color="sage"
                  title="Indoor air"
                  badge="Optional"
                  description="Govee and Levoit sensor readings"
                  detail="Choose a device above or import a JSON batch locally."
                />
                <LingoImport latest={state.lingo ?? null} refresh={refresh} openDay={openConnectedDay} />
                <ThroneConnection status={state.throneSync} />
                <Connection
                  icon={Cloud}
                  color="sage"
                  title="Weather &amp; air quality"
                  badge={
                    state.environment?.weather &&
                    state.environment.pollution &&
                    Math.min(
                      Date.parse(state.environment.weather),
                      Date.parse(state.environment.pollution),
                    ) >
                      Date.now() - 7200000
                      ? "Current"
                      : "No recent data"
                  }
                  description="Hourly Open-Meteo weather and CAMS air pollution estimates. See the Journal for matched indoor readings."
                  detail={
                    state.environment?.first
                      ? `From ${state.environment.first} · Weather ${state.environment.weather?.slice(0, 16).replace("T", " ") ?? "—"} · Air ${state.environment.pollution?.slice(0, 16).replace("T", " ") ?? "—"}`
                      : "No hourly estimates saved yet."
                  }
                />
                {state.outdoor && (
                  <Connection
                    icon={Cloud}
                    color="sage"
                    title="Outdoor allergens"
                    badge={
                      state.outdoor.latestDay === today
                        ? "Synced"
                        : state.outdoor.latestDay
                          ? "Awaiting today"
                          : "Optional setup"
                    }
                    description={`Airmine pollen and mold forecast for ${state.outdoor.location}.`}
                    detail={
                      state.outdoor.latestDay && state.outdoor.importedAt
                        ? `Latest forecast for ${shortDate(state.outdoor.latestDay)}. Saved at ${time(state.outdoor.importedAt)}. See daily scores in Journal and trends in Insights.`
                        : "No outdoor forecast saved yet."
                    }
                  />
                )}
                <Connection
                  icon={Leaf}
                  color="sage"
                  title="City pollen history"
                  badge={
                    state.cityPollen?.last === shiftDay(today, -1)
                      ? "Synced"
                      : state.cityPollen
                        ? "No recent data"
                        : "Optional setup"
                  }
                  description="Pollen Monitor’s citywide estimates for completed days."
                  detail={
                    state.cityPollen
                      ? `${state.cityPollen.days} days from ${state.cityPollen.first} through ${state.cityPollen.last}. Tree, grass and weed pollen in grains/m³.`
                      : "No citywide history saved yet."
                  }
                />
                <Connection
                  icon={Link2}
                  color="sage"
                  title="ChatGPT logging"
                  badge="On request"
                  description="Save entries to this journal from ChatGPT."
                  detail="Connect a compatible client to the MCP endpoint to begin."
                />
                <Connection
                  icon={Activity}
                  color="sage"
                  title="WHOOP via Totem"
                  badge={
                    state.connections?.enabled?.includes("totem")
                      ? "Automatic"
                      : dailyReport
                        ? "Daily task"
                        : "Manual import"
                  }
                  description="Recovery, sleep, HRV, resting heart rate, and strain."
                  detail={
                    latestMetric("totem_whoop")
                      ? `Last import: ${shortDate(latestMetric("totem_whoop")!.importedAt)} ${time(latestMetric("totem_whoop")!.importedAt)}.`
                      : dailyReport
                        ? "The daily task checks your connected Totem account."
                        : "Use your Totem connection or import a WHOOP ZIP for historical charts."
                  }
                />
                <Connection
                  icon={Heart}
                  color="peach"
                  title="Apple Health & Renpho"
                  badge={dailyReport ? "Daily task" : "Manual import"}
                  description="Weight and other measurements available in connected Health."
                  detail={
                    state.measurements.some((m) => m.source === "apple_health" || m.source === "renpho")
                      ? "Imported readings are saved with their source."
                      : "No Apple Health or Renpho readings have been imported yet."
                  }
                />
                <Connection
                  icon={Sparkles}
                  color="lavender"
                  title="In-app AI photo review"
                  badge={aiReady ? "Configured" : "Optional setup"}
                  description="Request photo analysis from the journal."
                  detail={
                    codexReview
                      ? "Uses the signed-in Codex CLI on the host computer on request."
                      : aiReady
                        ? `Live analysis is enabled. App allowance reserved this month: $${((state.aiAllowance?.reservedCents || 0) / 100).toFixed(2)} of $20.00.`
                        : "Choose an API key or Codex CLI above. You can still log entries and photos through ChatGPT."
                  }
                />
                <Connection
                  icon={Database}
                  color="sand"
                  title="Your journal"
                  badge={loadError ? "Unavailable" : loading ? "Checking" : "Connected"}
                  description="Private storage for records, photos, and reports."
                  detail="Sign in to view your entries, access original photos, or export records."
                />
              </div>
              <section className="card sync-card">
                <div>
                  <span className="icon-tile sage">
                    <RefreshCw size={20} />
                  </span>
                  <h2>
                    {dailyReport ? "Daily imports and report" : "Import measurements and request a report"}
                  </h2>
                  <p>
                    {dailyReport
                      ? "To request an extra report, paste this request into ChatGPT."
                      : "Paste the request into ChatGPT with Digest and your data sources connected."}
                  </p>
                </div>
                <button className="btn primary" onClick={copySync}>
                  Copy sync request <ArrowRight size={16} />
                </button>
              </section>
            </>
          )}
          {tab === "foods" && <FoodsLibrary />}
          {tab === "routine" && (
            <Routine
              startNew={addRoutine}
              events={entriesByDay.get(today) ?? []}
              items={state.substances || []}
              onSave={saveSubstance}
              onLog={logSubstance}
            />
          )}
          {tab === "settings" && (
            <>
              <PageHeading
                eyebrow="MAKE IT YOURS"
                title="A rhythm that fits you."
                description="Your usual amounts, reminders, and privacy preferences."
              />
              {passkeysEnabled && (
                <a className="btn secondary" href={digestPath("/sign-in")}>
                  Manage passkeys and sign out
                </a>
              )}
              <Settings
                preferences={pref}
                aiReady={aiReady}
                codexReview={codexReview}
                allowance={state.aiAllowance?.reservedCents || 0}
                onSave={savePrefs}
                onInstall={paired ? undefined : () => setInstall(true)}
              />
            </>
          )}
          <footer className="app-footer">
            <span>
              <Leaf size={13} /> A little attention goes a long way.
            </span>
            <span>
              Private by design <span className="footer-dot">·</span> {pref.timezone}
            </span>
          </footer>
        </main>
      </div>
      {phone && (
        <PhoneNavigation
          tab={tab}
          go={goTo}
          open={open}
          meals={recentMeals}
          repeat={(meal) => {
            open("meal");
            setDraft((current) => (current ? copyMeal(current, meal) : null));
          }}
        />
      )}
      {toast && !draft && (
        <div className="toast" role="status">
          <Check size={17} />
          {toast}
          <button aria-label="Dismiss notification" onClick={() => setToast("")}>
            <X size={15} />
          </button>
        </div>
      )}
      {draft && (
        <LogModal
          linkedDoses={state.entries.filter(
            (e) => e.kind === "medication" && e.details.linkedMealId === draft.id,
          )}
          initial={draft}
          substances={state.substances || []}
          recentMeals={recentMeals}
          preferences={pref}
          aiReady={aiReady}
          existing={state.entries.find((e) => e.id === draft.id)}
          onClose={() => setDraft(null)}
          onSaved={async (saved) => {
            const isNew = !state.entries.some((e) => e.id === saved.id);
            setDraft(null);
            setOverview(false);
            setDay(dateKey(saved.occurredAt));
            setQuery("");
            setFilter("all");
            setState((s) => ({
              ...s,
              entries: [...s.entries.filter((e) => e.id !== saved.id), saved],
              archiveOffset: s.archiveOffset != null && isNew ? s.archiveOffset + 1 : s.archiveOffset,
            }));
            try {
              const fresh = await api<State>("/api/journal");
              setState((s) => ({
                ...s,
                substances: fresh.substances,
                throneSessions: fresh.throneSessions,
                throneSync: fresh.throneSync,
                connections: fresh.connections,
                aiAllowance: fresh.aiAllowance,
              }));
            } catch {}
            notify("Entry saved to your private journal");
          }}
          onDeleted={async () => {
            const id = draft.id;
            setDraft(null);
            setState((s) => ({
              ...s,
              entries: s.entries.filter((e) => e.id !== id),
              archiveOffset: s.archiveOffset != null ? Math.max(0, s.archiveOffset - 1) : null,
            }));
            notify("Entry and unused attached photo deleted");
          }}
        />
      )}
      {install && (
        <div className="modal-overlay">
          <section
            className="install-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Add Digest to your iPhone"
          >
            <button className="icon-btn modal-x" onClick={() => setInstall(false)} aria-label="Close">
              <X size={20} />
            </button>
            <Brand />
            <h2>A little home for your journal.</h2>
            <p>
              On your iPhone, open this site in Safari, tap <strong>Share</strong>, then{" "}
              <strong>Add to Home Screen</strong>. Enable “Open as Web App” if shown.
            </p>
            <p>
              Use your Digest username and password if prompted. Internet access is needed to save entries
              and review photos.
            </p>
            <button className="btn primary" onClick={() => setInstall(false)}>
              Got it <Check size={17} />
            </button>
          </section>
        </div>
      )}
    </div>
  );
}

function PageHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <section className="page-heading">
      <div>
        <Label>{eyebrow}</Label>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
    </section>
  );
}
function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="card mini-stat">
      <Label>{label}</Label>
      <strong>{value}</strong>
    </div>
  );
}
function ThroneConnection({ status }: { status?: ThroneSyncStatus | null }) {
  const last = status?.lastSuccessAt;
  const scheduled = status?.intervalMinutes;
  const overdue = last && scheduled && Date.now() - Date.parse(last) > scheduled * 3 * 60_000;
  const badge =
    status?.result === "failed"
      ? "Retry pending"
      : overdue
        ? "Sync delayed"
        : last && scheduled
          ? "Automatic"
          : last
            ? "Synced"
            : "Optional setup";
  const lastLabel = last
    ? `Last successful sync: ${shortDate(last)} at ${time(last)}.`
    : "No successful sync yet.";
  return (
    <Connection
      icon={Droplets}
      color="sage"
      title="Throne"
      badge={badge}
      description={
        scheduled
          ? `Completed sessions sync every ${scheduled} minutes.`
          : "Completed sessions appear in your journal after import."
      }
      detail={`${lastLabel} Find bowel movements in Journal or Insights.`}
    />
  );
}
function Connection({
  icon: Icon,
  color,
  title,
  badge,
  description,
  detail,
}: {
  icon: typeof Activity;
  color: string;
  title: string;
  badge: string;
  description: string;
  detail: string;
}) {
  return (
    <section className="card connection">
      <div className="section-head">
        <span className={`icon-tile ${color}`}>
          <Icon size={23} />
        </span>
        <span
          className={`status-badge ${badge === "Connected" || badge === "Automatic" || badge === "Synced" ? "connected" : ""}`}
        >
          {badge}
        </span>
      </div>
      <h2>{title}</h2>
      <p>{description}</p>
      <div className="connection-detail">{detail}</div>
    </section>
  );
}
function EntryCard({
  entry: e,
  hidden,
  onEdit,
  showDate = false,
}: {
  entry: JournalEntry;
  hidden: boolean;
  onEdit: () => void;
  showDate?: boolean;
}) {
  const info = kindInfo[e.kind];
  return (
    <button className="entry-card" onClick={onEdit}>
      <div className="entry-time">
        {showDate && <span className="entry-date">{shortDate(e.occurredAt)}</span>}
        {time(e.occurredAt)}
      </div>
      <span className={`entry-node ${info.color}`}>
        <info.icon size={18} />
      </span>
      <div className="entry-main">
        <div className="entry-title">
          <strong>{e.title}</strong>
          <ChevronRight size={16} />
        </div>
        <small>
          {e.kind === "medication" ? e.details.substanceCategory || "medicine" : info.label}
          {e.details.source === "chatgpt"
            ? " · From ChatGPT"
            : e.details.source === "foodmarble"
              ? " · FoodMarble"
              : ""}
          {e.details.mealType === "snack" ? " · Snack" : ""}
        </small>
        <div className="entry-tags">
          {e.kind === "meal" && (
            <>
              <span>
                <Pill size={11} />
                {e.details.enzymeConfirmed ? `${e.details.enzymeCount} capsules` : "Enzymes not confirmed"}
              </span>
              {e.details.meal?.totals.calories && (
                <span>
                  ~{Math.round(e.details.meal.totals.calories.value)} kcal ·{" "}
                  {e.details.meal.components.length} parts
                </span>
              )}
              {e.details.fodzyme === true && <span>FODzyme</span>}
              {e.details.lactaid === true && <span>Lactaid</span>}
              {e.details.supplements?.map((s) => (
                <span key={s.id}>
                  {s.name} · {s.change}
                </span>
              ))}
            </>
          )}
          {e.kind === "stool" && (
            <>
              <span>{e.details.bristol ? `Bristol ${e.details.bristol}` : "Bristol not recorded"}</span>
              <span>
                {e.details.stoolColor ? stoolColorLabels[e.details.stoolColor] : "Color not recorded"}
              </span>
              {e.details.wiping && <span>Excessive wiping</span>}
              {e.details.blood === "possible" && <span className="blood-tag">Possible blood</span>}
            </>
          )}
          {e.kind === "symptom" &&
            e.details.foodMarbleRatings &&
            (e.details.foodMarbleRatings.some((r) => r.score > 0) ? (
              e.details.foodMarbleRatings
                .filter((r) => r.score > 0)
                .map((r) => (
                  <span key={r.created}>
                    {r.label} · {r.score}/10
                  </span>
                ))
            ) : (
              <span>All recorded ratings were 0/10</span>
            ))}
          {e.kind === "symptom" && !e.details.foodMarbleRatings && (
            <span>
              {e.details.symptoms?.join(", ") || "Symptom"}
              {e.details.severity != null ? ` · ${e.details.severity}/10` : " · Intensity not recorded"}
            </span>
          )}
          {e.kind === "medication" && (
            <>
              {e.details.substanceCategory === "cannabis" && (
                <>
                  <span>{e.details.cannabisAmount || "Amount not recorded"}</span>
                  {e.details.cannabisStrain && <span>{e.details.cannabisStrain}</span>}
                  {e.details.thcMg != null && <span>{e.details.thcMg} mg THC</span>}
                  {e.details.cbdMg != null && <span>{e.details.cbdMg} mg CBD</span>}
                </>
              )}
              <span>
                {e.details.change?.replaceAll("_", " ")}{" "}
                {e.details.doseRecord
                  ? doseSummary(e.details.doseRecord)
                  : e.details.dose ||
                    [e.details.doseAmount, e.details.doseUnit]
                      .filter((v) => v !== undefined && v !== null)
                      .join(" ")}{" "}
                {e.details.route && `· ${e.details.route}`}
              </span>
            </>
          )}
        </div>
        {e.notes && <p>{e.notes}</p>}
      </div>
      {e.photoId &&
        (e.kind === "stool" && hidden ? (
          <span className="hidden-photo">
            <EyeOff size={18} />
          </span>
        ) : (
          <img
            className="entry-thumb"
            alt={e.kind === "meal" ? "Meal photo" : "Journal photo"}
            src={digestPath(`/api/photos/${e.photoId}`)}
          />
        ))}
    </button>
  );
}

function Settings({
  preferences: p,
  aiReady,
  codexReview,
  allowance,
  onSave,
  onInstall,
}: {
  preferences: Preferences;
  aiReady: boolean;
  codexReview: boolean;
  allowance: number;
  onSave: (p: Preferences) => Promise<void>;
  onInstall?: () => void;
}) {
  const [v, setV] = useState(p),
    [busy, setBusy] = useState(false);
  useEffect(() => setV(p), [p]);
  async function save() {
    setBusy(true);
    await onSave(v);
    setBusy(false);
  }
  return (
    <div className="settings-grid">
      <div className="settings-stack">
        <section className="card setting-card">
          <div className="section-head">
            <h2>Your usual routine</h2>
            <Pill size={18} />
          </div>
          <p className="muted">
            These are logging shortcuts for what you take, not dosing recommendations.
          </p>
          <div className="form-grid">
            <label>
              Your name
              <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={60} />
            </label>
            <label>
              Enzyme brand
              <input value={v.enzymeBrand} onChange={(e) => setV({ ...v, enzymeBrand: e.target.value })} />
            </label>
            <label>
              Lipase units per capsule
              <input
                type="number"
                min="1"
                max="1000000"
                value={v.enzymeStrength ?? ""}
                placeholder="Optional"
                onChange={(e) =>
                  setV({ ...v, enzymeStrength: e.target.value ? Number(e.target.value) : null })
                }
              />
            </label>
            <div className="two-fields">
              <label>
                Meal capsules
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={v.mealEnzymes}
                  onChange={(e) => setV({ ...v, mealEnzymes: Number(e.target.value) })}
                />
              </label>
              <label>
                Snack capsules
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={v.snackEnzymes}
                  onChange={(e) => setV({ ...v, snackEnzymes: Number(e.target.value) })}
                />
              </label>
            </div>
          </div>
        </section>
        <section className="card setting-card">
          <div className="section-head">
            <h2>A gentle nudge</h2>
            <Bell size={18} />
          </div>
          <div className="settings-row">
            <div>
              <strong>Meal check-ins</strong>
              <small>Broad windows in journal time</small>
            </div>
            <Toggle
              label="Meal reminders preference"
              checked={v.mealReminders}
              onChange={(b) => setV({ ...v, mealReminders: b })}
            />
          </div>
          {v.windows.map((w, i) => (
            <div className="window-row" key={i}>
              <span>{w.label}</span>
              <input
                aria-label={`${w.label} starts`}
                type="time"
                value={w.start}
                onChange={(e) =>
                  setV({
                    ...v,
                    windows: v.windows.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)),
                  })
                }
              />
              <span>to</span>
              <input
                aria-label={`${w.label} ends`}
                type="time"
                value={w.end}
                onChange={(e) =>
                  setV({
                    ...v,
                    windows: v.windows.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)),
                  })
                }
              />
            </div>
          ))}
          <div className="settings-row">
            <div>
              <strong>Evening catch-up</strong>
              <small>A moment to fill in missing entries</small>
            </div>
            <Toggle
              label="Evening reminder preference"
              checked={v.eveningReminder}
              onChange={(b) => setV({ ...v, eveningReminder: b })}
            />
          </div>
          <label className="inline-field">
            Evening time
            <input
              type="time"
              value={v.eveningTime}
              onChange={(e) => setV({ ...v, eveningTime: e.target.value })}
            />
          </label>
          <div className="settings-row">
            <div>
              <strong>Occasional symptom follow-up</strong>
              <small>Preference saved for notification setup</small>
            </div>
            <Toggle
              label="Symptom follow-up preference"
              checked={v.symptomReminder}
              onChange={(b) => setV({ ...v, symptomReminder: b })}
            />
          </div>
          <div className="info-box">
            <Bell size={17} />
            <p>
              Background push notifications are not active yet. You can save your preferences and add
              meal/evening reminders to Calendar. Calendar reminders won’t skip meals already logged.
            </p>
          </div>
          <a
            className="btn secondary"
            href={digestPath("/api/reminders")}
            download
            onClick={(e) => {
              if (JSON.stringify(v) !== JSON.stringify(p)) {
                e.preventDefault();
                onSave(v).then(() => {
                  window.location.href = digestPath("/api/reminders");
                });
              }
            }}
          >
            <Download size={16} /> Download calendar reminders
          </a>
        </section>
        <button className="btn primary save-preferences" disabled={busy} onClick={save}>
          {busy ? <Loader2 size={17} className="spin" /> : <Check size={17} />} Save preferences
        </button>
      </div>
      <aside className="settings-stack">
        <section className="card setting-card">
          <div className="section-head">
            <h2>Private, by choice</h2>
            <ShieldCheck size={18} />
          </div>
          <div className="settings-row">
            <div>
              <strong>Hide stool thumbnails</strong>
              <small>Reveal photos when opening an entry</small>
            </div>
            <Toggle
              label="Hide stool thumbnails"
              checked={v.hideStoolPhotos}
              onChange={(b) => setV({ ...v, hideStoolPhotos: b })}
            />
          </div>
          <p className="muted">
            Original photos are retained in your private journal. Deleting an entry also deletes its photo
            if no other entry uses it.
          </p>
          <a className="btn secondary full-width" href={digestPath("/api/export")} download>
            <ArrowDownToLine size={17} /> Export journal records
          </a>
          <small className="setting-footnote">
            JSON export includes photo download links. Photos require sign-in.
          </small>
        </section>
        {onInstall && (
          <section className="card setting-card">
            <div className="section-head">
              <h2>At home on your iPhone</h2>
              <Plus size={18} />
            </div>
            <p className="muted">Keep your journal one tap away on your Home Screen.</p>
            <button className="btn secondary full-width" onClick={onInstall}>
              Add to Home Screen <ArrowRight size={16} />
            </button>
          </section>
        )}
        <section className="budget-card">
          <Label>OPTIONAL PHOTO REVIEW</Label>
          <h3>{aiReady ? "Review enabled" : "Review is off"}</h3>
          <p>
            {codexReview
              ? "Photo reviews use the signed-in Codex CLI and are subject to its usage limits."
              : aiReady
                ? `Live AI review is configured. The app reserves $0.40 per interpretation and releases unused allowance after a successful response based on token usage. The app allowance is $20/month. Reserved this month: $${(allowance / 100).toFixed(2)}. This controls this app’s requests; it isn’t a provider invoice or a guarantee of total hosting costs.`
                : "Set up optional analysis in Connections. Saving photos works without AI."}
          </p>
        </section>
      </aside>
    </div>
  );
}

function copyMeal(current: JournalInput, meal: JournalEntry): JournalInput {
  if (!meal.details.meal) return current;
  const copy: MealBreakdown = structuredClone(meal.details.meal);
  copy.consumption = "planned";
  copy.components.forEach((c) => {
    c.quantity.basis = "previous_meal";
    c.quantity.notes = "Portion carried over from the saved meal. Confirm today’s amount.";
  });
  copy.memory_entry_ids = [meal.id];
  copy.assumptions = [
    ...copy.assumptions,
    "Recipe and quantities came from a previous meal. Confirm today's portions and changes.",
  ].slice(-20);
  return {
    ...current,
    title: meal.title,
    details: {
      ...current.details,
      meal: copy,
      ingredients: mealIngredients(copy),
      reusedMealId: meal.id,
      enzymeConfirmed: false,
      fodzyme: null,
      lactaid: null,
    },
  };
}

function LogModal({
  initial,
  linkedDoses = [],
  substances,
  recentMeals,
  preferences: p,
  existing,
  aiReady,
  onClose,
  onSaved,
  onDeleted,
}: {
  initial: JournalInput;
  linkedDoses?: JournalEntry[];
  substances: Substance[];
  recentMeals: JournalEntry[];
  preferences: Preferences;
  existing?: JournalEntry;
  aiReady: boolean;
  onClose: () => void;
  onSaved: (entry: JournalEntry) => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
  const [v, setV] = useState<JournalInput>(JSON.parse(JSON.stringify(initial))),
    [photo, setPhoto] = useState<File | null>(null),
    [preview, setPreview] = useState(initial.photoId ? digestPath(`/api/photos/${initial.photoId}`) : ""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [processing, setProcessing] = useState(false),
    [reviewing, setReviewing] = useState(false),
    [message, setMessage] = useState(""),
    [confirmDelete, setConfirmDelete] = useState(false),
    [uploaded, setUploaded] = useState<string | null>(null),
    [aiReview, setAiReview] = useState<JournalEntry["aiReview"]>(existing?.aiReview ?? null);
  const [editingEntry, setEditingEntry] = useState(!existing || initial.kind !== "meal");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const original = useRef(JSON.stringify(initial)),
    discardPanel = useRef<HTMLElement>(null),
    keepEditingButton = useRef<HTMLButtonElement>(null),
    closeTrigger = useRef<HTMLElement | null>(null);
  const [beforeInterpretation, setBeforeInterpretation] = useState<JournalInput | null>(null);
  // A quick event should leave an existing routine preset intact unless the user opts in.
  const rememberInitially = !existing && !initial.details.substanceId;
  const [rememberDefaults, setRememberDefaults] = useState(rememberInitially);
  const extraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null),
    cameraInput = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDivElement>(null);
  const d = v.details;
  const info = kindInfo[v.kind];
  function detail(update: Partial<JournalInput["details"]>) {
    setV((s) => ({ ...s, details: { ...s.details, ...update } }));
  }
  const dirty =
    JSON.stringify(v) !== original.current ||
    Boolean(photo) ||
    Boolean(message.trim()) ||
    rememberDefaults !== rememberInitially;
  useEffect(() => {
    const before = document.activeElement as HTMLElement;
    dialog.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      if (before?.isConnected) before.focus();
    };
  }, []);
  useEffect(() => {
    if (confirmDiscard) keepEditingButton.current?.focus();
    else if (closeTrigger.current) {
      closeTrigger.current.focus();
      closeTrigger.current = null;
    }
  }, [confirmDiscard]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector(".food-overlay")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (confirmDiscard) {
          if (!busy) setConfirmDiscard(false);
        } else if (!busy && !reviewing && !processing) {
          if (existing && v.kind === "meal" && !editingEntry) onClose();
          else close();
        }
      }
      if (e.key === "Tab") {
        const root = confirmDiscard ? discardPanel.current : dialog.current;
        const elements = Array.from(
          root?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href],[tabindex="0"]',
          ) || [],
        ).filter((el) => el.getClientRects().length > 0 && !el.closest("[inert]"));
        const first = elements[0],
          last = elements[elements.length - 1];
        if (!first) {
          e.preventDefault();
          root?.focus();
        } else if (!root?.contains(document.activeElement) || document.activeElement === root) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        } else if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  useEffect(
    () => () => {
      if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  async function selectPhoto(file?: File) {
    if (!file) return;
    setProcessing(true);
    setError("");
    try {
      const converted = await preparePhoto(file);
      if (uploaded && uploaded !== existing?.photoId)
        await api(`/api/photos/${uploaded}`, { method: "DELETE" });
      setPhoto(converted);
      setUploaded(null);
      setV((current) => ({ ...current, photoId: existing?.photoId ?? null }));
      setPreview(URL.createObjectURL(converted));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProcessing(false);
    }
  }
  async function ensurePhoto() {
    if (uploaded) return uploaded;
    if (!photo) return v.photoId;
    const form = new FormData();
    form.append("photo", photo);
    const r = await api<{ id: string }>("/api/photos", { method: "POST", body: form });
    setUploaded(r.id);
    return r.id;
  }
  function close() {
    if (confirmDiscard || busy || reviewing || processing) return;
    if (dirty) {
      closeTrigger.current = document.activeElement as HTMLElement;
      setConfirmDiscard(true);
    } else void discard();
  }
  async function discard() {
    if (busy || reviewing || processing) return;
    setBusy(true);
    setError("");
    try {
      const addedReferences = (v.details.referencePhotoIds || []).filter(
        (id) => !existing?.details.referencePhotoIds?.includes(id),
      );
      if (uploaded || addedReferences.length || (!existing && aiReview))
        await api(`/api/drafts/${v.id}`, {
          method: "DELETE",
          body: JSON.stringify({ photoId: uploaded, photoIds: addedReferences }),
        });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  async function addReference(file?: File) {
    if (!file) return;
    setProcessing(true);
    setError("");
    try {
      const converted = await preparePhoto(file);
      const form = new FormData();
      form.append("photo", converted);
      const r = await api<{ id: string }>("/api/photos", { method: "POST", body: form });
      const entry = {
        ...v,
        details: { ...v.details, referencePhotoIds: [...(v.details.referencePhotoIds || []), r.id] },
      };
      setV(entry);
      if (aiReady) void review(entry);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProcessing(false);
      if (extraInput.current) extraInput.current.value = "";
    }
  }
  async function removeReference(id: string) {
    setProcessing(true);
    try {
      if (!existing?.details.referencePhotoIds?.includes(id))
        await api(`/api/photos/${id}`, { method: "DELETE" });
      detail({ referencePhotoIds: v.details.referencePhotoIds?.filter((p) => p !== id) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProcessing(false);
    }
  }
  function repeatMeal(id: string) {
    const meal = recentMeals.find((e) => e.id === id);
    if (meal) setV((current) => copyMeal(current, meal));
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      if (
        v.kind === "symptom" &&
        !d.symptoms?.length &&
        !v.notes.trim() &&
        !message.trim() &&
        !v.conversation.some((m) => m.role === "user" && m.content.trim())
      )
        throw new Error("Choose a symptom or add a note describing what you noticed before saving.");
      if (v.kind === "medication" && !d.medication?.trim())
        throw new Error("Enter the item name before saving.");
      const photoId = await ensurePhoto();
      const title = v.kind === "medication" ? d.medication!.trim() : v.title;
      const conversation = message.trim()
        ? [...v.conversation, { role: "user" as const, content: message.trim() }]
        : v.conversation;
      const result = await api<{ entry: JournalEntry }>("/api/journal", {
        method: "POST",
        body: JSON.stringify({
          ...v,
          title,
          photoId,
          conversation,
          rememberDoseDefaults: rememberDefaults,
          details: { ...d, analysisStatus: "user_reviewed" },
        }),
      });
      await onSaved(result.entry);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function review(entryOverride?: JournalInput) {
    if (reviewing) return;
    setReviewing(true);
    setError("");
    try {
      const photoId = aiReady ? await ensurePhoto() : v.photoId;
      const result = await api<{
        entry?: JournalInput;
        review: JournalEntry["aiReview"];
        conversation: JournalInput["conversation"];
      }>("/api/review", {
        method: "POST",
        body: JSON.stringify({
          attemptId: newId(),
          entry: { ...(entryOverride || v), photoId },
          message: message.trim(),
        }),
      });
      setAiReview(result.review);
      setBeforeInterpretation(structuredClone(entryOverride || v));
      setV((s) =>
        result.review
          ? applyInterpretation({ ...s, photoId, conversation: result.conversation }, result.review)
          : { ...s, photoId, conversation: result.conversation },
      );
      setMessage("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReviewing(false);
    }
  }
  useEffect(() => {
    if (photo && aiReady) void review();
  }, [photo]);

  async function remove() {
    setBusy(true);
    try {
      await api(`/api/journal/${v.id}`, { method: "DELETE" });
      await onDeleted();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function addNote() {
    if (!message.trim()) return;
    setV((s) => ({ ...s, conversation: [...s.conversation, { role: "user", content: message.trim() }] }));
    setMessage("");
  }
  const localTime = (() => {
    const offset = new Date(v.occurredAt).getTimezoneOffset();
    return new Date(new Date(v.occurredAt).getTime() - offset * 60000).toISOString().slice(0, 16);
  })();
  if (existing && v.kind === "meal" && !editingEntry)
    return (
      <div
        className="modal-overlay"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="log-modal saved-entry-modal"
          ref={dialog}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="saved-entry-heading"
        >
          <header className="modal-header">
            <div>
              <span className={`icon-tile small ${info.color}`}>
                <info.icon size={19} />
              </span>
              <h2 id="saved-entry-heading">Meal details</h2>
            </div>
            <div className="saved-entry-actions">
              <button className="btn secondary" onClick={() => setEditingEntry(true)}>
                <Edit3 size={16} /> Edit
              </button>
              <button aria-label="Close entry" className="icon-btn" onClick={onClose}>
                <X size={21} />
              </button>
            </div>
          </header>
          <div className="saved-entry-body">
            <MealEntryView entry={existing} preferences={p} linkedDoses={linkedDoses} />
          </div>
          <footer className="modal-footer">
            <small>Saved entry · read-only</small>
            <button className="btn secondary" onClick={onClose}>
              Close
            </button>
          </footer>
        </div>
      </div>
    );
  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy && !reviewing) void close();
      }}
    >
      <div
        className="log-modal"
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="log-heading"
      >
        <header className="modal-header" inert={confirmDiscard}>
          <div>
            <span className={`icon-tile small ${info.color}`}>
              <info.icon size={19} />
            </span>
            <h2 id="log-heading">
              {existing
                ? "Edit entry"
                : `Log ${v.kind === "stool" ? "a bowel movement" : v.kind === "meal" ? "a meal" : v.kind === "symptom" ? "a symptom" : d.substanceCategory === "cannabis" ? "cannabis use" : "medication"}`}
            </h2>
          </div>
          <button
            aria-label="Close entry"
            className="icon-btn"
            onClick={close}
            disabled={busy || reviewing || processing}
          >
            <X size={21} />
          </button>
        </header>
        <div className="log-body" inert={confirmDiscard}>
          <fieldset disabled={reviewing || busy} className="log-fields">
            {(v.kind === "meal" || v.kind === "stool") && (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => selectPhoto(e.target.files?.[0])}
                />
                <input
                  ref={cameraInput}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => selectPhoto(e.target.files?.[0])}
                />
                {preview ? (
                  <div className="photo-preview">
                    <img src={preview} alt={v.kind === "meal" ? "Your meal" : "Your bowel movement"} />
                    <button className="photo-change" onClick={() => fileInput.current?.click()}>
                      <Camera size={15} /> Change photo
                    </button>
                  </div>
                ) : (
                  <div className="photo-picker">
                    <span className={`icon-tile ${info.color}`}>
                      <Camera size={27} strokeWidth={1.5} />
                    </span>
                    <h3>A photo is a good place to start.</h3>
                    <p>
                      {v.kind === "meal"
                        ? "Capture your meal before the first bite."
                        : "Keep a visual record for later review."}
                    </p>
                    <div>
                      <button
                        className="btn primary"
                        onClick={() => cameraInput.current?.click()}
                        disabled={processing}
                      >
                        {processing ? <Loader2 size={17} className="spin" /> : <Camera size={17} />} Take
                        photo
                      </button>
                      <button
                        className="btn secondary"
                        onClick={() => fileInput.current?.click()}
                        disabled={processing}
                      >
                        Choose photo
                      </button>
                    </div>
                    <small>A photo is optional. You can also log manually.</small>
                  </div>
                )}
              </>
            )}
            {v.kind === "meal" && (
              <>
                {!d.meal?.components.length && (
                  <QuickMacros
                    onAdd={(title, meal) => setV((s) => ({ ...s, title, details: { ...s.details, meal } }))}
                  />
                )}
                {!existing && recentMeals.some((m) => m.details.meal) && (
                  <label>
                    Repeat a saved meal
                    <select
                      aria-label="Repeat a saved meal"
                      value=""
                      onChange={(e) => repeatMeal(e.target.value)}
                    >
                      <option value="">Choose a meal…</option>
                      {recentMeals
                        .filter((m) => m.details.meal)
                        .slice(0, 30)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.title} · {shortDate(m.occurredAt)}
                          </option>
                        ))}
                    </select>
                    <small>
                      Recipe and portions carry over for review. Supplements need fresh confirmation.
                    </small>
                  </label>
                )}
                <div className="reference-photos">
                  <input
                    ref={extraInput}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => addReference(e.target.files?.[0])}
                  />
                  <div className="reference-thumbs">
                    {d.referencePhotoIds?.map((id) => (
                      <div key={id}>
                        <img src={digestPath(`/api/photos/${id}`)} alt="Additional meal or product label" />
                        <button
                          aria-label="Remove additional photo"
                          disabled={processing || reviewing}
                          onClick={() => removeReference(id)}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button
                    className="btn secondary"
                    disabled={processing || reviewing || (d.referencePhotoIds?.length || 0) >= 12}
                    onClick={() => extraInput.current?.click()}
                  >
                    <Plus size={16} /> Add product / label photo
                  </button>
                  <small>Up to 12 extra photos. New label photos are interpreted automatically.</small>
                </div>
                <div className="segmented">
                  {["meal", "snack"].map((t) => (
                    <button
                      className={d.mealType === t ? "active" : ""}
                      key={t}
                      onClick={() =>
                        detail({
                          mealType: t as "meal" | "snack",
                          enzymeCount: t === "meal" ? p.mealEnzymes : p.snackEnzymes,
                          enzymeConfirmed: false,
                        })
                      }
                    >
                      {t === "meal" ? "Meal" : "Snack"}
                    </button>
                  ))}
                </div>
                <label>
                  What’s on your plate? <span className="optional">optional</span>
                  <input
                    value={v.title === "Meal" ? "" : v.title}
                    placeholder="A name or quick description"
                    maxLength={180}
                    onChange={(e) => setV({ ...v, title: e.target.value || "Meal" })}
                  />
                </label>
                <div className="supplement-heading">
                  <Label>WHAT DID YOU TAKE?</Label>
                  <small>Confirm actual use</small>
                </div>
                <div className="enzyme-control">
                  <div>
                    <span className="icon-tile small sand">
                      <Pill size={18} />
                    </span>
                    <span>
                      <strong>{p.enzymeBrand}</strong>
                      <small>
                        {p.enzymeStrength
                          ? p.enzymeStrength.toLocaleString() + " lipase units / capsule"
                          : "Set your own defaults in Settings"}
                      </small>
                    </span>
                  </div>
                  <div className="stepper">
                    <button
                      aria-label="One fewer capsule"
                      disabled={(d.enzymeCount || 0) === 0}
                      onClick={() =>
                        detail({
                          enzymeCount: Math.max(0, (d.enzymeCount || 0) - 1),
                          enzymeConfirmed: false,
                        })
                      }
                    >
                      <Minus size={15} />
                    </button>
                    <input
                      aria-label="Capsules taken"
                      type="number"
                      min="0"
                      max="100"
                      value={d.enzymeCount ?? 0}
                      onChange={(e) =>
                        detail({
                          enzymeCount: Math.min(100, Math.max(0, Number(e.target.value))),
                          enzymeConfirmed: false,
                        })
                      }
                    />
                    <button
                      aria-label="One more capsule"
                      disabled={(d.enzymeCount || 0) >= 100}
                      onClick={() =>
                        detail({
                          enzymeCount: Math.min(100, (d.enzymeCount || 0) + 1),
                          enzymeConfirmed: false,
                        })
                      }
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>
                <button
                  className={`confirm-enzyme ${d.enzymeConfirmed ? "confirmed" : ""}`}
                  onClick={() => detail({ enzymeConfirmed: !d.enzymeConfirmed })}
                >
                  {d.enzymeConfirmed ? <Check size={16} /> : <span className="checkbox" />}
                  {d.enzymeConfirmed
                    ? `Confirmed ${d.enzymeCount} capsules taken`
                    : `Confirm ${d.enzymeCount} capsules taken`}
                </button>
                <TriState label="FODzyme" value={d.fodzyme} onChange={(b) => detail({ fodzyme: b })} />
                <TriState label="Lactaid" value={d.lactaid} onChange={(b) => detail({ lactaid: b })} />
                <MealSupplements
                  value={d.supplements || []}
                  substances={substances}
                  newId={newId}
                  onChange={(supplements) => detail({ supplements })}
                />
                {d.meal && (
                  <>
                    <MealBreakdownView
                      meal={d.meal}
                      heading="Foods & ingredients"
                      onChange={(meal) => detail({ meal, ingredients: mealIngredients(meal) })}
                      photoId={v.photoId}
                      labelPhotoIds={d.referencePhotoIds || []}
                      disabled={reviewing || busy}
                    />
                    <button
                      className="btn secondary"
                      onClick={() => detail({ meal: { ...d.meal!, consumption: "confirmed" } })}
                    >
                      Confirm I ate the recorded portions
                    </button>
                    <small>Edit the portion fields, or send a correction to recalculate the meal.</small>
                  </>
                )}
                {!d.meal && (
                  <MealBreakdownView
                    meal={emptyMeal()}
                    heading="Foods & ingredients"
                    onChange={(meal) => detail({ meal, ingredients: mealIngredients(meal) })}
                    disabled={reviewing || busy}
                  />
                )}
              </>
            )}
            {v.kind === "stool" && (
              <>
                <Label>BRISTOL STOOL TYPE</Label>
                <div className="bristol-picker">
                  {Array.from({ length: 7 }, (_, i) => i + 1).map((n) => (
                    <button
                      title={bristolLabels[n]}
                      className={d.bristol === n ? "active" : ""}
                      key={n}
                      onClick={() => detail({ bristol: d.bristol === n ? null : n })}
                    >
                      <span className={`stool-shape type${n}`} aria-hidden="true" />
                      <strong>{n}</strong>
                    </button>
                  ))}
                </div>
                <small className="bristol-description">
                  {d.bristol
                    ? `Type ${d.bristol}: ${bristolLabels[d.bristol]}`
                    : "Not recorded · choose a type or leave uncertain"}
                </small>
                <label>
                  Stool color
                  <select
                    value={d.stoolColor || ""}
                    onChange={(e) =>
                      detail({ stoolColor: (e.target.value || null) as typeof d.stoolColor })
                    }
                  >
                    <option value="">Not recorded</option>
                    {stoolColors.map((c) => (
                      <option key={c} value={c}>
                        {stoolColorLabels[c]}
                      </option>
                    ))}
                  </select>
                  <small>Record what you see. Lighting can affect apparent color.</small>
                </label>
                <SelectRow
                  label="Visible blood"
                  value={d.blood || "uncertain"}
                  onChange={(value) => detail({ blood: value as typeof d.blood })}
                />
                <SelectRow
                  label="Oily sheen"
                  value={d.oiliness || "uncertain"}
                  onChange={(value) => detail({ oiliness: value as typeof d.oiliness })}
                />
                <SelectRow
                  label="Apparent floating"
                  value={d.floating || "uncertain"}
                  onChange={(value) => detail({ floating: value as typeof d.floating })}
                />
                <label>
                  Urgency
                  <select
                    value={d.urgency || ""}
                    onChange={(e) => detail({ urgency: (e.target.value || null) as typeof d.urgency })}
                  >
                    <option value="">Not recorded</option>
                    <option value="none">None</option>
                    <option value="mild">Mild</option>
                    <option value="moderate">Moderate</option>
                    <option value="severe">Severe</option>
                  </select>
                </label>
                <TriState
                  label="Straining"
                  value={d.straining}
                  onChange={(b) => detail({ straining: b })}
                />
                <TriState label="Pain" value={d.pain} onChange={(b) => detail({ pain: b })} />
                <TriState
                  label="Excessive wiping needed"
                  value={d.wiping}
                  onChange={(b) => detail({ wiping: b })}
                />
                <div className="info-box medical-note">
                  <ShieldCheck size={17} />
                  <p>
                    Photo observations can’t rule out blood or establish hemorrhoids as the cause. Heavy
                    bleeding, black/tarry stool, or bleeding with faintness needs urgent medical attention.
                  </p>
                </div>
              </>
            )}
            {v.kind === "symptom" && d.foodMarbleRatings && (
              <section>
                <h3 className="field-heading">FoodMarble ratings</h3>
                <div className="entry-tags">
                  {d.foodMarbleRatings
                    .filter((r) => r.score > 0)
                    .map((r) => (
                      <span key={r.created}>
                        {r.label} · {r.score}/10
                      </span>
                    ))}
                </div>
                {d.foodMarbleRatings.some((r) => r.score === 0) && (
                  <p>
                    Rated 0/10 ·{" "}
                    {d.foodMarbleRatings
                      .filter((r) => r.score === 0)
                      .map((r) => r.label)
                      .join(", ")}
                  </p>
                )}
              </section>
            )}
            {v.kind === "symptom" && !d.foodMarbleRatings && (
              <>
                <div className="symptom-intro icon-tile lavender">
                  <Activity size={32} />
                </div>
                <h3 className="field-heading">What are you noticing?</h3>
                <div className="symptom-options">
                  {[
                    "Bloating",
                    "Stomach pressure",
                    "Abdominal pain",
                    "Gas",
                    "Nausea",
                    "Incomplete emptying",
                  ].map((s) => (
                    <button
                      className={d.symptoms?.includes(s) ? "selected" : ""}
                      aria-pressed={d.symptoms?.includes(s) || false}
                      key={s}
                      onClick={() =>
                        detail({
                          symptoms: d.symptoms?.includes(s)
                            ? d.symptoms.filter((t) => t !== s)
                            : [...(d.symptoms || []), s],
                        })
                      }
                    >
                      {d.symptoms?.includes(s) && <Check size={14} />} {s}
                    </button>
                  ))}
                </div>
                <div className="severity-heading">
                  <label htmlFor="record-severity">
                    Record intensity <span className="optional">optional</span>
                  </label>
                  <input
                    id="record-severity"
                    type="checkbox"
                    checked={d.severity !== undefined}
                    onChange={(e) => detail({ severity: e.target.checked ? 5 : undefined })}
                  />
                </div>
                {d.severity !== undefined ? (
                  <>
                    <div className="severity-heading">
                      <label htmlFor="severity">How intense is it?</label>
                      <strong>
                        {d.severity} <small>/ 10</small>
                      </strong>
                    </div>
                    <input
                      id="severity"
                      type="range"
                      min="0"
                      max="10"
                      value={d.severity}
                      aria-valuetext={`${d.severity} out of 10`}
                      onChange={(e) => detail({ severity: Number(e.target.value) })}
                    />
                    <div className="range-labels">
                      <span>No symptoms</span>
                      <span>Most severe</span>
                    </div>
                  </>
                ) : (
                  <p className="intensity-unrecorded">
                    Intensity not recorded. Add it only if you want to rate this observation.
                  </p>
                )}
              </>
            )}
            {v.kind === "medication" && !existing && d.substanceId && (
              <div className="phone-event">
                <strong>{d.medication}</strong>
                <p>
                  {d.doseRecord?.numberOfUnits != null ? doseSummary(d.doseRecord) : "Amount not recorded"}{" "}
                  {d.route}
                </p>
                <small>Review the event and amount before saving.</small>
                <div className="phone-segments">
                  {(["taken", "skipped", "planned"] as const).map((event) => (
                    <button
                      key={event}
                      aria-pressed={d.change === event}
                      onClick={() => detail({ change: event })}
                    >
                      {event}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {v.kind === "medication" && (
              <>
                <div className="symptom-intro icon-tile sand">
                  <Pill size={32} />
                </div>
                <label>
                  Choose from your routine
                  <select
                    aria-label="Choose from your routine"
                    value={d.substanceId || ""}
                    onChange={(e) => {
                      const item = substances.find((s) => s.id === e.target.value);
                      setRememberDefaults(!existing && !item);
                      if (item)
                        detail({
                          cannabisStrain: undefined,
                          cannabisAmount: undefined,
                          thcMg: undefined,
                          cbdMg: undefined,
                          substanceId: item.id,
                          substanceCategory: item.category,
                          medication: item.name,
                          doseRecord: item.dosePreset
                            ? JSON.parse(JSON.stringify(item.dosePreset))
                            : blankDose(),
                          dose: "",
                          formulation: item.formulation,
                          route: item.route,
                          nutrientProfile: item.nutrientProfile
                            ? JSON.parse(JSON.stringify(item.nutrientProfile))
                            : undefined,
                          doseAmount: null,
                          doseUnit: "",
                        });
                      else
                        detail({
                          substanceId: undefined,
                          substanceCategory: undefined,
                          cannabisStrain: undefined,
                          cannabisAmount: undefined,
                          thcMg: undefined,
                          cbdMg: undefined,
                          medication: "",
                          formulation: "",
                          route: "",
                          doseRecord: blankDose(),
                          nutrientProfile: undefined,
                          dose: "",
                          doseAmount: null,
                          doseUnit: "",
                        });
                    }}
                  >
                    <option value="">Custom item</option>
                    {substances
                      .filter((s) => s.status !== "archived" || s.id === d.substanceId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} · {statusLabels[s.status]}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Category
                  <select
                    value={d.substanceCategory || "medicine"}
                    onChange={(e) =>
                      detail({ substanceCategory: e.target.value as typeof d.substanceCategory })
                    }
                  >
                    <option value="medicine">Medicine</option>
                    <option value="supplement">Supplement</option>
                    <option value="peptide">Peptide</option>
                    <option value="cannabis">Cannabis</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <label>
                  Medicine, supplement or cannabis product
                  <input
                    maxLength={180}
                    value={d.medication || ""}
                    placeholder="Item name"
                    onChange={(e) =>
                      detail({
                        medication: e.target.value,
                        substanceId: undefined,
                        doseRecord: blankDose(),
                        nutrientProfile: undefined,
                        formulation: "",
                        dose: "",
                        doseAmount: null,
                        doseUnit: "",
                      })
                    }
                  />
                </label>
                {d.substanceId && (
                  <div className="info-box">
                    <Pill size={17} />
                    <p>
                      {
                        statusLabels[
                          substances.find((s) => s.id === d.substanceId)?.status || "unconfirmed"
                        ]
                      }
                      . Verify the actual event and amount below. Product strength is separate from the
                      dose.{" "}
                      {substances.find((s) => s.id === d.substanceId)?.usualDose &&
                        `Usual recorded amount: ${substances.find((s) => s.id === d.substanceId)!.usualDose}.`}
                    </p>
                  </div>
                )}
                {d.substanceCategory === "cannabis" && (
                  <>
                    <label>
                      Strain / product details <span className="optional">optional</span>
                      <input
                        maxLength={180}
                        value={d.cannabisStrain || ""}
                        onChange={(e) => detail({ cannabisStrain: e.target.value })}
                      />
                    </label>
                    <label>
                      Amount used
                      <input
                        maxLength={180}
                        placeholder="e.g. 2 puffs, 0.2 g flower, half a gummy"
                        value={d.cannabisAmount || ""}
                        onChange={(e) => detail({ cannabisAmount: e.target.value })}
                      />
                    </label>
                    <div className="two-fields">
                      {(["thcMg", "cbdMg"] as const).map((k) => (
                        <label key={k}>
                          {k === "thcMg" ? "THC" : "CBD"} consumed (mg)
                          <input
                            type="number"
                            min="0"
                            max="100000"
                            step="any"
                            value={d[k] ?? ""}
                            onChange={(e) =>
                              detail({ [k]: e.target.value === "" ? null : Number(e.target.value) })
                            }
                          />
                        </label>
                      ))}
                    </div>
                    <small>
                      Leave unknown totals blank. Product potency is not the amount consumed; record label
                      potency under formulation.
                    </small>
                  </>
                )}
                <label>
                  Event
                  <select
                    value={d.change || "taken"}
                    onChange={(e) => detail({ change: e.target.value as typeof d.change })}
                  >
                    <option value="taken">Taken</option>
                    <option value="skipped">Skipped</option>
                    <option value="planned">Planned, not yet taken</option>
                    <option value="started">Started</option>
                    <option value="stopped">Stopped</option>
                    <option value="dose_changed">Dose changed</option>
                  </select>
                </label>
                {d.substanceId && substances.find((s) => s.id === d.substanceId)?.dosePreset && (
                  <button
                    className="btn secondary"
                    onClick={() =>
                      detail({
                        doseRecord: JSON.parse(
                          JSON.stringify(substances.find((s) => s.id === d.substanceId)!.dosePreset),
                        ),
                      })
                    }
                  >
                    Use saved strength & count
                  </button>
                )}
                {!d.doseRecord && d.dose && (
                  <p className="legacy-dose">
                    Previously recorded amount: {d.dose}. Enter structured fields to replace it.
                  </p>
                )}
                <DoseFields
                  value={d.doseRecord}
                  peptide={d.substanceCategory === "peptide"}
                  onChange={(doseRecord) => detail({ doseRecord })}
                />
                <NutrientFields
                  value={d.nutrientProfile}
                  unitName={d.doseRecord?.unitName || "unit"}
                  onChange={(nutrientProfile) => detail({ nutrientProfile })}
                />
                <label className="dose-check">
                  <input
                    type="checkbox"
                    checked={rememberDefaults}
                    onChange={(e) => setRememberDefaults(e.target.checked)}
                  />{" "}
                  Remember these values as this substance’s quick defaults
                </label>
                <label>
                  Product strength / formulation
                  <input
                    maxLength={300}
                    value={d.formulation || ""}
                    placeholder="Label information; not a dose calculation"
                    onChange={(e) => detail({ formulation: e.target.value })}
                  />
                </label>
                <label>
                  Route <span className="optional">optional</span>
                  <input
                    maxLength={80}
                    value={d.route || ""}
                    placeholder="As actually used"
                    onChange={(e) => detail({ route: e.target.value })}
                  />
                </label>
                <label>
                  Link to a meal <span className="optional">optional</span>
                  <select
                    value={d.linkedMealId || ""}
                    onChange={(e) => detail({ linkedMealId: e.target.value || null })}
                  >
                    <option value="">No linked meal</option>
                    {recentMeals.map((m) => (
                      <option value={m.id} key={m.id}>
                        {m.title} · {shortDate(m.occurredAt)}
                      </option>
                    ))}
                  </select>
                </label>
                <small>
                  Record what happened. Remembered values are shortcuts. They do not create recurring dose
                  events. Old entries keep their original strength and dilution.
                </small>
              </>
            )}

            <label>
              When <small className="optional">shown in your device’s timezone</small>
              <input
                type="datetime-local"
                value={localTime}
                onChange={(e) => {
                  if (e.target.value) {
                    const dt = new Date(e.target.value);
                    if (Number.isFinite(dt.getTime())) setV({ ...v, occurredAt: dt.toISOString() });
                  }
                }}
              />
            </label>
            <label>
              Anything else? <span className="optional">optional</span>
              <textarea
                maxLength={5000}
                rows={2}
                placeholder="A little context can help later…"
                value={v.notes}
                onChange={(e) => setV({ ...v, notes: e.target.value })}
              />
            </label>
          </fieldset>
          <aside className="review-panel">
            <div className="review-heading">
              <span className="icon-tile small lavender">
                <Sparkles size={18} />
              </span>
              <div>
                <h3>Review together</h3>
                <small>
                  {aiReady
                    ? "Reasoning photo review · correct anything"
                    : "Live photo review · setup required"}
                </small>
              </div>
            </div>
            <div className="review-content">
              {aiReview ? (
                <>
                  <div className="review-bubble">
                    <strong>
                      {d.interpretationAppliedAt === aiReview.reviewedAt
                        ? "Interpretation applied automatically"
                        : "Earlier interpretation"}
                    </strong>
                    <p>{aiReview.summary}</p>
                    {aiReview.uncertainties.map((u, i) => (
                      <small key={i}>{u}</small>
                    ))}
                  </div>
                  {beforeInterpretation && (
                    <button
                      className="text-btn"
                      disabled={reviewing || busy}
                      onClick={() => {
                        const old = beforeInterpretation;
                        setV((s) => ({
                          ...s,
                          title: old.title,
                          details: {
                            ...s.details,
                            meal: old.details.meal,
                            ingredients: old.details.ingredients,
                            bristol: old.details.bristol,
                            stoolColor: old.details.stoolColor,
                            blood: old.details.blood,
                            oiliness: old.details.oiliness,
                            floating: old.details.floating,
                            interpretationAppliedAt: old.details.interpretationAppliedAt,
                          },
                        }));
                        setBeforeInterpretation(null);
                      }}
                    >
                      Undo last interpretation
                    </button>
                  )}
                  <p className="review-disclaimer">
                    The interpreted fields are already filled in. Edit anything directly or send a
                    correction. Estimates keep their uncertainty; supplement use is yours to confirm.
                  </p>
                </>
              ) : (
                <div className="review-awaiting">
                  <Sparkles size={29} strokeWidth={1.3} />
                  <h4>A second look, in the moment.</h4>
                  <p>
                    {aiReady
                      ? "Add a photo to start a live review. You can correct anything before you save."
                      : "Once AI setup is complete, your photo interpretation and follow-up questions will appear here."}
                  </p>
                  <p>
                    {aiReady
                      ? "Your enzyme and supplement choices remain under your control."
                      : "You can add corrections now. They’ll be saved as your notes, without an AI reply."}
                  </p>
                </div>
              )}
              {v.conversation.map((m, i) => (
                <div className={`review-bubble ${m.role}`} key={i}>
                  <small>{m.role === "user" ? "You" : "AI review"}</small>
                  <p>{m.content}</p>
                </div>
              ))}
            </div>
            <button
              className="btn secondary review-button"
              onClick={() => review()}
              disabled={
                reviewing ||
                processing ||
                (!preview && !message.trim() && !d.referencePhotoIds?.length && !d.meal)
              }
            >
              {reviewing ? <Loader2 className="spin" size={16} /> : <Sparkles size={16} />}{" "}
              {reviewing
                ? "Reviewing…"
                : aiReady
                  ? aiReview
                    ? "Review again"
                    : "Review photo"
                  : "Check live review availability"}
            </button>
            <div className="correction-input">
              <textarea
                disabled={reviewing}
                aria-label="Correction or context"
                value={message}
                maxLength={3000}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  v.kind === "meal"
                    ? "e.g. The sauce is dairy-free; I ate half the rice…"
                    : "Add a correction or extra context…"
                }
                rows={2}
              />
              <button
                aria-label={aiReady ? "Send correction" : "Add correction note"}
                onClick={() => (aiReady ? review() : addNote())}
                disabled={!message.trim() || reviewing}
              >
                {aiReady ? <Send size={18} /> : <Plus size={18} />}
              </button>
            </div>
            <small className="correction-note">
              {aiReady
                ? "Send a correction to discuss it, or save it as a note with your entry."
                : "Notes are saved with the entry. AI hasn’t interpreted them."}
            </small>
          </aside>
        </div>
        {confirmDiscard && (
          <section
            ref={discardPanel}
            tabIndex={-1}
            className="discard-changes"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="discard-heading"
            aria-describedby="discard-description"
          >
            <div>
              <h3 id="discard-heading">Discard unsaved changes?</h3>
              <p id="discard-description">
                {existing
                  ? "Your edits and any new photos will be discarded. The saved entry stays as it was."
                  : "This entry and any new photos have not been saved. Discard them or keep editing."}
              </p>
            </div>
            <div className="discard-actions">
              <button
                ref={keepEditingButton}
                className="btn primary"
                disabled={busy}
                onClick={() => setConfirmDiscard(false)}
              >
                Keep editing
              </button>
              <button className="btn secondary" disabled={busy} onClick={() => void discard()}>
                {busy ? "Discarding…" : "Discard changes"}
              </button>
            </div>
          </section>
        )}
        {error && (
          <div className="modal-error" role="alert">
            {error}
          </div>
        )}
        <footer className="modal-footer" inert={confirmDiscard}>
          <div>
            {existing &&
              (confirmDelete ? (
                <span className="delete-confirm">
                  Delete entry & photo?{" "}
                  <button onClick={remove} disabled={busy}>
                    Yes, delete
                  </button>
                  <button onClick={() => setConfirmDelete(false)}>Cancel</button>
                </span>
              ) : (
                <button className="text-btn delete-btn" onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={16} /> Delete
                </button>
              ))}
          </div>
          <div>
            <button className="btn secondary" onClick={close} disabled={busy || reviewing || processing}>
              Cancel
            </button>
            <button className="btn primary" onClick={save} disabled={busy || processing || reviewing}>
              {busy ? <Loader2 size={17} className="spin" /> : <Check size={17} />}{" "}
              {existing ? "Save changes" : "Save entry"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
function TriState({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean | null | undefined;
  onChange: (b: boolean | null) => void;
}) {
  return (
    <div className="tristate-row">
      <strong>{label}</strong>
      <div className="tristate">
        {[
          { v: true, l: "Yes" },
          { v: false, l: "No" },
          { v: null, l: "Not recorded" },
        ].map((o) => (
          <button
            key={o.l}
            className={(value ?? null) === o.v ? "active" : ""}
            onClick={() => onChange(o.v)}
          >
            {o.v === true && value === true && <Check size={12} />} {o.l}
          </button>
        ))}
      </div>
    </div>
  );
}
function SelectRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="select-row">
      <strong>{label}</strong>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="uncertain">Uncertain</option>
        <option value={label === "Visible blood" ? "possible" : "apparent"}>
          {label === "Visible blood" ? "Possible blood" : "Apparent"}
        </option>
        <option value="none_apparent">None apparent</option>
      </select>
    </div>
  );
}
