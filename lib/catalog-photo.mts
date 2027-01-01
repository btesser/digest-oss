import { catalogUserAgent } from "./product-reconciliation.mts";

const maxPhotoBytes = 3_500_000;

export async function downloadCatalogPhoto(url: URL, fetchPhoto: typeof fetch = fetch) {
  const response = await fetchPhoto(url, {
    headers: { "User-Agent": catalogUserAgent },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  const declaredType = response.headers.get("content-type")?.split(";")[0].trim();
  const types = ["image/jpeg", "image/png", "image/webp"] as const;
  if (
    !response.ok ||
    !(declaredType === "application/octet-stream" || types.some((type) => type === declaredType)) ||
    Number(response.headers.get("content-length")) > maxPhotoBytes ||
    !response.body
  ) {
    await response.body?.cancel();
    throw new Error("Catalog photo unavailable");
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxPhotoBytes) {
        await reader.cancel();
        throw new Error("Catalog photo is too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = Buffer.concat(chunks, size);
  const valid = {
    "image/jpeg":
      bytes.length >= 5 &&
      bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) &&
      bytes.at(-2) === 0xff &&
      bytes.at(-1) === 0xd9,
    "image/png":
      bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) &&
      bytes.toString("ascii", bytes.length - 8, bytes.length - 4) === "IEND",
    "image/webp":
      bytes.length >= 12 &&
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP" &&
      bytes.readUInt32LE(4) + 8 === bytes.length,
  };
  const contentType = types.find(
    (type) => valid[type] && (declaredType === type || declaredType === "application/octet-stream"),
  );
  if (!contentType) {
    throw new Error("Catalog photo does not match its declared format");
  }
  return { bytes, contentType };
}
