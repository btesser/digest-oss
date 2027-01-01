import { createHash } from "node:crypto";
import { sqlite } from "../db/sqlite.mts";
import { browserTokenHash, newBrowserToken } from "./browser-session.mts";

export const challengeMaxAge = 5 * 60;
export type ChallengePurpose = "bootstrap" | "register" | "authenticate";

export function ownerHandle(ownerId: string) {
  return createHash("sha256").update("digest-passkey:").update(ownerId).digest();
}

export function hasPasskeys() {
  return Boolean(sqlite().prepare("SELECT 1 FROM digest_passkeys LIMIT 1").get());
}

export function credentialIds() {
  return sqlite().prepare("SELECT id FROM digest_passkeys").all() as { id: string }[];
}

export function storeChallenge(challenge: string, purpose: ChallengePurpose, previous: string | undefined) {
  const token = newBrowserToken();
  const now = Date.now();
  const database = sqlite();
  database
    .prepare("DELETE FROM digest_passkey_challenges WHERE expires_at <= ? OR token_hash = ?")
    .run(now, browserTokenHash(previous));
  database
    .prepare("INSERT INTO digest_passkey_challenges VALUES (?, ?, ?, ?)")
    .run(browserTokenHash(token), challenge, purpose, now + challengeMaxAge * 1000);
  return token;
}

export function consumeChallenge(token: string | undefined) {
  const hash = browserTokenHash(token);
  if (!hash) return undefined;
  return sqlite()
    .prepare(
      "DELETE FROM digest_passkey_challenges WHERE token_hash = ? AND expires_at > ? RETURNING challenge, purpose",
    )
    .get(hash, Date.now()) as { challenge: string; purpose: ChallengePurpose } | undefined;
}

export function savePasskey(id: string, publicKey: Uint8Array, counter: number, bootstrap: boolean) {
  return (
    sqlite()
      .prepare(
        `
    INSERT INTO digest_passkeys (id, public_key, counter)
    SELECT ?, ?, ? WHERE NOT ? OR NOT EXISTS (SELECT 1 FROM digest_passkeys)
    ON CONFLICT (id) DO NOTHING
  `,
      )
      .run(id, publicKey, counter, Number(bootstrap)).changes === 1
  );
}

export function findPasskey(id: string) {
  const row = sqlite().prepare("SELECT public_key, counter FROM digest_passkeys WHERE id = ?").get(id) as
    { public_key: Uint8Array; counter: number } | undefined;
  return row && { id, publicKey: new Uint8Array(row.public_key), counter: row.counter };
}

export function updatePasskeyCounter(id: string, previous: number, counter: number) {
  return (
    sqlite()
      .prepare("UPDATE digest_passkeys SET counter = ? WHERE id = ? AND counter = ?")
      .run(counter, id, previous).changes === 1
  );
}
