import { importSymptoms, symptomBatch } from "@/lib/foodmarble-symptoms.mts";
import { careFeed, careLease, careRequest, leaseRequest } from "@/lib/foodmarble-care.mts";
import { feedRequest, journalFeed } from "@/lib/foodmarble-feed.mts";
import { planRequest, sharedMealPlan } from "@/lib/foodmarble-plan.mts";
import { dataDirectory, sqlite } from "@/db/sqlite.mts";
import { foodMarbleAuthorized } from "@/lib/vps-auth.mts";
import { breathBatch, importBreaths } from "@/lib/foodmarble.mts";

function reply(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const owner = process.env.DIGEST_OWNER_ID;
  if (!owner || !foodMarbleAuthorized(request.headers.get("authorization"))) {
    return reply({ error: "Unauthorized" }, 401);
  }
  if (
    request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    Number(request.headers.get("content-length") ?? Infinity) > 128 * 1024
  ) {
    return reply({ error: "Expected a bounded JSON batch" }, 400);
  }
  const payload = await request.json().catch(() => null);
  const inbound = symptomBatch.safeParse(payload);
  if (inbound.success) {
    try {
      return reply(importSymptoms(sqlite(), owner, inbound.data));
    } catch {
      return reply({ error: "Symptom import failed" }, 500);
    }
  }
  const plan = planRequest.safeParse(payload);
  if (plan.success) {
    const start = process.env.DIGEST_FOODMARBLE_FROM;
    if (!start) return reply({ error: "Outbound sync disabled" }, 403);
    try {
      return reply(sharedMealPlan(sqlite(), owner, start, dataDirectory(), plan.data));
    } catch {
      return reply({ error: "Meal plan unavailable" }, 409);
    }
  }
  const lease = leaseRequest.safeParse(payload);
  if (lease.success) {
    if (!process.env.DIGEST_FOODMARBLE_FROM) return reply({ error: "Outbound sync disabled" }, 403);
    try {
      return reply(careLease(sqlite(), owner, lease.data));
    } catch {
      return reply({ error: "Sync lease unavailable" }, 500);
    }
  }
  const care = careRequest.safeParse(payload);
  if (care.success) {
    const start = process.env.DIGEST_FOODMARBLE_FROM;
    if (!start) return reply({ error: "Outbound sync disabled" }, 403);
    try {
      return reply(careFeed(sqlite(), owner, start, care.data.careAfter));
    } catch {
      return reply({ error: "Stool and medication feed unavailable" }, 500);
    }
  }
  const feed = feedRequest.safeParse(payload);
  if (feed.success) {
    const start = process.env.DIGEST_FOODMARBLE_FROM;
    if (!start) return reply({ error: "Outbound sync disabled" }, 403);
    try {
      return reply(journalFeed(sqlite(), owner, start, feed.data.journalAfter));
    } catch {
      return reply({ error: "FoodMarble feed unavailable" }, 500);
    }
  }
  const batch = breathBatch.safeParse(payload);
  if (!batch.success) return reply({ error: "Invalid FoodMarble readings" }, 400);
  if (!batch.data.readings.length) return reply({ accepted: 0, changed: 0 });
  try {
    return reply(importBreaths(sqlite(), owner, batch.data));
  } catch {
    return reply({ error: "FoodMarble import failed" }, 500);
  }
}
