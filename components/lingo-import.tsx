"use client";
import { useState } from "react";
import { Activity, ArrowRight, Upload } from "lucide-react";
import { dateKey } from "@/lib/journal";
import { clientApi } from "@/lib/client-api";
import { parseLingo, type LingoPreview } from "@/lib/lingo-csv.mts";

export type LingoStatus = { date: string; value: number; source: string } | null;
const format = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
});

export function LingoImport({
  latest,
  refresh,
  openDay,
}: {
  latest: LingoStatus;
  refresh: () => Promise<void>;
  openDay: (day: string) => void;
}) {
  const [file, setFile] = useState<File>();
  const [order, setOrder] = useState<"MDY" | "DMY">("MDY");
  const [zone, setZone] = useState<"journal" | "UTC">("journal");
  const [preview, setPreview] = useState<LingoPreview>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function read(input: File, dateOrder = order, tz = zone) {
    setFile(input);
    setBusy(true);
    setPreview(undefined);
    setMessage("");
    try {
      if (input.size > 32 * 1024 * 1024) throw new Error("Choose an export of 32 MB or less.");
      setPreview(parseLingo(await input.text(), dateOrder, tz));
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!preview) return;
    setBusy(true);
    const rows = preview.readings;
    let sent = 0,
      changed = 0;
    try {
      while (sent < rows.length) {
        const batch = rows.slice(sent, sent + 5000);
        setMessage(`Importing ${sent.toLocaleString()} of ${rows.length.toLocaleString()}…`);
        const result = await clientApi<{ accepted: number; changed: number }>("/api/lingo", {
          method: "POST",
          body: JSON.stringify(batch),
        });
        if (result.accepted !== batch.length) throw new Error("Incomplete response.");
        sent += result.accepted;
        changed += result.changed;
      }
      setMessage(
        `${changed.toLocaleString()} new or updated · ${(sent - changed).toLocaleString()} already saved`,
      );
      setPreview(undefined);
      setFile(undefined);
    } catch (e) {
      setMessage(`${sent} confirmed. ${(e as Error).message} You can safely retry this file.`);
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  return (
    <section className="card connection lingo-import">
      <div className="section-head">
        <span className="icon-tile sage">
          <Activity size={23} />
        </span>
        <span className="status-badge">CSV import</span>
      </div>
      <h2>Lingo glucose</h2>
      {latest && (
        <button className="text-btn" onClick={() => openDay(dateKey(latest.date))}>
          {latest.source === "apple_health" ? "Apple Health · " : ""}
          {latest.value} mg/dL · {format.format(new Date(latest.date))} <ArrowRight size={14} />
        </button>
      )}
      <p>
        In Lingo, open You → Profile → Export your glucose data. Save the CSV, then choose it here. Repeat
        imports update matching times.
      </p>
      <div className="lingo-actions">
        <label className="btn secondary">
          <Upload size={15} /> Choose CSV
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void read(f);
            }}
          />
        </label>
        {file && (
          <>
            <label>
              Date order{" "}
              <select
                disabled={busy}
                value={order}
                onChange={(e) => {
                  const v = e.target.value === "MDY" ? "MDY" : "DMY";
                  setOrder(v);
                  void read(file, v);
                }}
              >
                <option value="MDY">Month first</option>
                <option value="DMY">Day first</option>
              </select>
            </label>
            <label>
              Times without offsets{" "}
              <select
                disabled={busy}
                value={zone}
                onChange={(e) => {
                  const v = e.target.value === "UTC" ? "UTC" : "journal";
                  setZone(v);
                  void read(file, order, v);
                }}
              >
                <option value="journal">journal</option>
                <option value="UTC">UTC</option>
              </select>
            </label>
          </>
        )}
      </div>
      {preview && (
        <div className="lingo-preview">
          <strong>
            {preview.readings.length.toLocaleString()} readings · {preview.unit}
            {preview.unit === "mmol/L" ? " → mg/dL" : ""}
          </strong>
          <p>
            {format.format(preview.readings[0][0])} – {format.format(preview.readings.at(-1)![0])}
          </p>
          <p>
            {preview.skipped} missing or out of range · {preview.duplicates} duplicates ·{" "}
            {preview.ambiguous} ambiguous times skipped
          </p>
          <button disabled={busy} className="btn primary" onClick={save}>
            Import readings
          </button>
        </div>
      )}
      <div role="status" className="lingo-message">
        {message}
      </div>
    </section>
  );
}
