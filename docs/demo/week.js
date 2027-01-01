// Two completely fictional weeks. Food portions and energy values are illustrative.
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
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const dates = Array.from({ length: 14 }, (_, i) => weekdays[i % 7] + ", June " + (i + 1));

const meal = (time, food, portions = 1) => ({ kind: "meal", time, food, portions });
const symptom = (time, name, severity) => ({ kind: "symptom", time, name, severity });
const bowel = (time, bristol) => ({ kind: "bowel", time, bristol });

export function sampleDays() {
  return [
    [meal("07:10", 0), meal("12:00", 4), symptom("13:10", "Bloating", 2), meal("18:20", 6)],
    [meal("08:40", 2), bowel("09:00", 4), meal("12:30", 3), meal("19:00", 7)],
    [meal("07:25", 1), meal("12:20", 5), meal("15:10", 8), symptom("16:20", "Gas", 1), meal("19:40", 6)],
    [meal("07:55", 2), meal("12:30", 4), meal("18:50", 7), symptom("20:00", "Bloating", 3)],
    [meal("08:20", 0), symptom("10:00", "Fatigue", 4), meal("13:00", 3), meal("18:00", 6)],
    [meal("09:10", 1), bowel("10:00", 3), meal("13:00", 4), meal("19:00", 6), symptom("20:30", "Heartburn", 2)],
    [meal("09:00", 0), meal("12:30", 5), meal("18:45", 7), symptom("20:00", "Bloating", 5)],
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

// One slot per journal date, including missing readings. These values are fictional.
export const readings = {
  room: ["Govee", "Room temperature", "°F", [67, 68, 70, 69, 71, 74, 73, 72, 68, 70, 72, 75, 69, 67]],
  sleep: ["WHOOP", "Sleep score", "%", [92, 84, 88, 91, 74, 79, 69, 83, 89, 80, 85, 67, 76, 90]],
  breath: ["FoodMarble", "Fermentation", "/10", [2.2, 4.6, 2.5, 3.8, 5.9, 3.2, 6.1, 3.3, 1.8, 4.7, 2.9, 5.5, 4, 2.1]],
  gut: ["Throne", "Gut score", "", [78, 72, 83, null, 67, 72, 59, 75, 85, 74, 80, 77, 84, 89]],
  weight: ["Renpho", "Weight", "kg", [71.5, 71.8, 71.4, 71.5, 72, 71.7, null, 71.4, 71.6, 71.8, 71.7, 72.1, 71.9, 71.5]],
  glucose: ["Lingo", "Mean glucose", "mg/dL", [98, 95, 91, 103, 99, 93, 106, 90, 101, 97, 105, 99, 94, 89]],
  humidity: ["Govee", "Humidity", "%", [42, 43, 46, 41, 49, 39, 38, 48, 42, 44, 48, 50, 47, 45]],
  pollen: ["Airmine", "Tree pollen", "/100", [30, 31, 59, 73, 55, 76, 47, 51, 42, 47, 51, 63, 44, 38]],
};

export const weather = [62, 64, 69, 66, 71, 77, 73, 68, 65, 67, 71, 74, 70, 64];

export function compare(x, y, lag) {
  const points = [];
  for (let i = 0; i + lag < x.length; i++) {
    if (Number.isFinite(x[i]) && Number.isFinite(y[i + lag])) {
      points.push({ x: x[i], y: y[i + lag], day: i, end: i + lag });
    }
  }
  // As in Digest's Correlations view, align dates before dropping gaps and require seven pairs.
  const n = points.length;
  if (n < 7) return { points, r: null };
  const mean = key => points.reduce((sum, p) => sum + p[key], 0) / n;
  const mx = mean("x"), my = mean("y");
  let xx = 0, xy = 0, yy = 0;
  for (const { x, y } of points) {
    xx += (x - mx) ** 2;
    yy += (y - my) ** 2;
    xy += (x - mx) * (y - my);
  }
  const varies = points.some(p => p.x !== points[0].x) && points.some(p => p.y !== points[0].y);
  const r = varies ? Math.min(1, Math.max(-1, xy / Math.sqrt(xx * yy))) : null;
  return { points, r };
}
