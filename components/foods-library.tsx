"use client";
import { Barcode } from "./barcode";
import { FoodPicture } from "@/components/food-picture";
import { useEffect, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { barcodeMatches, groupFoodProfiles, selectGroupedFood, type FoodProfile } from "@/lib/foods";
import { clientApi } from "@/lib/client-api";
import { FoodDetail } from "@/components/food-detail";
import { FoodPicker } from "@/components/food-picker";
import "@/app/food-search.css";

// Ingredients are stored as a flat list with optional links to other profiles.
// Include linked profiles without following a repeated reference indefinitely.
function matchesFood(
  food: FoodProfile,
  query: string,
  catalog: Map<string, FoodProfile>,
  seen = new Set<string>(),
): boolean {
  if (seen.has(food.id)) return false;
  seen.add(food.id);
  const text = [
    food.name,
    food.brand,
    ...(food.alias?.names ?? []),
    food.labelIngredients,
    ...food.ingredients.flatMap((i) => [i.name, i.product]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();
  return (
    barcodeMatches(food.barcode, query) ||
    text.includes(query) ||
    food.ingredients.some((i) => {
      const linked = i.foodId ? catalog.get(i.foodId) : undefined;
      return linked ? matchesFood(linked, query, catalog, seen) : false;
    })
  );
}

export function FoodsLibrary() {
  const [foods, setFoods] = useState<FoodProfile[]>([]),
    [query, setQuery] = useState(""),
    [open, setOpen] = useState<string | null>(null),
    [adding, setAdding] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  async function refresh() {
    setLoading(true);
    try {
      const data = await clientApi<{ foods: FoodProfile[] }>("/api/foods");
      setFoods(data.foods);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  const search = query.trim().toLocaleLowerCase(),
    catalog = new Map(foods.map((f) => [f.id, f]));
  const visible = groupFoodProfiles(foods)
    .filter((group) => !search || group.some((f) => matchesFood(f, search, catalog)))
    .map((group) => selectGroupedFood(group, query));
  return (
    <>
      <section className="page-heading">
        <div>
          <span className="eyebrow">YOUR REUSABLE FOOD LIBRARY</span>
          <h1>Know what’s in it.</h1>
          <p>Branded labels, generic estimates, and ingredients you can explore.</p>
        </div>
        <button className="btn primary" onClick={() => setAdding(true)}>
          <Plus size={17} /> Add food
        </button>
      </section>
      <div className="food-search" role="search" aria-label="Food library">
        <Search size={18} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search food library"
          placeholder="Food, brand, ingredient or barcode…"
        />
        {query && (
          <button
            type="button"
            className="food-search-clear"
            aria-label="Clear food search"
            onClick={() => setQuery("")}
          >
            <X size={18} />
          </button>
        )}
      </div>
      <Barcode onRead={setQuery} />
      <p className="food-results-count" role="status">
        {loading && !foods.length
          ? "Opening your food library…"
          : error && !foods.length
            ? "Food library unavailable."
            : `${visible.length} ${visible.length === 1 ? "food" : "foods"}${search ? " found" : " in your library"}`}
      </p>
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button onClick={() => void refresh()}>Retry</button>
        </div>
      )}
      <div className="food-library-grid">
        {visible.map((f) => (
          <button className="food-library-card" key={f.id} onClick={() => setOpen(f.id)}>
            <FoodPicture food={f} />
            <div>
              <span className="eyebrow">{f.kind}</span>
              <h3>{f.name}</h3>
              <p>{f.brand || "Unbranded / general reference"}</p>
              <small>
                {f.nutrition.basis === "label" ? "Label nutrition" : "Estimated / recorded nutrition"} ·{" "}
                {f.ingredients.length} ingredients
              </small>
            </div>
          </button>
        ))}
      </div>
      {!loading &&
        !error &&
        !visible.length &&
        (search ? (
          <section className="card empty">
            <Search size={24} />
            <h3>No matching foods.</h3>
            <p>Try another food, brand or ingredient name.</p>
            <button className="btn secondary" onClick={() => setQuery("")}>
              Clear search
            </button>
          </section>
        ) : (
          <section className="card empty">
            <h3>A home for your ingredients.</h3>
            <p>
              Foods are remembered as you save meals. Open an existing meal’s food details to create its
              profile, or add one here.
            </p>
          </section>
        ))}
      {adding && (
        <div className="food-overlay">
          <div className="food-detail">
            <FoodPicker
              onClose={() => setAdding(false)}
              onSelect={(f) => {
                setAdding(false);
                setOpen(f.id);
                void refresh();
              }}
            />
          </div>
        </div>
      )}
      {open && (
        <FoodDetail
          id={open}
          onClose={() => {
            setOpen(null);
            void refresh();
          }}
          onSaved={() => void refresh()}
        />
      )}
    </>
  );
}
