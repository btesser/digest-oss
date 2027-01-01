import { mkdir, open, readFile, link, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { dataDirectory } from "../db/sqlite.mts";

function photoPath(key: string) {
  if (!/^photos\/[a-f0-9-]{36}$/i.test(key)) throw new Error("Invalid photo key");
  return join(dataDirectory(), key);
}

export const privatePhotos = {
  async put(key: string, bytes: Uint8Array) {
    const target = photoPath(key);
    await mkdir(join(dataDirectory(), "photos"), { mode: 0o700, recursive: true });
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      const file = await open(temporary, "wx", 0o600);
      try {
        await file.writeFile(bytes);
        await file.sync();
      } finally {
        await file.close();
      }
      await link(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
  },

  async get(key: string) {
    try {
      const bytes = Uint8Array.from(await readFile(photoPath(key)));
      return {
        body: bytes,
        async arrayBuffer() {
          return bytes.buffer;
        },
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  },

  async delete(key: string) {
    await rm(photoPath(key), { force: true });
  },
};
