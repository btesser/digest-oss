"use client";
import { useState } from "react";
import { clientApi } from "@/lib/client-api";
import { preparePhoto } from "@/lib/client-photo";
import { digestPath } from "@/lib/digest-path";
import { SaveButton, type StrategyProps } from "./strategy-shared";

type Photo = StrategyProps["strategy"]["photos"][number];
export function ProgressPhotos({ strategy, save, today, end }: StrategyProps) {
  const [day, setDay] = useState(end),
    [view, choose] = useState<Photo["view"]>("Front");
  const [file, setFile] = useState<File>();
  const [left, setLeft] = useState(""),
    [right, setRight] = useState("");
  const [show, reveal] = useState(false);
  const photos = strategy.photos.filter((p) => p.view === view).sort((a, b) => a.day.localeCompare(b.day));
  async function add() {
    if (!file) return;
    const form = new FormData();
    form.append("photo", await preparePhoto(file));
    const { id } = await clientApi<{ id: string }>("/api/photos", { method: "POST", body: form });
    try {
      await save({ ...strategy, photos: [...strategy.photos, { day, view, id }] });
    } catch (error) {
      // The server refuses to delete a photo if a timed-out save actually succeeded.
      await clientApi("/api/photos/" + id, { method: "DELETE" }).catch(() => {});
      throw error;
    }
    setFile(undefined);
    setRight(id);
  }
  async function remove(id: string) {
    if (!window.confirm("Remove this progress photo and delete it if it has no other journal links?"))
      return;
    await save({ ...strategy, photos: strategy.photos.filter((p) => p.id !== id) });
    await clientApi("/api/photos/" + id, { method: "DELETE" });
  }
  return (
    <section className="nd-panel st-photos">
      <div className="nd-row">
        <h2>Progress photos</h2>
        <button
          className="btn secondary"
          onClick={() => {
            reveal(!show);
            setFile(undefined);
          }}
        >
          {show ? "Hide photos" : "Open photos"} · {strategy.photos.length}
        </button>
      </div>
      {show && (
        <>
          <div className="st-fields">
            <label>
              View
              <select value={view} onChange={(e) => choose(e.target.value as Photo["view"])}>
                {["Front", "Side", "Back", "Other"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Photo date
              <input
                type="date"
                max={today}
                min="2020-04-01"
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            </label>
            <label>
              Choose photo
              <input
                key={file ? "selected" : "empty"}
                type="file"
                accept="image/*"
                onChange={(e) => setFile(e.target.files?.[0])}
              />
            </label>
          </div>
          <div className="st-actions">
            <SaveButton disabled={!file || !day || day > today || day < "2020-04-01"} save={add}>
              Save private photo
            </SaveButton>
            <p>{file?.name}</p>
          </div>
          <p>Photos stay in your private journal. Choose two dates from the same view to compare.</p>
          <div className="st-photo-grid">
            {photos.slice(0, 2).map((_, i) => {
              const selected =
                photos.find((p) => p.id === (i ? right : left)) ?? (i ? photos.at(-1)! : photos[0]);
              return (
                <figure key={i}>
                  <select
                    aria-label={i ? "Second photo" : "First photo"}
                    value={selected.id}
                    onChange={(e) => (i ? setRight : setLeft)(e.target.value)}
                  >
                    {photos.map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.day}
                      </option>
                    ))}
                  </select>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={digestPath("/api/photos/" + selected.id)}
                    alt={view + " progress on " + selected.day}
                  />
                  <SaveButton secondary save={() => remove(selected.id)}>
                    Remove photo
                  </SaveButton>
                </figure>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
