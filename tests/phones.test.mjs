import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  cancelPairing,
  forgetPhone,
  pairPhone,
  pairingOrigin,
  phoneId,
  phones,
  startPairing,
} from "../lib/phones.mts";
import { sqlite } from "../db/sqlite.mts";

test("phone invitations expire, rotate and redeem once, with independent revocation", async (t) => {
  process.env.DIGEST_DATA_DIR = mkdtempSync(join(tmpdir(), "digest-pair-"));
  t.after(() => {
    sqlite().close();
    rmSync(process.env.DIGEST_DATA_DIR, { recursive: true });
  });
  await import("../scripts/migrate.mts");
  process.env.DIGEST_WEB_ORIGIN = "http://localhost:3000";
  assert.equal(pairingOrigin(), null);
  process.env.DIGEST_WEB_ORIGIN = "https://journal.example.org";
  const first = startPairing();
  const second = startPairing();
  cancelPairing(first.token);
  assert.equal(pairPhone(first.token, "iPhone"), null);
  assert.equal(pairPhone("invalid", "iPhone"), null);
  const iphone = pairPhone(second.token, "iPhone");
  assert.ok(phoneId(iphone));
  assert.equal(pairPhone(second.token, "Android"), null);
  const cancelled = startPairing();
  cancelPairing(cancelled.token);
  assert.equal(pairPhone(cancelled.token, "Android"), null);
  const expired = startPairing();
  sqlite().exec("UPDATE digest_phone_pairing SET expires_at = 0");
  assert.equal(pairPhone(expired.token, "Android"), null);
  const android = pairPhone(startPairing().token, "Android");
  assert.equal(phones().length, 2);
  assert.ok(phones().every((d) => !("token_hash" in d)));
  forgetPhone(phoneId(iphone));
  assert.ok(!phoneId(iphone));
  assert.ok(phoneId(android));
  sqlite().exec("UPDATE digest_phones SET expires_at = 0");
  assert.ok(!phoneId(android));
  assert.deepEqual(phones(), []);
});
