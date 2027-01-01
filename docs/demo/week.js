// A completely fictional week. Food portions and energy values are illustrative.
export const foods = [
  { name: "Berry yogurt bowl", ingredients: "Greek yogurt, granola, strawberries, blueberries", protein: 24, carbs: 54, fat: 12 },
  { name: "Avocado & egg toast", ingredients: "Sourdough, avocado, fried egg", protein: 17, carbs: 42, fat: 23 },
  { name: "Banana oatmeal", ingredients: "Rolled oats, banana, milk, cinnamon", protein: 14, carbs: 64, fat: 10 },
  { name: "Chickpea quinoa salad", ingredients: "Chickpeas, quinoa, cucumber, tomatoes, olive oil", protein: 21, carbs: 68, fat: 20 },
  { name: "Chicken salad sandwich", ingredients: "Whole grain bread, chicken, lettuce, yogurt", protein: 38, carbs: 55, fat: 17 },
  { name: "Tomato basil soup", ingredients: "Tomatoes, basil, cream, vegetable stock", protein: 8, carbs: 34, fat: 11 },
  { name: "Salmon & asparagus", ingredients: "Grilled salmon, asparagus, rice, lemon", protein: 44, carbs: 65, fat: 24 },
  { name: "Tomato basil spaghetti", ingredients: "Spaghetti, tomatoes, basil, olive oil", protein: 20, carbs: 90, fat: 16 },
  { name: "Apple slices", ingredients: "Red apple", protein: 0, carbs: 24, fat: 0 },
];

export const symptoms = ["Bloating", "Cramping", "Nausea", "Heartburn", "Gas", "Fatigue"];
export const dates = ["Monday, June 8", "Tuesday, June 9", "Wednesday, June 10", "Thursday, June 11",
  "Friday, June 12", "Saturday, June 13", "Sunday, June 14"];

const meal = (time, food, portions = 1) => ({ kind: "meal", time, food, portions });
const symptom = (time, name, severity) => ({ kind: "symptom", time, name, severity });
const bowel = (time, bristol) => ({ kind: "bowel", time, bristol });

export function sampleWeek() {
  return [
    [meal("07:15", 2), bowel("09:00", 3), meal("12:20", 4), symptom("14:15", "Bloating", 4), meal("16:00", 8), meal("19:30", 6)],
    [meal("08:00", 1), meal("12:10", 5, 1.5), symptom("13:45", "Heartburn", 2), meal("15:00", 8), meal("18:00", 7, 1.5)],
    [meal("08:15", 0), symptom("10:30", "Bloating", 3), meal("12:45", 3), bowel("14:10", 4), meal("16:00", 8), meal("19:15", 6)],
    [meal("07:45", 2), bowel("08:25", 4), meal("11:50", 3, 1.5), meal("15:15", 8), meal("18:40", 7)],
    [meal("08:00", 0), meal("12:30", 4), symptom("13:50", "Cramping", 5), meal("17:00", 5), meal("19:00", 7), symptom("21:20", "Bloating", 2)],
    [meal("09:30", 1, 1.5), bowel("10:15", 3), meal("13:20", 5), meal("15:10", 0), meal("19:30", 6), symptom("21:00", "Bloating", 2)],
    [meal("08:30", 2), meal("12:15", 4), meal("16:15", 8), symptom("17:30", "Gas", 1), meal("19:00", 3, 1.5)],
  ];
}

export const macros = ["protein", "carbs", "fat"];

export function nutrition(entries) {
  const totals = { protein: 0, carbs: 0, fat: 0 };
  for (const entry of entries) {
    if (entry.kind !== "meal") continue;
    for (const key of macros) totals[key] += foods[entry.food][key] * entry.portions;
  }
  return { ...totals, kcal: 4 * (totals.protein + totals.carbs) + 9 * totals.fat };
}

export function weekValues(week, metric) {
  return week.map((day) => {
    if (metric === "severity") {
      const ratings = day.filter(entry => entry.kind === "symptom").map(entry => entry.severity);
      return ratings.length ? Math.max(...ratings) : null;
    }
    return day.some(entry => entry.kind === "meal") ? nutrition(day)[metric] : null;
  });
}
