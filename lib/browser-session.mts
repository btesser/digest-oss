import { createHash, randomBytes } from "node:crypto";
import { sqlite } from "../db/sqlite.mts";
import { browserAuthorized } from "./vps-auth.mts";

export const sessionMaxAge = 30 * 24 * 60 * 60;

export function passkeysEnabled() {
  return process.env.DIGEST_PASSKEY_ENABLED === "1";
}

export function passkeyOrigin() {
  const url = new URL(process.env.DIGEST_WEB_ORIGIN ?? "");
  const localDevelopment = url.protocol === "http:" && url.hostname === "localhost";
  if (url.protocol !== "https:" && !localDevelopment) {
    throw new Error("Configure Digest with an HTTPS origin or localhost for development.");
  }
  return url.origin;
}

export function browserCookieName(kind: "session" | "challenge") {
  const prefix = passkeyOrigin().startsWith("https:") ? "__Secure-" : "";
  return `${prefix}digest-${kind}`;
}

export function newBrowserToken() {
  return randomBytes(32).toString("base64url");
}

export function browserTokenHash(token: string | undefined) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return createHash("sha256").update(token).digest("hex");
}

export function sessionAuthorized(token: string | undefined) {
  const hash = browserTokenHash(token);
  return Boolean(
    hash &&
    sqlite()
      .prepare("SELECT 1 FROM digest_browser_sessions WHERE token_hash = ? AND expires_at > ?")
      .get(hash, Date.now()),
  );
}

export function browserRequestAuthorized(authorization: string | null, token: string | undefined) {
  return passkeysEnabled() ? sessionAuthorized(token) : browserAuthorized(authorization);
}

export function issueBrowserSession(previous: string | undefined) {
  const token = newBrowserToken();
  const now = Date.now();
  const database = sqlite();
  database
    .prepare("DELETE FROM digest_browser_sessions WHERE expires_at <= ? OR token_hash = ?")
    .run(now, browserTokenHash(previous));
  database
    .prepare("INSERT INTO digest_browser_sessions VALUES (?, ?)")
    .run(browserTokenHash(token), now + sessionMaxAge * 1000);
  return token;
}

export function revokeBrowserSession(token: string | undefined) {
  const hash = browserTokenHash(token);
  if (hash) sqlite().prepare("DELETE FROM digest_browser_sessions WHERE token_hash = ?").run(hash);
}
