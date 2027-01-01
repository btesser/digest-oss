import { environmentSource, environmentDays, checkSource } from "@/lib/environment.mts";
import { fields } from "@/lib/environment-fields.mts";
import { cityDays, citySource, cityUnit } from "@/lib/pollen-history.mts";
import {
  forecasts,
  forecastSource,
  forecastLocation,
  forecastUrl,
  forecastUnit,
} from "@/lib/allergens.mts";
import { sleepNights } from "@/lib/sleep-air.mts";
import { airDays } from "@/lib/air.mts";
import { importMeasurements } from "@/lib/import-measurements.mts";
import { glucoseWindow } from "@/lib/lingo-store.mts";
import { measurementBounds } from "@/lib/measurement-window.mts";
import { sqlite } from "@/db/sqlite.mts";
import { throneInsights } from "@/lib/throne-store.mts";
import { mcpAuthorized } from "@/lib/vps-auth.mts";
import { loggingStatus } from "@/lib/logging-status";
import { mealInput } from "@/lib/meal";
import { reviewSchema } from "@/lib/review";
import { listFoods, readFood, saveFood } from "@/lib/food-server";
import { applyInterpretation } from "@/lib/interpretation";
import { dailyNutrition } from "@/lib/daily-nutrition";
import { nutrientDefinitions } from "@/lib/nutrients";
import { getDb } from "@/db";
import { whoopMetrics } from "@/lib/connected-trends.mts";
import { entries, measurements, photos, reports } from "@/db/schema";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod/v3";
import { bucket, HttpError, json, owner, parseEntry, saveEntry, entryTimeOrder } from "@/lib/server";
import { listSubstances, saveSubstance } from "@/lib/substance-server";
import { normalizeMeal } from "@/lib/meal";
import { stoolColors, entryInput } from "@/lib/journal";
import { storePhoto } from "@/lib/photo-server";
export const dynamic = "force-dynamic";
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
// Reuse the full meal schema at the tool boundary, with optional saved references.
const chatMealSchema = structuredClone((reviewSchema.properties as Record<string, any>).meal);
const chatComponent = chatMealSchema.anyOf[0].properties.components.items;
chatComponent.properties.foodId = { type: "string", format: "uuid" };
chatComponent.properties.macro_sources = {
  type: "object",
  additionalProperties: {
    type: "string",
    enum: ["label", "user_confirmed", "photo_estimate", "recipe_estimate", "previous_meal"],
  },
};
chatComponent.properties.ingredients.items.properties.foodId = { type: "string", format: "uuid" };
const tools = [
  {
    name: "digest_list_foods",
    description:
      "Read reusable private food and branded ingredient profiles, including serving references, label ingredients, nutrition estimates and child food IDs. Saved profiles are static references, not eaten portions.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "digest_get_food",
    description: "Read one private food profile for nested ingredient detail or an explicit correction.",
    inputSchema: {
      type: "object",
      properties: { food_id: { type: "string", format: "uuid" } },
      required: ["food_id"],
      additionalProperties: false,
    },
  },
  {
    name: "digest_upsert_food",
    description:
      "Save an explicitly requested food profile correction. Read the current profile and digest_logging_schema first. Preserve static label facts; label estimates remain estimates. This does not rewrite historical meals.",
    inputSchema: {
      type: "object",
      properties: {
        food: { type: "object", additionalProperties: true },
        expected_updated_at: { type: "string" },
      },
      required: ["food"],
      additionalProperties: false,
    },
  },
  {
    name: "digest_get_entry",
    description:
      "Read one private entry by exact UUID, including all confirmed fields and AI suggestions. Use before updates and to verify writes.",
    inputSchema: {
      type: "object",
      properties: { entry_id: { type: "string", format: "uuid" } },
      required: ["entry_id"],
      additionalProperties: false,
    },
  },
  {
    name: "digest_log_entry",
    description:
      "Save a user-requested meal, stool, symptom, medicine, supplement, peptide or cannabis event from ChatGPT. Retain evidence and unknowns. Never turn a purchase, routine, discussion or plan into a taken dose. Explicit offset datetime required. Same UUID with operation=create returns the existing entry without modifying it; update requires prior read and explicit correction intent. Meal logging requires details.meal with full components, quantities, macros and supported micronutrients. A food-name list is incomplete. Analyze using this ChatGPT conversation, not a paid app AI call. Attach all supplied photos; read back and inspect loggingStatus before reporting completion. Unknown fields are rejected; use digest_logging_schema. No doses inferred or recommended.",
    inputSchema: {
      type: "object",
      properties: {
        expected_photo_count: {
          type: "integer",
          minimum: 0,
          maximum: 13,
          description:
            "Number of user photos supplied for this entry; saving rejects fewer attached IDs. Upload actual photos first.",
        },
        operation: { type: "string", enum: ["create", "update"] },
        source_text: { type: "string", maxLength: 3000 },
        remember_defaults: {
          type: "boolean",
          description:
            "Save this entry’s strength/count/dilution as the substance’s quick default; defaults true for new structured medicine events, false for updates.",
        },
        entry: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            kind: { type: "string", enum: ["meal", "stool", "symptom", "medication"] },
            title: { type: "string", maxLength: 180 },
            occurredAt: { type: "string", description: "ISO datetime with timezone offset or Z" },
            photoId: { type: ["string", "null"] },
            notes: { type: "string", maxLength: 5000 },
            details: { type: "object", additionalProperties: true },
          },
          required: ["id", "kind", "title", "occurredAt", "details"],
          additionalProperties: false,
        },
      },
      required: ["operation", "source_text", "entry"],
      additionalProperties: false,
    },
  },
  {
    name: "digest_logging_schema",
    description:
      "Read the exact supported entry detail field types, values and rules before writing from ChatGPT.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "digest_list_substances",
    description:
      "Read saved medicines, supplements, peptides and other substances, with provenance, status and usual recorded amounts. A saved item or usual amount is not evidence of a taken dose.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "digest_upsert_substance",
    description:
      "Create or update a saved medicine, supplement, peptide or other item when requested. Use existing UUID after listing to prevent duplicates. Current use, schedule and dose require user evidence; purchases and discussions stay distinct. This updates the saved list only, not dose events. Read digest_logging_schema for fields.",
    inputSchema: {
      type: "object",
      properties: {
        item: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            name: { type: "string" },
            category: { type: "string", enum: ["medicine", "supplement", "peptide", "cannabis", "other"] },
            status: {
              type: "string",
              enum: [
                "current",
                "as_needed",
                "historical",
                "purchased",
                "discussed",
                "unconfirmed",
                "archived",
              ],
            },
            formulation: { type: "string" },
            usualDose: { type: "string" },
            route: { type: "string" },
            schedule: { type: "string" },
            notes: { type: "string" },
            sourceNote: { type: "string" },
            dosePreset: {
              type: "object",
              additionalProperties: true,
              description: "Same fields as doseRecord from digest_logging_schema.",
            },
            nutrientProfile: {
              type: "object",
              additionalProperties: true,
              description:
                "{unitName, nutrients:[{nutrient,amount:{value,low,high},unit,form,basis,notes}]}; see digest_logging_schema.",
            },
            confirmedAt: { type: ["string", "null"] },
          },
          required: ["id", "name", "category", "status"],
          additionalProperties: false,
        },
      },
      required: ["item"],
      additionalProperties: false,
    },
  },
  {
    name: "digest_attach_photo",
    description:
      "Upload an actual user-provided JPEG/PNG/WebP photo to the private journal. Supply image bytes as plain base64 (no data-URL prefix) and a stable photo UUID for idempotent retry. Max 3.5 MB decoded. Never substitute generated images. Save returned ID in photoId or details.referencePhotoIds. If attachment bytes are unavailable, log text and disclose that no image was attached.",
    inputSchema: {
      type: "object",
      properties: {
        photo_id: { type: "string", format: "uuid" },
        image_base64: { type: "string", maxLength: 4700000 },
      },
      required: ["photo_id", "image_base64"],
      additionalProperties: false,
    },
  },

  {
    name: "digest_read_journal",
    description:
      "Read the owner's private food, enzymes, stool, symptoms, and medication journal, existing reports, outdoor weather, air quality, well-being check-ins, pollen and mold forecasts, and imported measurements. sleepNights matches WHOOP sleep intervals by wake date to temperature (°F), relative humidity (%), PM2.5 (µg/m³), fan level, and percent of live purifier samples on. Each air metric includes sample count and approximate coverage percent. Exclude coverage below 75% from comparisons. Govee and Levoit daily means, ranges and sample counts are in indoorAirDaily. Purifier power is percent of samples on. Lingo sensor glucose includes daily summaries plus timestamped values for single-day requests. journal dates. Report missing data honestly; never attribute a bowel movement solely to the most recent meal. Enzyme counts are recorded use, not dosing recommendations.",
    inputSchema: {
      type: "object",
      properties: {
        start_date: { type: "string", description: "YYYY-MM-DD inclusive" },
        end_date: { type: "string", description: "YYYY-MM-DD inclusive" },
      },
      required: ["start_date", "end_date"],
      additionalProperties: false,
    },
  },
  {
    name: "digest_read_photo",
    description:
      "Read one original private journal photo for visual review. Color, Bristol, blood, oiliness and apparent floating observations are uncertain visual suggestions. Cannot rule out blood, establish hemorrhoids as a cause, or determine malabsorption. Do not diagnose.",
    inputSchema: {
      type: "object",
      properties: { photo_id: { type: "string" } },
      required: ["photo_id"],
      additionalProperties: false,
    },
  },
  {
    name: "digest_save_photo_review",
    description:
      "Save and automatically apply food/stool interpretations. For meals suggestions.meal is REQUIRED; foods[] alone is rejected. Use the complete structured schema from digest_logging_schema; analyze in ChatGPT without an additional AI API request. Retain evidence and uncertainty. Keep medicine and symptom-use facts unchanged. Include uncertainty and avoid false precision. Food ingredients and portions are estimates unless user confirmed. Do not prescribe enzyme doses.",
    inputSchema: {
      type: "object",
      properties: {
        entry_id: { type: "string" },
        summary: { type: "string" },
        suggestions: {
          type: "object",
          properties: {
            meal: chatMealSchema,
            title: { type: ["string", "null"], maxLength: 180 },
            foods: {
              type: "array",
              items: {
                type: "object",
                properties: { name: { type: "string" }, estimated: { type: "boolean" } },
                required: ["name", "estimated"],
                additionalProperties: false,
              },
              description: "Optional display list; does not populate nutrition. Meals require meal.",
            },
            stoolColor: { type: ["string", "null"], enum: [...stoolColors, null] },
            bristol: { type: ["integer", "null"], minimum: 1, maximum: 7 },
            blood: { type: "string", enum: ["uncertain", "possible", "none_apparent"] },
            oiliness: { type: "string", enum: ["uncertain", "apparent", "none_apparent"] },
            floating: { type: "string", enum: ["uncertain", "apparent", "none_apparent"] },
          },
          additionalProperties: false,
        },
        uncertainties: { type: "array", items: { type: "string" } },
      },
      required: ["entry_id", "summary", "suggestions", "uncertainties"],
      additionalProperties: false,
    },
  },
  {
    name: "digest_import_measurements",
    description:
      "Upsert actual readings retrieved through Totem WHOOP or connected Health. Include original source/date/unit. For totem_whoop import available sleep, recovery and daily trends by journal wake/day date. Use night:YYYY-MM-DD for sleep, including sleep_start (epoch_ms) and sleep_asleep (ms) dated at wake, sleep_efficiency (%), and these canonical keys with matching units: " +
      whoopMetrics.map(([key, , unit]) => key + " (" + unit + ")").join(", ") +
      ". Skip missing values and do not repeat weekly values as daily readings. For Apple Health daily summaries use time_in_daylight (min) or environmental_audio_exposure (dBA) with a journal date. For glucose explicitly attributed to Lingo by Apple Health, use source apple_health, metric lingo_sensor_glucose, a timestamp with UTC offset, and mg/dL or mmol/L. Never label unattributed glucose as Lingo. No invented or inferred readings. Supply stable source_id for deduplication. Repeated imports replace matching source records.",
    inputSchema: {
      type: "object",
      properties: {
        measurements: {
          type: "array",
          maxItems: 200,
          items: {
            type: "object",
            properties: {
              source: { type: "string", enum: ["totem_whoop", "apple_health", "renpho"] },
              source_id: { type: "string" },
              date: { type: "string" },
              metric: { type: "string" },
              value: { type: "number" },
              unit: { type: "string" },
            },
            required: ["source", "source_id", "date", "metric", "value", "unit"],
            additionalProperties: false,
          },
        },
      },
      required: ["measurements"],
      additionalProperties: false,
    },
  },
  {
    name: "digest_save_report",
    description:
      "Save a source-backed report to Digest. Compare journal and connected readings over time, explain missingness, show observation counts for associations, distinguish correlation from causation, and avoid medication dose recommendations. Save only after reading actual sources. Same report_id updates a report without duplication.",
    inputSchema: {
      type: "object",
      properties: {
        report_id: { type: "string" },
        start_date: { type: "string" },
        end_date: { type: "string" },
        title: { type: "string" },
        summary: { type: "string" },
        observations: { type: "array", items: { type: "string" } },
        sources: { type: "array", items: { type: "string" } },
      },
      required: ["report_id", "start_date", "end_date", "title", "summary", "observations", "sources"],
      additionalProperties: false,
    },
  },
];
const text = (data: unknown) => ({ content: [{ type: "text", text: JSON.stringify(data) }] });
export async function POST(request: Request) {
  let id: unknown = null;
  try {
    const userId = process.env.DIGEST_OWNER_ID;
    if (!userId || !(await mcpAuthorized(request.headers.get("authorization")))) {
      const resource = process.env.DIGEST_MCP_RESOURCE;
      const metadata = resource?.startsWith("https://")
        ? `, resource_metadata="${new URL("/.well-known/oauth-protected-resource/mcp", resource)}"`
        : "";
      return new Response(null, {
        status: 401,
        headers: {
          "WWW-Authenticate": `Bearer${metadata.replace(/^, /, " ")}`,
          "Cache-Control": "private, no-store",
        },
      });
    }
    const origin = request.headers.get("origin");
    if (
      origin &&
      origin !==
        (process.env.DIGEST_MCP_ORIGIN ?? process.env.DIGEST_WEB_ORIGIN ?? new URL(request.url).origin)
    )
      throw new HttpError(403, "Origin not allowed.");
    if (Number(request.headers.get("content-length") || 0) > 5000000) throw new Error("Request too large");
    const rawBody = await request.text();
    if (rawBody.length > 5000000) throw new HttpError(413, "Request too large");
    const body = z
      .object({
        id: z.unknown().optional(),
        method: z.string(),
        params: z
          .object({
            name: z.string().optional(),
            arguments: z.unknown().optional(),
            protocolVersion: z.string().optional(),
          })
          .optional(),
      })
      .parse(JSON.parse(rawBody));
    id = body.id ?? null;
    if (body.method === "server/discover")
      return json({
        jsonrpc: "2.0",
        id,
        result: { supportedVersions: ["2026-07-28"], capabilities: { tools: {} } },
      });
    if (body.method === "initialize")
      return json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: body.params?.protocolVersion ?? "2026-07-28",
          capabilities: { tools: {} },
          serverInfo: { name: "Digest", version: "1.0.0" },
        },
      });
    if (body.method === "notifications/initialized") return new Response(null, { status: 204 });
    if (body.method === "tools/list") return json({ jsonrpc: "2.0", id, result: { tools } });
    if (body.method !== "tools/call")
      return json({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
    const args = body.params?.arguments ?? {},
      db = getDb();
    let result: unknown;
    switch (body.params?.name) {
      case "digest_list_foods": {
        result = text({ foods: await listFoods(userId) });
        break;
      }
      case "digest_get_food": {
        const a = z.object({ food_id: z.string().uuid() }).parse(args);
        result = text({ food: await readFood(userId, a.food_id) });
        break;
      }
      case "digest_upsert_food": {
        const a = z.object({ food: z.unknown(), expected_updated_at: z.string().optional() }).parse(args);
        result = text({
          food: await saveFood(userId, a.food, a.expected_updated_at),
          historicalMealsUnchanged: true,
        });
        break;
      }
      case "digest_get_entry": {
        const a = z.object({ entry_id: z.string().uuid() }).parse(args);
        const row = await db
          .select()
          .from(entries)
          .where(and(eq(entries.id, a.entry_id), eq(entries.userId, userId)))
          .get();
        if (!row) throw new HttpError(404, "Entry not found.");
        result = text({ entry: parseEntry(row), loggingStatus: loggingStatus(parseEntry(row)) });
        break;
      }
      case "digest_list_substances": {
        result = text({ substances: await listSubstances(userId) });
        break;
      }
      case "digest_upsert_substance": {
        const a = z.object({ item: z.unknown() }).parse(args);
        result = text({
          saved: true,
          substance: await saveSubstance(userId, a.item),
          doseEventCreated: false,
        });
        break;
      }
      case "digest_attach_photo": {
        const a = z
          .object({
            photo_id: z.string().uuid(),
            image_base64: z
              .string()
              .min(1)
              .max(4700000)
              .regex(/^[A-Za-z0-9+/]+={0,2}$/),
          })
          .parse(args);
        const raw = atob(a.image_base64),
          bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
        result = text(await storePhoto(userId, a.photo_id, bytes));
        break;
      }
      case "digest_log_entry": {
        const a = z
          .object({
            expected_photo_count: z.number().int().min(0).max(13).optional(),
            operation: z.enum(["create", "update"]),
            remember_defaults: z.boolean().optional(),
            source_text: z.string().min(1).max(3000),
            entry: entryInput
              .omit({ conversation: true })
              .extend({ details: entryInput.shape.details.strict() })
              .strict(),
          })
          .parse(args);
        const prior = await db.select().from(entries).where(eq(entries.id, a.entry.id)).get();
        if (prior && prior.userId !== userId) throw new HttpError(404, "Entry not found.");
        if (a.operation === "create" && prior) {
          if (
            a.expected_photo_count !== undefined &&
            loggingStatus(parseEntry(prior)).photoCount < a.expected_photo_count
          )
            throw new HttpError(
              409,
              "The existing entry is missing supplied photos. Read it and update that same entry after attaching the photos.",
            );
          result = text({
            saved: true,
            alreadyExists: true,
            entry: parseEntry(prior),
            loggingStatus: loggingStatus(parseEntry(prior)),
          });
          break;
        }
        if (a.operation === "update" && !prior) throw new HttpError(404, "Entry not found.");
        if (
          a.entry.kind === "medication" &&
          (!a.entry.details.medication?.trim() || !a.entry.details.change)
        )
          throw new Error(
            "Name and event (taken, skipped, planned, started, stopped, dose_changed) are required for medicine/supplement/peptide logs.",
          );
        if (
          a.expected_photo_count !== undefined &&
          new Set([a.entry.photoId, ...(a.entry.details.referencePhotoIds || [])].filter(Boolean)).size <
            a.expected_photo_count
        )
          throw new HttpError(
            400,
            "Attach all supplied photos before completing this log. Do not substitute product artwork for the user’s photos.",
          );
        const saved = await saveEntry(
          userId,
          {
            ...a.entry,
            details: { ...a.entry.details, source: "chatgpt", sourceText: a.source_text },
            conversation: [],
          },
          { rememberDoseDefaults: a.remember_defaults },
        );
        result = text({
          saved: true,
          alreadyExists: false,
          entry: saved,
          loggingStatus: loggingStatus(saved),
        });
        break;
      }
      case "digest_logging_schema": {
        result = text({
          timezone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
          entryKinds: ["meal", "stool", "symptom", "medication"],
          chatLogging: {
            analysis:
              "Perform image reasoning in this ChatGPT conversation, then save structured values through tools; these write tools do not call an AI API.",
            completion:
              "For meals require details.meal.components with portions, all five macros (null only when not defensible), all supported label nutrients and useful estimated micronutrients. Attach every accessible user photo; pass expected_photo_count; read back and inspect loggingStatus. A foods list alone does not record nutrition.",
            mealJsonSchema: chatMealSchema,
            unknowns:
              "Retain missing ingredients, exact portions and unsupported/unreadable nutrients as explicit assumptions, not invented zeros.",
          },
          foodProfiles: {
            fields: [
              "id",
              "name",
              "brand",
              "kind",
              "photoId",
              "labelPhotoIds",
              "nutrition",
              "ingredients",
              "labelIngredients",
              "ingredientsComplete",
              "possibleTriggers",
              "sourceNote",
            ],
            kind: ["generic", "branded", "recipe"],
            nutrition:
              "{per:quantity,macros,micronutrients,basis,macro_sources?:record}; a fixed reference serving, never today’s consumed portion",
            ingredients:
              "Structured meal ingredient fields with optional foodId, product and nutrition reference. part_of links composite parents such as barbecue sauce. Avoid cycles.",
            rules: [
              "Profile label corrections apply to future selections; historical meal snapshots remain unchanged.",
              "Meal component foodId and ingredient foodId link profiles; do not count child ingredients twice.",
              "Photo interpretations now apply by default to meal/stool fields, retain estimates, and preserve medicine-use facts.",
            ],
          },
          nutrientSchema: {
            definitions: nutrientDefinitions,
            profile:
              "{unitName:string, nutrients:Nutrient[]}; amounts per one named unit, never per serving unless that is the logged unit. derivedFromDose is server-managed; omit/false for explicit label amounts.",
            observation:
              "{nutrient:key from definitions, amount:{value:number,low:number,high:number}, unit:g|mg|mcg|IU|kcal, form:d2|d3|unspecified, basis:label|user_confirmed|food_estimate|previous_meal, notes:string}",
            rules: [
              "Vitamin D only: 1 mcg=40 IU. Other IU conversions unsupported. D2/D3 need direct evidence; generic vitamin D stays unspecified.",
              "One total per nutrient per component/product, or separate D2+D3. Do not add total D and its forms together.",
              "Minerals use elemental amounts, not compound mass. Only kcal for calories. Do not invent missing amounts or fortification rates.",
              "Daily totals use saved meal fields, not unapplied AI reviews. Planned/unconfirmed meals and skipped/planned doses excluded; partial means quantities already reflect actual consumption.",
            ],
          },
          details: {
            stoolColor: [...stoolColors, null],
            cannabisStrain: "optional strain/product description, max 180 characters",
            cannabisAmount: "optional reported amount, e.g. 2 puffs or half a gummy, max 180 characters",
            thcMg: "optional consumed THC mg, nonnegative or null; unknown is not zero",
            cbdMg:
              "optional consumed CBD mg, nonnegative or null; do not derive from puffs or potency without evidence",
            cannabisLogging:
              "Use kind medication with substanceCategory cannabis. Record actual use only from user evidence; route, amount, time and notes are supported.",
            nutrientProfile:
              "optional per-unit product nutrient snapshot; schema above. Server snapshots saved composition for new doses. Changes to routine do not rewrite history.",
            intakeId:
              "optional stable ID of an existing meal supplement when the exact SAME dose also has a standalone representation; otherwise omit. Never duplicate the same dose.",
            supplements:
              "meal/snack only: [{id:stable UUID,substanceId:optional saved UUID,name:string,doseRecord:structured dose,nutrientProfile:optional snapshot,change:taken|planned|skipped}]. Same dose must retain its ID; do not separately log it again.",
            doseRecord: {
              amountPerUnit: "number or null; dosage in amountUnit per one unitName",
              amountUnit: "mg, mcg, IU, lipase units, etc.; never convert activity units to mass",
              unitName: "tablet, capsule, spray, mL, or explicit custom unit",
              numberOfUnits: "number or null; actual/planned count for this event",
              dilution:
                "null or {substanceAmount:positive number,amountUnit:mg|mcg|g,finalVolumeMl:positive number,volumePerUnitMl:positive number|null}. Record an already prepared solution. mL units imply 1 mL/unit; all other unit volumes must be explicit. Server derives per-unit strength; never assumes syringe scale or blend ratios.",
            },
            medication: "name, required for medication kind",
            substanceCategory: ["medicine", "supplement", "peptide", "cannabis", "other"],
            substanceId: "optional saved-item UUID from digest_list_substances",
            change: ["taken", "skipped", "planned", "started", "stopped", "dose_changed"],
            dose: "optional user-reported amount text; blank if unknown",
            doseAmount: "optional nonnegative number or null; no unit conversion guesses",
            doseUnit: "optional explicit unit: mg, mcg, capsules, sprays, etc.",
            formulation: "strength or concentration as printed; never confuse vial content with dose",
            route: "optional user-reported route",
            linkedMealId: "optional existing meal UUID or null; use instead of duplicate enzyme events",
            mealType: ["meal", "snack"],
            enzymeCount: "optional integer 0–100 or null",
            enzymeConfirmed: "boolean; only true when user confirms actual use",
            fodzyme: "boolean or null",
            lactaid: "boolean or null",
            ingredients: "optional array of ingredient names, max 120",
            meal: "Required for a completed meal log; see chatLogging.mealJsonSchema. Full components, quantity, ingredients, five macros, micronutrients for entire portion. Do not include pills as food.",
            reusedMealId: "optional saved-meal UUID",
            referencePhotoIds: "up to 12 private uploaded photo UUIDs",
            bristol: "integer 1–7 or null",
            blood: ["uncertain", "possible", "none_apparent"],
            oiliness: ["uncertain", "apparent", "none_apparent"],
            floating: ["uncertain", "apparent", "none_apparent"],
            urgency: ["none", "mild", "moderate", "severe", null],
            straining: "boolean or null",
            pain: "boolean or null",
            wiping: "boolean or null",
            symptoms: "array of symptom names",
            severity: "integer 0–10",
            analysisStatus: ["not_analyzed", "user_reviewed"],
          },
          substanceFields: [
            "id",
            "name",
            "category",
            "status",
            "formulation",
            "usualDose",
            "route",
            "schedule",
            "notes",
            "sourceNote",
            "confirmedAt",
            "dosePreset",
            "nutrientProfile",
          ],
          rules: [
            "Dates need offset/Z; interpret relative times using the user's current time and journal unless specified otherwise. Ask if date/time is ambiguous.",
            "Routines/purchases do not establish a dose taken. No clinical dosing advice or mixing/administration instructions; concentration arithmetic describes only an already prepared solution from explicit recorded values.",
            "Updates submit the full existing entry with requested changes; preserve every unrelated field and photo ID.",
            "Get written entry by UUID to verify; retain UUID on retries.",
            "AI food/stool interpretations apply by default, retaining source and uncertainty; actual intake and medicine use still require user evidence.",
          ],
        });
        break;
      }

      case "digest_read_journal": {
        const a = z.object({ start_date: date, end_date: date }).parse(args);
        if (a.start_date < "2020-01-01" || a.start_date > a.end_date)
          throw new Error("Select an ordered date range starting in 2020 or later.");
        const [first, exclusive, from, to] = measurementBounds(a.start_date, a.end_date);
        const measurementDate = measurements.date;
        const range = sql`((length(${measurementDate})=10 AND ${measurementDate}>=${first} AND ${measurementDate}<${exclusive})
  OR (length(${measurementDate})>10 AND julianday(${measurementDate})>=julianday(${from}) AND julianday(${measurementDate})<julianday(${to})))`;
        const [e, m, r, catalog] = await Promise.all([
          db
            .select()
            .from(entries)
            .where(eq(entries.userId, userId))
            .orderBy(...entryTimeOrder)
            .limit(2000),
          db
            .select()
            .from(measurements)
            .where(
              and(
                eq(measurements.userId, userId),
                ne(measurements.source, environmentSource),
                ne(measurements.source, checkSource),
                ne(measurements.source, citySource),
                ne(measurements.source, forecastSource),
                ne(measurements.source, "govee"),
                ne(measurements.source, "levoit"),
                ne(measurements.source, "lingo"),
                ne(measurements.metric, "lingo_sensor_glucose"),
                range,
              ),
            )
            .limit(3000),
          db
            .select()
            .from(reports)
            .where(eq(reports.userId, userId))
            .orderBy(desc(reports.createdAt))
            .limit(10),
          listSubstances(userId),
        ]);
        const parsed = e.map(parseEntry);
        const fmt = new Intl.DateTimeFormat("en-CA", {
          timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        });
        const groups = new Map<string, typeof parsed>();
        for (const entry of parsed) {
          const day = fmt.format(new Date(entry.occurredAt));
          if (day >= a.start_date && day <= a.end_date) {
            const group = groups.get(day) || [];
            group.push(entry);
            groups.set(day, group);
          }
        }
        const days = [...groups.keys()].sort();
        result = text({
          timezone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
          sleepNights: sleepNights(sqlite(), userId, a.start_date, a.end_date),
          indoorAirDaily: airDays(sqlite(), userId, a.start_date, a.end_date),
          environment: {
            location: forecastLocation,
            source: "Open-Meteo / CAMS",
            fields,
            description:
              "Outdoor models, not personal exposure. Means over available hours. Counts by field. Matched indoor/outdoor hourly averages, difference = indoor minus outdoor. Pressure changes in hPa, biggest6h is signed. Daylight samples are hours flagged day. Morning/evening ratings 0–10, higher energy/mood/wellbeing is better, other ratings are severity. Missing is unknown.",
            days: environmentDays(sqlite(), userId, a.start_date, a.end_date, a.start_date === a.end_date),
          },
          outdoorAllergens: {
            source: "Airmine",
            url: forecastUrl,
            location: forecastLocation,
            unit: forecastUnit,
            description:
              "Daily outdoor pollen and mold forecasts. Scores are modeled indices. Personal exposure is unknown. Missing dates and species have no data.",
            days: forecasts(sqlite(), userId, a.start_date, a.end_date),
          },
          cityPollen: {
            source: "Pollen Monitor / Ambee",
            location: process.env.DIGEST_POLLEN_CITY || "Unconfigured",
            unit: cityUnit,
            description:
              "Mean of available hourly modeled tree, grass and weed concentrations for completed journal dates. Check hours vs expectedHours. No mold. Keep separate from neighborhood forecast indices.",
            days: cityDays(sqlite(), userId, a.start_date, a.end_date),
          },
          lingo: glucoseWindow(sqlite(), userId, a.start_date, a.end_date),
          throneSessions: throneInsights(userId, from, to),
          dailyNutrition: days.map((day) => dailyNutrition(groups.get(day)!, day, parsed)),
          substances: catalog,
          entries: e
            .filter((v) => {
              const d = fmt.format(new Date(v.occurredAt));
              return d >= a.start_date && d <= a.end_date;
            })
            .map(parseEntry),
          measurements: m,
          reports: r.map((v) => ({
            ...v,
            observations: JSON.parse(v.observations),
            sources: JSON.parse(v.sources),
          })),
          limited: e.length === 2000 || m.length === 3000,
        });
        break;
      }
      case "digest_read_photo": {
        const a = z.object({ photo_id: z.string().uuid() }).parse(args);
        const p = await db
          .select()
          .from(photos)
          .where(and(eq(photos.id, a.photo_id), eq(photos.userId, userId)))
          .get();
        if (!p) throw new Error("Photo not found");
        const o = await bucket().get(p.objectKey);
        if (!o) throw new Error("Photo not found");
        const bytes = new Uint8Array(await o.arrayBuffer());
        let raw = "";
        for (let i = 0; i < bytes.length; i += 8192)
          raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
        result = { content: [{ type: "image", mimeType: p.contentType, data: btoa(raw) }] };
        break;
      }
      case "digest_save_photo_review": {
        const a = z
          .object({
            entry_id: z.string().uuid(),
            summary: z.string().max(5000),
            suggestions: z.record(z.unknown()),
            uncertainties: z.array(z.string().max(500)).max(20),
          })
          .parse(args);
        if (JSON.stringify(a.suggestions).length > 80000) throw new Error("Review too large");
        const row = await db
          .select()
          .from(entries)
          .where(and(eq(entries.id, a.entry_id), eq(entries.userId, userId)))
          .get();
        if (!row) throw new Error("Entry not found");
        const kind = row.kind;
        if (kind === "meal") {
          const parsed = mealInput.safeParse(a.suggestions.meal);
          if (!parsed.success || !parsed.data.components.length)
            throw new HttpError(
              400,
              "Meal interpretation not saved: suggestions.meal with nonempty components, quantities, macros and micronutrients is required. foods[] alone does not record nutrition. Read digest_logging_schema.chatLogging.mealJsonSchema and send the full structured meal. Analyze in ChatGPT; no app AI API call is needed.",
            );
          a.suggestions.meal = normalizeMeal(parsed.data);
        } else if (kind === "stool") {
          const valid = z
            .object({
              stoolColor: z.enum(stoolColors).nullable().optional(),
              bristol: z.number().int().min(1).max(7).nullable().optional(),
              blood: z.enum(["uncertain", "possible", "none_apparent"]).optional(),
              oiliness: z.enum(["uncertain", "apparent", "none_apparent"]).optional(),
              floating: z.enum(["uncertain", "apparent", "none_apparent"]).optional(),
            })
            .strip()
            .parse(a.suggestions);
          if (!Object.values(valid).some((v) => v !== null && v !== undefined))
            throw new HttpError(400, "No valid stool observations supplied.");
        } else throw new HttpError(400, "Photo interpretations apply to meals or stool entries only.");
        const review = {
          source: "chatgpt" as const,
          summary: a.summary,
          suggestions: a.suggestions,
          uncertainties: a.uncertainties,
          reviewedAt: new Date().toISOString(),
        };
        const current = parseEntry(row);
        const applied = applyInterpretation(current, review);
        const saved = await saveEntry(userId, applied, { rememberDoseDefaults: false });
        await db
          .update(entries)
          .set({ aiReview: JSON.stringify(review), updatedAt: review.reviewedAt })
          .where(and(eq(entries.id, a.entry_id), eq(entries.userId, userId)));
        result = text({
          saved: true,
          entry_id: a.entry_id,
          interpretationApplied: true,
          aiApiCalled: false,
          loggingStatus: loggingStatus(saved),
          entry: { ...saved, aiReview: review },
        });
        break;
      }
      case "digest_import_measurements": {
        const a = z
          .object({
            measurements: z
              .array(
                z.object({
                  source: z.enum(["totem_whoop", "apple_health", "renpho"]),
                  source_id: z.string().min(1).max(200),
                  date: z.string().min(10).max(40),
                  metric: z.string().min(1).max(100),
                  value: z.number().finite(),
                  unit: z.string().max(40),
                }),
              )
              .max(200),
          })
          .parse(args);
        result = text(importMeasurements(sqlite(), userId, a));
        break;
      }
      case "digest_save_report": {
        const a = z
          .object({
            report_id: z.string().uuid(),
            start_date: date,
            end_date: date,
            title: z.string().min(1).max(200),
            summary: z.string().min(1).max(15000),
            observations: z.array(z.string().max(2000)).max(30),
            sources: z.array(z.string().max(500)).min(1).max(30),
          })
          .parse(args);
        if (a.start_date > a.end_date) throw new Error("Start must precede end");
        const prior = await db.select().from(reports).where(eq(reports.id, a.report_id)).get();
        if (prior && prior.userId !== userId) throw new Error("Report not found");
        const value = {
          id: a.report_id,
          userId,
          startDate: a.start_date,
          endDate: a.end_date,
          title: a.title,
          summary: a.summary,
          observations: JSON.stringify(a.observations),
          sources: JSON.stringify(a.sources),
          createdAt: new Date().toISOString(),
        };
        await db.insert(reports).values(value).onConflictDoUpdate({ target: reports.id, set: value });
        result = text({ saved: true, report_id: a.report_id });
        break;
      }
      default:
        throw new Error("Unknown tool");
    }
    return json({ jsonrpc: "2.0", id, result });
  } catch (e) {
    const message =
      e instanceof HttpError
        ? e.message
        : e instanceof z.ZodError
          ? "Invalid tool arguments: " +
            e.issues
              .slice(0, 8)
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join("; ")
          : e instanceof Error
            ? e.message
            : "Tool failed";
    return json(
      { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: message }], isError: true } },
      e instanceof HttpError ? e.status : 200,
    );
  }
}
