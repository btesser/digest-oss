import { createHash } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { sqlite } from "../db/sqlite.mts";
import { downloadCatalogPhoto } from "../lib/catalog-photo.mts";
import { foodInput } from "../lib/foods.ts";
import { privatePhotos } from "../lib/private-photos.mts";
import {
  addProductDetails,
  knownProductKey,
  lookupProductDetails,
  needsProductDetails,
  needsProductPhoto,
} from "../lib/product-reconciliation.mts";

type StoredFood = { id: string; value: string; updated_at: string };
type DownloadedPhoto = Awaited<ReturnType<typeof downloadCatalogPhoto>>;

function photoIdFor(owner: string, bytes: Uint8Array) {
  const id = createHash("sha256")
    .update(JSON.stringify(["digest-product-photo", owner]))
    .update(bytes)
    .digest("hex");
  return `${id.slice(0, 8)}-${id.slice(8, 12)}-8${id.slice(13, 16)}-a${id.slice(17, 20)}-${id.slice(20, 32)}`;
}

async function reconcileProducts() {
  const configuredOwner = process.env.DIGEST_OWNER_ID;
  if (!configuredOwner) throw new Error("Product reconciliation needs a configured owner");
  const owner: string = configuredOwner;
  const database = sqlite();
  const read = database.prepare(
    "SELECT id, value, updated_at FROM foods WHERE user_id = ? AND identity_key LIKE 'branded|%'",
  );
  const write = database.prepare(`
    UPDATE foods SET value = ?, updated_at = ?
    WHERE user_id = ? AND id = ? AND updated_at = ? AND value = ?
  `);
  const readPhoto = database.prepare("SELECT user_id, object_key, content_type FROM photos WHERE id = ?");
  const insertPhoto = database.prepare(`
    INSERT INTO photos (id, user_id, object_key, content_type, created_at) VALUES (?, ?, ?, ?, ?)
  `);
  const counts = {
    checked: 0,
    updated: 0,
    photos: 0,
    newPhotoFiles: 0,
    unmatched: 0,
    unchanged: 0,
    concurrentEdit: 0,
    failed: 0,
    photoFailed: 0,
  };
  const imageCache = new Map<string, DownloadedPhoto>();
  const lookupCache = new Map<string, Awaited<ReturnType<typeof lookupProductDetails>>>();
  let photoRequests = 0;
  let nextRequest = 0;
  let catalogUnavailable = false;
  const fetchCatalog: typeof fetch = async (url, options) => {
    if (catalogUnavailable) return new Response(null, { status: 503 });
    await setTimeout(Math.max(0, nextRequest - Date.now()));
    nextRequest = Date.now() + 6500;
    const response = await fetch(url, options);
    if ([403, 429, 503].includes(response.status)) catalogUnavailable = true;
    return response;
  };

  async function save(
    row: StoredFood,
    value: unknown,
    timestamp: string,
    photo: DownloadedPhoto | undefined,
  ) {
    // File writes are small, and keeping the SQLite write lock through this
    // operation makes reuse and cleanup safe across overlapping invocations.
    database.exec("BEGIN IMMEDIATE");
    let createdObject: string | undefined;
    try {
      const result = write.run(JSON.stringify(value), timestamp, owner, row.id, row.updated_at, row.value);
      if (!result.changes) {
        database.exec("COMMIT");
        counts.concurrentEdit++;
        return;
      }
      let newFile = false;
      if (photo) {
        const id = photoIdFor(owner, photo.bytes);
        const objectKey = `photos/${id}`;
        const prior = readPhoto.get(id);
        if (
          prior &&
          (prior.user_id !== owner ||
            prior.object_key !== objectKey ||
            prior.content_type !== photo.contentType)
        ) {
          throw new Error("Product photo metadata conflict");
        }
        const object = await privatePhotos.get(objectKey);
        if (object) {
          if (!photo.bytes.equals(object.body)) throw new Error("Product photo content conflict");
        } else {
          await privatePhotos.put(objectKey, photo.bytes);
          createdObject = objectKey;
        }
        if (!prior) insertPhoto.run(id, owner, objectKey, photo.contentType, timestamp);
        newFile = !object;
      }
      database.exec("COMMIT");
      counts.updated++;
      if (photo) counts.photos++;
      if (newFile) counts.newPhotoFiles++;
    } catch (error) {
      try {
        if (createdObject) await privatePhotos.delete(createdObject);
      } finally {
        database.exec("ROLLBACK");
      }
      throw error;
    }
  }

  for (const row of read.all(owner) as StoredFood[]) {
    try {
      const stored = JSON.parse(row.value);
      const food = foodInput.parse(stored);
      const needsDetails = needsProductDetails(food);
      const needsPhoto = needsProductPhoto(food);
      const knownKey = knownProductKey(food);
      if (!needsDetails && !needsPhoto && (!knownKey || knownKey === food.catalogProductKey)) continue;
      counts.checked++;

      const lookupKey = knownKey ?? JSON.stringify([food.brand, food.name]);
      let details = null;
      if (needsDetails || needsPhoto) {
        if (!lookupCache.has(lookupKey))
          lookupCache.set(lookupKey, await lookupProductDetails(food, fetchCatalog));
        details = lookupCache.get(lookupKey) ?? null;
      }
      if (!details && (needsDetails || needsPhoto)) counts.unmatched++;
      const key = details?.key ?? knownKey;
      const conflictingKey = key && food.catalogProductKey && food.catalogProductKey !== key;
      const updated = needsDetails && details && !conflictingKey ? addProductDetails(food, details) : null;
      const imageUrl = !conflictingKey && needsPhoto ? details?.photoUrl?.href : undefined;
      if (imageUrl && !imageCache.has(imageUrl) && photoRequests < 10) {
        photoRequests++;
        try {
          imageCache.set(imageUrl, await downloadCatalogPhoto(new URL(imageUrl)));
        } catch {
          counts.photoFailed++;
        }
      }
      const image = imageUrl ? imageCache.get(imageUrl) : undefined;
      const newKey = key && !conflictingKey && key !== food.catalogProductKey ? key : undefined;
      if (!updated && !image && !newKey) {
        counts.unchanged++;
        continue;
      }
      const value = { ...stored, ...updated };
      if (newKey) value.catalogProductKey = newKey;
      if (image && details) {
        const photoId = photoIdFor(owner, image.bytes);
        value.photoId = photoId;
        value.productPhotoSource = {
          photoId,
          productUrl: details.photoProductUrl ?? details.url,
          ...(details.photoCredit && { credit: details.photoCredit }),
        };
      }
      const timestamp = new Date(Math.max(Date.now(), (Date.parse(row.updated_at) || 0) + 1)).toISOString();
      foodInput.parse(value);
      await save(row, value, timestamp, image);
    } catch {
      counts.failed++;
    }
  }
  console.log("Product reconciliation", counts);
  if (counts.failed || counts.photoFailed) process.exitCode = 1;
}

try {
  await reconcileProducts();
} catch {
  console.error(
    "Product reconciliation could not start. Check the owner and migrated SQLite configuration.",
  );
  process.exitCode = 1;
}
