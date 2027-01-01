"use client";
import { Barcode } from "./barcode";
import { FoodPicture } from "@/components/food-picture";
import { useEffect, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import {
  barcodeMatches,
  type FoodProfile,
  blankFood,
  groupFoodProfiles,
  selectGroupedFood,
} from "@/lib/foods";
import { clientApi } from "@/lib/client-api";
export function FoodPicker({
  onSelect,
  onClose,
  exclude = [],
}: {
  onSelect: (food: FoodProfile) => void;
  onClose: () => void;
  exclude?: string[];
}) {
  const [foods, setFoods] = useState<FoodProfile[]>([]),
    [query, setQuery] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [kind, setKind] = useState<"generic" | "branded" | "recipe">("generic"),
    [brand, setBrand] = useState("");
  useEffect(() => {
    clientApi<{ foods: FoodProfile[] }>("/api/foods")
      .then((d) => setFoods(d.foods))
      .catch((e) => setError(e.message));
  }, []);
  async function create() {
    if (!query.trim()) return;
    setBusy(true);
    try {
      const food = { ...blankFood(crypto.randomUUID(), query.trim()), kind, brand };
      const r = await clientApi<{ food: FoodProfile }>("/api/foods", {
        method: "POST",
        body: JSON.stringify({ food }),
      });
      onSelect(r.food);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const shown = groupFoodProfiles(foods)
    .filter(
      (group) =>
        !group.some((f) => exclude.includes(f.id)) &&
        group.some(
          (f) =>
            barcodeMatches(f.barcode, query.trim()) ||
            f.alias?.names.some((n) => n.toLowerCase().includes(query.toLowerCase())) ||
            `${f.name} ${f.brand}`.toLowerCase().includes(query.toLowerCase()),
        ),
    )
    .map((group) => selectGroupedFood(group, query));
  return (
    <section className="food-picker-panel" aria-label="Choose ingredient">
      <div className="section-head">
        <h3>Choose a food or ingredient</h3>
        <button className="icon-btn" aria-label="Close food picker" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <label className="food-search">
        <Search size={17} />
        <input
          aria-label="Search foods and ingredients"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name, brand or saved barcode…"
        />
      </label>
      <Barcode onRead={setQuery} />
      <div className="food-tile-grid">
        {shown.map((f) => (
          <button className="food-tile" key={f.id} onClick={() => onSelect(f)}>
            <FoodPicture food={f} />
            <strong>{f.name}</strong>
            <small>{f.brand || "Generic estimate"}</small>
          </button>
        ))}
      </div>
      {!shown.length && (
        <p className="muted">
          {query
            ? "No matching saved profile."
            : "Saved foods appear here as you log meals. Create your first ingredient below."}
        </p>
      )}
      <div className="food-create">
        <h4>Add a food profile</h4>
        <label>
          Food name
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={180}
            placeholder="e.g. barbecue sauce"
          />
        </label>
        <div className="two-fields">
          <label>
            Type
            <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="generic">Unbranded food</option>
              <option value="branded">Branded product</option>
              <option value="recipe">Recipe / mixed dish</option>
            </select>
          </label>
          {kind === "branded" && (
            <label>
              Brand / exact product
              <input value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={200} />
            </label>
          )}
        </div>
        <button
          className="btn secondary"
          disabled={!query.trim() || busy || (kind === "branded" && !brand.trim())}
          onClick={create}
        >
          <Plus size={16} />
          {busy ? "Creating…" : "Create & select"}
        </button>
        <small>
          Generic nutrition can be estimated in its detail page. Branded label facts stay unknown until
          supplied.
        </small>
      </div>
      {error && (
        <div role="alert" className="modal-error">
          {error}
        </div>
      )}
    </section>
  );
}
