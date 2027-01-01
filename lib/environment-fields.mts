// Display names are safe for the client. Neighborhood configuration stays server-side.
export const fields = {
  temperature_2m: ["Temperature", "°F"],
  relative_humidity_2m: ["Humidity", "%"],
  dew_point_2m: ["Dew point", "°F"],
  apparent_temperature: ["Feels like", "°F"],
  pressure_msl: ["Sea-level pressure", "hPa"],
  cloud_cover: ["Cloud cover", "%"],
  shortwave_radiation: ["Solar radiation", "W/m²"],
  sunshine_duration: ["Sunshine", "s"],
  is_day: ["Daylight", ""],
  uv_index: ["UV index", ""],
  wind_speed_10m: ["Wind", "mph"],
  wind_gusts_10m: ["Gusts", "mph"],
  wind_direction_10m: ["Wind direction", "°"],
  precipitation: ["Precipitation", "in"],
  weather_code: ["Weather", "WMO"],
  us_aqi: ["US AQI", ""],
  pm2_5: ["PM2.5", "µg/m³"],
  pm10: ["PM10", "µg/m³"],
  ozone: ["Ozone", "µg/m³"],
  nitrogen_dioxide: ["NO₂", "µg/m³"],
  sulphur_dioxide: ["SO₂", "µg/m³"],
  carbon_monoxide: ["CO", "µg/m³"],
} as const;
export type Field = keyof typeof fields;
export const fieldKeys = Object.keys(fields) as Field[];
export const feelings = {
  energy: "Energy",
  mood: "Mood",
  wellbeing: "Overall well-being",
  brain_fog: "Brain fog",
  headache: "Headache",
  congestion: "Congestion",
  nausea: "Nausea",
} as const;
export type Feeling = keyof typeof feelings;
export const feelingKeys = Object.keys(feelings) as Feeling[];
export type Ratings = Partial<Record<Feeling, number>>;
export type Slot = "morning" | "evening";
export const lags = [1, 3, 6, 12, 24] as const;
