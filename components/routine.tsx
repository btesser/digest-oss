"use client";
import type { JournalEntry } from "@/lib/journal";
import { useState } from "react";
import { NutrientFields } from "@/components/nutrient-fields";
import { DoseFields } from "@/components/dose-fields";
import { Pill, Plus, X, Check, Search } from "lucide-react";
import { substanceInput, statusLabels, type Substance, substanceCategories } from "@/lib/substances";
type Item = ReturnType<typeof substanceInput.parse>;
function newId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (v) => v.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
function newItem(): Item {
  return { ...substanceInput.parse({ id: newId(), name: "New item", category: "medicine" }), name: "" };
}
function LastEvent({ events, item }: { events: JournalEntry[]; item: Substance }) {
  const last = events.find((e) => e.kind === "medication" && e.details.substanceId === item.id);
  if (!last) return null;
  const time = new Date(last.occurredAt).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  });
  return (
    <div className="routine-last">
      Today · {last.details.change?.replaceAll("_", " ") ?? "Logged"} at {time}
    </div>
  );
}
export function Routine({
  items,
  onSave,
  onLog,
  startNew = false,
  events = [],
}: {
  startNew?: boolean;
  events?: JournalEntry[];
  items: Substance[];
  onSave: (item: Item) => Promise<void>;
  onLog: (item: Substance) => void;
}) {
  const [edit, setEdit] = useState<Item | null>(() => (startNew ? newItem() : null)),
    [filter, setFilter] = useState("all"),
    [query, setQuery] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const filtered = items.filter(
    (s) =>
      (filter === "all"
        ? s.status !== "archived"
        : filter === "archived"
          ? s.status === "archived"
          : s.category === filter && s.status !== "archived") &&
      `${s.name} ${s.formulation} ${s.notes}`.toLowerCase().includes(query.toLowerCase()),
  );
  async function save() {
    if (!edit) return;
    if (!edit.name.trim()) {
      setError("Enter the item name.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave(substanceInput.parse(edit));
      setEdit(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please check the fields.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="page-heading routine-heading">
        <div>
          <span className="eyebrow">YOUR MEDICINES, SUPPLEMENTS & SUBSTANCES</span>
          <h1>Your routine</h1>
          <p>A saved list of items. A separate record of what you actually take.</p>
        </div>
        <button
          className="btn primary"
          onClick={() => {
            setError("");
            setEdit(newItem());
          }}
        >
          <Plus size={17} /> Add item
        </button>
      </section>
      <div className="routine-toolbar">
        <div className="filter-scroll">
          {[
            ["all", "All items"],
            ["medicine", "Medicines"],
            ["supplement", "Supplements"],
            ["peptide", "Peptides"],
            ["cannabis", "Cannabis"],
            ["other", "Other"],
            ["archived", "Archived"],
          ].map(([value, label]) => (
            <button
              key={value}
              className={`filter ${filter === value ? "active" : ""}`}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="search-field">
          <Search size={15} />
          <input
            aria-label="Search routine"
            placeholder="Search items"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="info-box routine-info">
        <Pill size={17} />
        <p>
          Choose Current or As needed for a shortcut on the journal. Save an event separately to record what
          happened.
        </p>
      </div>
      <div className="routine-grid">
        {filtered.map((s) => (
          <section className="card routine-item" key={s.id}>
            <div className="section-head">
              <span className="eyebrow">{s.category}</span>
              <span
                className={`status-badge ${s.status === "current" || s.status === "as_needed" ? "connected" : ""}`}
              >
                {statusLabels[s.status]}
              </span>
            </div>
            <h2>{s.name}</h2>
            <LastEvent events={events} item={s} />
            {s.formulation && <p>{s.formulation}</p>}
            <dl>
              <dt>Usual recorded amount</dt>
              <dd>{s.usualDose || "Not confirmed"}</dd>
              {s.schedule && (
                <>
                  <dt>Timing</dt>
                  <dd>{s.schedule}</dd>
                </>
              )}
              {s.route && (
                <>
                  <dt>Route</dt>
                  <dd>{s.route}</dd>
                </>
              )}
            </dl>
            {s.notes && <p className="routine-note">{s.notes}</p>}
            {s.sourceNote && (
              <details className="routine-source">
                <summary>Source / confirmation</summary>
                <p>{s.sourceNote}</p>
                {s.confirmedAt && (
                  <small>
                    Confirmed{" "}
                    {new Date(s.confirmedAt).toLocaleDateString("en-US", {
                      timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
                    })}
                  </small>
                )}
              </details>
            )}
            <div className="routine-actions">
              <button className="btn primary" onClick={() => onLog(s)}>
                Record event
              </button>
              <button
                className="btn secondary"
                onClick={() => {
                  setError("");
                  setEdit(substanceInput.parse(s));
                }}
              >
                Edit item
              </button>
            </div>
          </section>
        ))}
      </div>
      {!filtered.length && (
        <section className="card empty">
          <Pill size={25} />
          <h3>{query ? "No matching items" : "Your list is ready to grow"}</h3>
          <p>Add a medicine, supplement, peptide or cannabis product to use as a logging shortcut.</p>
        </section>
      )}
      {edit && (
        <div className="modal-overlay">
          <section
            className="routine-editor"
            role="dialog"
            aria-modal="true"
            aria-label="Edit routine item"
          >
            <header className="modal-header">
              <h2>Routine item</h2>
              <button
                className="icon-btn"
                aria-label="Close item editor"
                onClick={() => !busy && setEdit(null)}
              >
                <X size={20} />
              </button>
            </header>
            <div className="routine-fields">
              <label>
                Name
                <input
                  placeholder="Item name"
                  maxLength={180}
                  value={edit.name}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                />
              </label>
              <div className="two-fields">
                <label>
                  Category
                  <select
                    value={edit.category}
                    onChange={(e) => setEdit({ ...edit, category: e.target.value as Item["category"] })}
                  >
                    {substanceCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Use status
                  <select
                    value={edit.status}
                    onChange={(e) => setEdit({ ...edit, status: e.target.value as Item["status"] })}
                  >
                    {Object.entries(statusLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Formulation / product strength
                <input
                  value={edit.formulation}
                  maxLength={300}
                  placeholder="As printed on the product"
                  onChange={(e) => setEdit({ ...edit, formulation: e.target.value })}
                />
              </label>
              {!edit.dosePreset && edit.usualDose && (
                <p className="legacy-dose">Previous freeform default: {edit.usualDose}</p>
              )}
              <DoseFields
                value={edit.dosePreset}
                peptide={edit.category === "peptide"}
                onChange={(dosePreset) => setEdit({ ...edit, dosePreset })}
              />
              <NutrientFields
                value={edit.nutrientProfile}
                unitName={edit.dosePreset?.unitName || "unit"}
                onChange={(nutrientProfile) => setEdit({ ...edit, nutrientProfile })}
              />
              <small>
                Saved strength and number of units fill the next event. Review them before saving.
              </small>
              <div className="two-fields">
                <label>
                  Route
                  <input
                    value={edit.route}
                    maxLength={80}
                    placeholder="e.g. oral or nasal"
                    onChange={(e) => setEdit({ ...edit, route: e.target.value })}
                  />
                </label>
                <label>
                  Timing
                  <input
                    value={edit.schedule}
                    maxLength={300}
                    placeholder="Your reported schedule"
                    onChange={(e) => setEdit({ ...edit, schedule: e.target.value })}
                  />
                </label>
              </div>
              <label>
                Notes
                <textarea
                  rows={2}
                  maxLength={3000}
                  value={edit.notes}
                  onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
                />
              </label>
              <label>
                Source / confirmation
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={edit.sourceNote}
                  onChange={(e) => setEdit({ ...edit, sourceNote: e.target.value })}
                />
              </label>
              <button
                className={`confirm-enzyme ${edit.confirmedAt ? "confirmed" : ""}`}
                onClick={() =>
                  setEdit({ ...edit, confirmedAt: edit.confirmedAt ? null : new Date().toISOString() })
                }
              >
                {edit.confirmedAt ? <Check size={16} /> : <span className="checkbox" />} I have confirmed
                these item details
              </button>
              <small>Saving this item does not log a dose. You can archive it using Use status.</small>
              {error && (
                <div className="modal-error" role="alert">
                  {error}
                </div>
              )}
            </div>
            <footer className="modal-footer">
              <span />
              <div>
                <button className="btn secondary" onClick={() => setEdit(null)} disabled={busy}>
                  Cancel
                </button>
                <button className="btn primary" onClick={save} disabled={busy}>
                  {busy ? "Saving…" : "Save item"}
                </button>
              </div>
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
