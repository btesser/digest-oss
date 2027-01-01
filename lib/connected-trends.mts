import { customSeries } from "./custom-series.mts";

export type Measure = { source: string; date: string; metric: string; unit: string; value: string };
export type GlucoseDay = { day: string; samples: number; mean: number; low: number; high: number };
export type GlucoseWindow = { daily: GlucoseDay[]; readings?: [string, number][] };
export type TrendRow = { day: string; [key: string]: number | string | null };
// Stable keys and units shared by the trend chart, correlations and daily export.
export const whoopMetrics = [
  ["sleep_duration", "Sleep duration", "hr", "Sleep"],
  ["sleep_performance", "Sleep score · WHOOP performance", "%", "Sleep"],
  ["sleep_consistency", "Sleep consistency", "%", "Sleep"],
  ["time_in_bed", "Time in bed", "min", "Sleep"],
  ["sleep_need", "Sleep need", "min", "Sleep"],
  ["sleep_debt", "Sleep debt", "min", "Sleep"],
  ["sleep_need_met", "Sleep need met", "%", "Sleep"],
  ["sleep_awake", "Awake during sleep", "min", "Sleep"],
  ["sleep_light", "Light sleep", "min", "Sleep"],
  ["sleep_deep", "Deep sleep", "min", "Sleep"],
  ["sleep_rem", "REM sleep", "min", "Sleep"],
  ["restorative_sleep", "Restorative sleep", "min", "Sleep"],
  ["sleep_cycles", "Sleep cycles", "count", "Sleep"],
  ["nap_minutes", "Nap duration", "min", "Sleep"],
  ["sleep_baseline", "Baseline sleep need", "min", "Sleep"],
  ["sleep_strain_need", "Sleep need from strain", "min", "Sleep"],
  ["sleep_debt_need", "Sleep need from debt", "min", "Sleep"],
  ["sleep_nap_credit", "Nap credit", "min", "Sleep"],
  ["sleep_untracked", "Unrecorded time in bed", "min", "Sleep"],
  ["sleep_disturbances", "Sleep disturbances", "count", "Sleep"],
  ["sleep_hr_avg", "Average sleeping HR", "bpm", "Sleep"],
  ["sleep_hr_min", "Minimum sleeping HR", "bpm", "Sleep"],
  ["stress_during_sleep", "High stress during sleep", "min", "Sleep"],
  ["recovery", "Recovery", "%", "WHOOP · Recovery"],
  ["hrv", "HRV · heart rate variability", "ms", "WHOOP · Recovery"],
  ["resting_heart_rate", "Resting heart rate", "bpm", "WHOOP · Recovery"],
  ["spo2", "SpO₂ · blood oxygen", "%", "WHOOP · Recovery"],
  ["respiratory_rate", "Respiratory rate", "breaths/min", "WHOOP · Recovery"],
  ["skin_temperature", "Skin temperature", "°C", "WHOOP · Recovery"],
  ["stress", "High stress", "min", "WHOOP · Recovery"],
  ["stress_during_non_strain", "High stress outside activity", "min", "WHOOP · Recovery"],
  ["vo2_max", "VO₂ max", "mL/kg/min", "WHOOP · Fitness"],
  ["strain", "Strain", "score", "WHOOP · Fitness"],
  ["average_hr", "Average heart rate", "bpm", "WHOOP · Fitness"],
  ["max_hr", "Maximum heart rate", "bpm", "WHOOP · Fitness"],
  ["whoop_steps", "WHOOP steps", "steps", "WHOOP · Fitness"],
  ["energy_burned", "Energy burned", "kcal", "WHOOP · Fitness"],
  ["hr_zones_1_3", "HR zones 1–3", "min", "WHOOP · Fitness"],
  ["hr_zones_4_5", "HR zones 4–5", "min", "WHOOP · Fitness"],
  ["strength_activity_time", "Strength training", "min", "WHOOP · Fitness"],
  ["whoop_weight", "WHOOP weight", "kg", "WHOOP · Fitness"],
  ["whoop_body_fat", "WHOOP body fat", "%", "WHOOP · Fitness"],
] as const;
export const series = [
  ["apple_health", "time_in_daylight", "Time in daylight", "min"],
  ["apple_health", "environmental_audio_exposure", "Environmental sound", "dBA"],
  ["pollen_monitor_city", "city_tree_pollen", "City trees", "grains/m³"],
  ["pollen_monitor_city", "city_grass_pollen", "City grass", "grains/m³"],
  ["pollen_monitor_city", "city_weed_pollen", "City weeds", "grains/m³"],
  ["airmine", "tree_peak", "Tree pollen", "forecast /100"],
  ["airmine", "grass_peak", "Grass pollen", "forecast /100"],
  ["airmine", "weed_peak", "Weed pollen", "forecast /100"],
  ["airmine", "mold_peak", "Outdoor mold", "forecast /100"],
  ["govee", "room_temperature", "Room temperature", "°F"],
  ["govee", "relative_humidity", "Relative humidity", "%"],
  ["govee", "battery", "Battery", "%"],
  ["levoit", "pm25", "PM2.5", "µg/m³"],
  ["levoit", "fan_speed", "Fan speed", "level"],
  ["levoit", "runtime_minutes", "Daily runtime", "min"],
  ["levoit", "filter_life", "Filter life", "%"],
  ["levoit", "purifier_power", "Samples with purifier on", "%"],
  ...whoopMetrics.map(([key, label, unit]) => ["totem_whoop", key, label, unit] as const),
  ["renpho", "weight", "Weight", "kg"],
  ["renpho", "body_fat_percentage", "Body fat", "%"],
  ["renpho", "lean_body_mass", "Lean mass", "kg"],
  ["renpho", "body_mass_index", "BMI", "unitless"],
  ["foodmarble", "fermentation_score", "Fermentation", "score (0-10)"],
  ...customSeries,
] as const;

export function trendRows(metrics: Measure[], dates: string[], glucose: GlucoseDay[]) {
  const wanted = new Set(dates);
  const values = new Map<string, number[]>();
  const units = new Map<string, string>(series.map(([source, key, , unit]) => [source + ":" + key, unit]));
  for (const key of ["hydrogen_ppm", "methane_ppm"]) units.set("foodmarble:" + key, "ppm");
  const journalFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const legacyStrain = new Map<string, number[]>();
  for (const m of metrics) {
    const alias =
      m.source === "totem_whoop" && m.metric === "day_strain" && m.unit === "WHOOP strain (0–21)";
    if (
      (!alias && units.get(m.source + ":" + m.metric) !== m.unit) ||
      !m.value.trim() ||
      !Number.isFinite(Number(m.value))
    )
      continue;
    if (!Number.isFinite(Date.parse(m.date))) continue;
    const day = m.date.length === 10 ? m.date : journalFormatter.format(new Date(m.date));
    if (!wanted.has(day)) continue;
    const key = day + ":" + (alias ? "strain" : m.metric);
    const group = alias ? legacyStrain : values;
    if (!group.has(key)) group.set(key, []);
    group.get(key)!.push(Number(m.value));
  }
  for (const [key, readings] of legacyStrain) if (!values.has(key)) values.set(key, readings);
  const byDay = new Map(glucose.map((d) => [d.day, d]));
  return dates.map((day) => {
    const row: TrendRow = { day, glucose: byDay.get(day)?.mean ?? null };
    for (const name of units.keys()) {
      const metric = name.split(":")[1];
      const v = values.get(day + ":" + metric);
      row[metric] = v ? Number((v.reduce((sum, x) => sum + x, 0) / v.length).toFixed(2)) : null;
    }
    return row;
  });
}
