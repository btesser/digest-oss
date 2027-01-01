import { randomUUID } from "node:crypto";
import { airBatch, importAir } from "../lib/air.mts";
import { sqlite } from "../db/sqlite.mts";

type Capability = { instance: string; state?: { value: unknown; unit?: string } };
type Sensor = { device: string; sku: string; capabilities: Capability[] };
const fahrenheit = new Set(
  "H5179 H5310 H5105 H5108 H5109 H5110 H5111 H5053 H5171 H5103 HS5108 HS5106 H5106 H5140 H5072 H5075 H5100 H5220 H5102 H5107 H5074".split(
    " ",
  ),
);

export function sample(sku: string, capabilities: Capability[], ms = Date.now()) {
  const states = new Map(capabilities.map((c) => [c.instance, c.state]));
  const temp = states.get("sensorTemperature");
  const unit = temp?.unit?.toLowerCase();
  const value = temp?.value;
  if (!["1", "true"].includes(String(states.get("online")?.value))) throw new Error("Offline sensor");
  if (typeof value !== "number") throw new Error("No temperature");
  const celsius = ["c", "°c", "celsius"].includes(unit ?? "");
  if (!celsius && !(unit ? ["f", "°f", "fahrenheit"].includes(unit) : fahrenheit.has(sku)))
    throw new Error("Unknown temperature unit");
  return airBatch.parse({
    readings: [
      {
        ms,
        source: "govee",
        room_temperature: celsius ? Math.round((value * 1.8 + 32) * 100) / 100 : value,
        relative_humidity: states.get("sensorHumidity")?.value,
      },
    ],
  });
}

async function request(path: string, payload?: { device: string; sku: string }) {
  const response = await fetch("https://openapi.api.govee.com/router/api/v1/" + path, {
    method: payload ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: { "Govee-API-Key": process.env.DIGEST_GOVEE_KEY ?? "", "Content-Type": "application/json" },
    body: payload ? JSON.stringify({ requestId: randomUUID(), payload }) : undefined,
  });
  if (!response.ok) throw new Error("Govee request failed");
  const data = await response.json();
  if (data.code !== 200) throw new Error("Govee data unavailable");
  return data;
}

if (import.meta.main) {
  const owner = process.env.DIGEST_OWNER_ID;
  if (!owner || !process.env.DIGEST_GOVEE_KEY) throw new Error("Missing Govee configuration");
  const listing = await request("user/devices");
  const candidates = listing.data.filter(
    (d: Sensor) =>
      /^H(S)?5/.test(d.sku) &&
      ["sensorHumidity", "sensorTemperature"].every((name) =>
        d.capabilities.some((c) => c.instance === name),
      ),
  );
  if (candidates.length !== 1) throw new Error("Expected exactly one supported thermometer");
  const { sku, device } = candidates[0];
  const response = await request("device/state", { sku, device });
  importAir(sqlite(), owner, sample(sku, response.payload.capabilities));
}
