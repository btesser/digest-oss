import { randomUUID } from "node:crypto";
import { sqlite } from "../db/sqlite.mts";
import { browserTokenHash, newBrowserToken } from "./browser-session.mts";

export const phoneCookie = "__Secure-digest-phone";
export const phoneLifetime = 90 * 24 * 60 * 60;
const pairingWindow = 5 * 60 * 1000;

export function pairingOrigin() {
  const origin = process.env.DIGEST_WEB_ORIGIN;
  if (!origin?.startsWith("https://") || new URL(origin).origin !== origin) return null;
  return origin;
}

export function startPairing() {
  const token = newBrowserToken();
  const expires = Date.now() + pairingWindow;
  sqlite()
    .prepare("INSERT OR REPLACE INTO digest_phone_pairing VALUES (1, ?, ?)")
    .run(browserTokenHash(token), expires);
  return { token, expires };
}

export function cancelPairing(token: string) {
  sqlite().prepare("DELETE FROM digest_phone_pairing WHERE token_hash = ?").run(browserTokenHash(token));
}

export function pairPhone(code: string, platform: "iPhone" | "Android") {
  const hash = browserTokenHash(code);
  if (!hash) return null;
  const db = sqlite();
  // DELETE ... RETURNING consumes a code exactly once even across server workers.
  if (
    !db
      .prepare("DELETE FROM digest_phone_pairing WHERE token_hash = ? AND expires_at > ? RETURNING slot")
      .get(hash, Date.now())
  )
    return null;
  const token = newBrowserToken();
  const now = Date.now();
  db.prepare("DELETE FROM digest_phones WHERE expires_at <= ?").run(now);
  db.prepare("INSERT INTO digest_phones VALUES (?, ?, ?, ?, ?)").run(
    randomUUID(),
    browserTokenHash(token),
    platform,
    now,
    now + phoneLifetime * 1000,
  );
  return token;
}

export function phoneId(token: string | undefined) {
  const hash = browserTokenHash(token);
  if (!hash || !pairingOrigin()) return null;
  const row = sqlite()
    .prepare("SELECT id FROM digest_phones WHERE token_hash = ? AND expires_at > ?")
    .get(hash, Date.now());
  return row?.id as string | undefined;
}

export function phones() {
  return sqlite()
    .prepare(
      "SELECT id, platform, paired_at, expires_at FROM digest_phones WHERE expires_at > ? ORDER BY paired_at DESC",
    )
    .all(Date.now());
}

export function forgetPhone(id: string) {
  sqlite().prepare("DELETE FROM digest_phones WHERE id = ?").run(id);
}
