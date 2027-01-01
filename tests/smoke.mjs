// Run from a clean checkout. All records, keys and settings here are disposable.
import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, chmodSync, statSync, rmSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { hash, read, save, token } from "../scripts/home.mjs";

const tmp = mkdtempSync(join(tmpdir(), "digest-smoke-"));
const home = join(tmp, "home");
const restored = join(tmp, "restored");
const listener = createServer().listen(0, "127.0.0.1");
await once(listener, "listening");
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const base = "http://127.0.0.1:" + port;
const env = {
  ...process.env,
  DIGEST_HOME: home,
  DIGEST_PORT: String(port),
  DIGEST_TIMEZONE: "UTC",
  OPENAI_API_KEY: token(),
};
const cli = "scripts/digest.mjs";
const settings = join(home, "settings.json");
function command(args, dir = home, expected = 0) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    env: { ...env, DIGEST_HOME: dir },
  });
  assert.equal(result.status, expected, result.stdout + result.stderr);
  return result.stdout + result.stderr;
}
let server;
try {
  console.log("Checking clean setup, repeat setup and permissions");
  const log = command(["setup"]);
  const cfg = read(settings);
  assert(!log.includes(cfg.password));
  command(["setup"]);
  assert(read(settings).password === cfg.password);
  chmodSync(settings, 0o644);
  command(["doctor"], home, 1);
  command(["doctor", "--fix"]);
  assert.equal(statSync(settings).mode & 0o777, 0o600);
  const keys = { air: token(), mcp: token(), foodmarble: token() };
  cfg.connections = Object.fromEntries(Object.entries(keys).map(([key, value]) => [key, hash(value)]));
  save(settings, cfg);
  const basic = "Basic " + Buffer.from("digest:" + cfg.password).toString("base64");
  const fetchLocal = (route, authorization, body, origin = base) =>
    fetch(base + route, {
      method: body ? "POST" : "GET",
      redirect: "manual",
      headers: {
        ...(authorization ? { authorization } : {}),
        origin,
        ...(body && !(body instanceof FormData) ? { "content-type": "application/json" } : {}),
      },
      body: body instanceof FormData ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
  async function startServer() {
    server = spawn(process.execPath, [cli, "start"], { env, stdio: "ignore" });
    for (let i = 0; i < 150; i++) {
      try {
        if ((await fetchLocal("/api/journal")).status === 401) break;
      } catch {}
      assert.equal(server.exitCode, null, "Server startup failed");
      await delay(200);
    }
  }
  await startServer();
  for (const path of ["/", "/api/journal", "/api/export", "/api/foods", "/api/labs", "/api/measurements"])
    assert.equal((await fetchLocal(path)).status, 401, path);
  console.log("Checking authentication, an empty journal, photos, origin guards and dashboard");
  assert.equal((await fetchLocal("/", basic)).status, 200);
  const journal = async () => {
    const r = await fetchLocal("/api/journal", basic);
    assert.equal(r.status, 200);
    return r.json();
  };
  assert.equal((await fetchLocal("/api/phones", basic, {})).status, 403);
  const empty = await journal();
  assert.equal(empty.entries.length, 0);
  assert.equal(empty.connections.liveAI, "setup_required");
  assert.equal(empty.preferences.name, "");
  assert.equal(empty.preferences.mealEnzymes, 0);
  assert.equal(empty.preferences.timezone, "UTC");
  const form = new FormData();
  form.set("photo", new Blob([readFileSync("public/icon-192.png")], { type: "image/png" }), "example.png");
  const photo = await fetchLocal("/api/photos", basic, form);
  assert.equal(photo.status, 201);
  const photoId = (await photo.json()).id;
  assert.equal((await fetchLocal("/api/photos/" + photoId)).status, 401);
  const record = {
    id: randomUUID(),
    kind: "meal",
    title: "Synthetic example",
    occurredAt: new Date().toISOString(),
    photoId,
    details: { mealType: "meal" },
  };
  assert.equal((await fetchLocal("/api/journal", basic, record, "https://example.invalid")).status, 403);
  assert.equal((await fetchLocal("/api/journal", basic, record)).status, 201);
  assert.equal((await journal()).entries[0].id, record.id);
  console.log("Checking the integration template, a correction and the dashboard series");
  const day = record.occurredAt.slice(0, 10);
  const input = join(tmp, "source.json");
  for (const milliliters of [350, 475]) {
    save(input, [{ day, milliliters }]);
    const output = join(tmp, milliliters + ".json");
    const convert = () => spawnSync(process.execPath, ["scripts/integration-template.mjs", input, output]);
    assert.equal(convert().status, 0);
    assert.equal(statSync(output).mode & 0o777, 0o600);
    assert.equal(convert().status, 1, "Do not overwrite output");
    command(["import", "measurements", output]);
  }
  const dashboard = await fetchLocal("/api/dashboard?end=" + day, basic);
  assert.equal(dashboard.status, 200);
  assert.equal((await dashboard.json()).at(-1).values.custom_bottle_water, 475);
  const filtered = await fetchLocal("/api/measurements?source=custom_bottle&start=" + day + "&end=" + day, basic);
  assert.equal((await filtered.json()).total, 1);
  console.log("Checking MCP and independent sender permissions");
  const tools = { jsonrpc: "2.0", id: 1, method: "tools/list" };
  assert.equal((await fetchLocal("/mcp", basic, tools)).status, 401);
  assert.equal((await fetchLocal("/mcp", "Bearer " + keys.air, tools)).status, 401);
  const list = await (await fetchLocal("/mcp", "Bearer " + keys.mcp, tools)).json();
  assert(list.result.tools.some((t) => t.name === "digest_log_entry"));
  assert.equal((await fetchLocal("/api/air", "Bearer " + keys.foodmarble, { readings: [] })).status, 401);
  assert.equal((await fetchLocal("/api/air", "Bearer " + keys.air, { readings: [] })).status, 200);
  assert.equal(
    (await fetchLocal("/api/foodmarble", "Bearer " + keys.foodmarble, { journalAfter: null })).status,
    403,
  );
  assert.equal(
    (await fetchLocal("/api/foodmarble", "Bearer " + keys.foodmarble, { readings: [] })).status,
    200,
  );
  const output = command(["doctor"]);
  for (const secret of [record.title, cfg.password, ...Object.values(keys)])
    assert(!output.includes(secret));
  console.log("Checking live backup, isolated restore and overwrite protection");
  command(["backup"]);
  const backups = join(home, "backups");
  const path = join(
    backups,
    readdirSync(backups).find((n) => n.startsWith("manual-")),
  );
  assert(!existsSync(join(path, "settings.json")));
  command(["restore", path], restored);
  command(["restore", path], restored, 1);
  const db = new DatabaseSync(join(restored, "data", "digest.sqlite"), { readOnly: true });
  assert.equal(db.prepare("SELECT id FROM entries").get().id, record.id);
  assert.equal(db.prepare("SELECT count(*) n FROM digest_browser_sessions").get().n, 0);
  const photoKey = db.prepare("SELECT object_key FROM photos").get().object_key;
  assert(readFileSync(join(restored, "data", photoKey)).equals(readFileSync("public/icon-192.png")));
  db.close();
  const c = read(join(restored, "settings.json"));
  assert(c.password !== cfg.password);
  assert.deepEqual(c.connections, {});
  console.log("Checking pairing through a simulated HTTPS proxy, phone writes and revocation");
  const stopped = once(server, "exit");
  server.kill("SIGTERM");
  await stopped;
  const origin = "https://journal.example.org";
  command(["phone", origin]);
  await startServer();
  assert.equal((await fetchLocal("/api/phones", undefined, {}, origin)).status, 401);
  assert.equal((await fetchLocal("/api/phones", basic, {}, base)).status, 403);
  const invitation = await fetchLocal("/api/phones", basic, {}, origin);
  assert.equal(invitation.status, 200);
  const { link } = await invitation.json();
  const code = new URL(link).hash.slice("#digest-pair=".length);
  const pair = () =>
    fetch(base + "/api/phones/pair", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ server: origin + "/", code, platform: "iPhone" }),
    });
  const response = await pair();
  assert.equal(response.status, 200);
  assert.equal((await pair()).status, 401);
  const cookieHeader = response.headers.get("set-cookie");
  for (const flag of ["HttpOnly", "Secure", "SameSite=strict"]) assert(cookieHeader?.includes(flag));
  const cookie = cookieHeader.split(";")[0];
  const phone = (route, method = "GET", body) =>
    fetch(base + route, {
      method,
      headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  assert.equal((await phone("/")).status, 200);
  assert.equal((await phone("/api/photos/" + photoId)).status, 200);
  assert.equal((await phone("/api/phones", "POST", {})).status, 403);
  const entry = {
    id: randomUUID(),
    kind: "symptom",
    title: "Test",
    notes: "Example",
    occurredAt: new Date().toISOString(),
    details: { symptoms: ["Bloating"] },
  };
  assert.equal((await phone("/api/journal", "POST", entry)).status, 201);
  assert((await journal()).entries.some((item) => item.id === entry.id));
  const { current } = await (await phone("/api/phones")).json();
  assert(current);
  const revoke = await fetch(base + "/api/phones", {
    method: "DELETE",
    headers: { authorization: basic, origin, "content-type": "application/json" },
    body: JSON.stringify({ id: current }),
  });
  assert.equal(revoke.status, 200);
  assert.equal((await phone("/api/journal")).status, 401);
  console.log("Production smoke test passed.");
} finally {
  if (server && server.exitCode === null) {
    const stopped = once(server, "exit");
    server.kill("SIGTERM");
    await stopped;
  }
  rmSync(tmp, { recursive: true, force: true });
}
