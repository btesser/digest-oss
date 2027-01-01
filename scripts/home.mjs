import {
  existsSync,
  lstatSync,
  realpathSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  chmodSync,
  readdirSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { createHash, randomBytes } from "node:crypto";

export const root = realpathSync(join(import.meta.dirname, ".."));
export const home = resolve(process.env.DIGEST_HOME || join(homedir(), ".digest-journal"));
export const configPath = join(home, "settings.json");
export const data = join(home, "data");
export const database = join(data, "digest.sqlite");
export const snapshots = join(home, "backups");
export const owner = "local";
export const token = () => randomBytes(32).toString("base64url");
export const hash = (value) => createHash("sha256").update(value).digest("hex");
export const read = (path) => JSON.parse(readFileSync(path, "utf8"));
export class UserError extends Error {}
export function requireThat(condition, message) {
  if (!condition) throw new UserError(message);
}

export function checkHome() {
  requireThat(
    !process.env.DIGEST_HOME || isAbsolute(process.env.DIGEST_HOME),
    "DIGEST_HOME must be an absolute path.",
  );
  let parent = home;
  while (!existsSync(parent)) parent = dirname(parent);
  const path = resolve(realpathSync(parent), "." + home.slice(parent.length));
  requireThat(
    path !== root &&
      !path.startsWith(root + sep) &&
      !root.startsWith(path + sep) &&
      path !== realpathSync(homedir()) &&
      path !== "/",
    "Choose a dedicated private folder outside the checkout.",
  );
  if (existsSync(home)) {
    const files = readdirSync(home);
    requireThat(
      !files.length || files.includes("settings.json") || files.includes("journal-home"),
      "DIGEST_HOME must point to an empty folder or an existing Digest home.",
    );
  }
}
export function protect(path, fix = false) {
  const stat = lstatSync(path);
  requireThat(
    !stat.isSymbolicLink() && (stat.isDirectory() || stat.isFile()) && stat.uid === process.getuid(),
    "Expected a regular file or folder owned by the current account.",
  );
  const mode = stat.isDirectory() ? 0o700 : 0o600;
  if (fix) chmodSync(path, mode);
  else
    requireThat((stat.mode & 0o777) === mode, "Private permissions needed. Run npm run doctor -- --fix.");
}
export function folder(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  protect(path);
}
export function save(path, value) {
  const tmp = path + "." + token() + ".tmp";
  writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  renameSync(tmp, path);
}
export function validate(c) {
  requireThat(
    c.version === 1 &&
      /^[\w-]{43}$/.test(c.password) &&
      c.connections &&
      typeof c.connections === "object" &&
      !Array.isArray(c.connections),
    "Settings are incomplete. Restore your private settings file. No data was reset.",
  );
  requireThat(
    Number.isInteger(c.port) && c.port >= 1024 && c.port <= 65535,
    "Choose a port from 1024 to 65535.",
  );
  requireThat(
    typeof c.zone === "string" && /^[A-Za-z0-9_+/-]+$/.test(c.zone),
    "Invalid journal time zone.",
  );
  try {
    new Intl.DateTimeFormat("en", { timeZone: c.zone });
  } catch {
    throw new UserError("Use an IANA time zone or UTC.");
  }
  if (c.origin) {
    const url = new URL(c.origin);
    requireThat(
      url.origin === c.origin && url.protocol === "https:",
      "Use an HTTPS origin without a path or trailing slash.",
    );
  }
  requireThat(!c.passkeys || c.origin, "Passkeys require an HTTPS origin with this launcher.");
  return c;
}
export function load(fix = false) {
  checkHome();
  requireThat(existsSync(configPath), "No settings found. Run npm start or npm run doctor -- --fix.");
  protect(home, fix);
  protect(configPath, fix);
  for (const file of [data, database, snapshots, join(data, "photos")])
    if (existsSync(file)) protect(file, fix);
  try {
    return validate(read(configPath));
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError("Cannot parse settings.json. Restore a valid private copy. Nothing was reset.");
  }
}
export function initialize(fix = false, zone) {
  checkHome();
  if (existsSync(configPath)) return load(fix);
  requireThat(
    !existsSync(database) && !existsSync(join(home, "journal-home")),
    "Missing settings for an existing journal. Recover settings or restore a snapshot into an empty home.",
  );
  folder(home);
  const settings = validate({
    version: 1,
    password: token(),
    port: Number(process.env.DIGEST_PORT || 4310),
    zone: zone || process.env.DIGEST_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    connections: {},
  });
  writeFileSync(configPath, JSON.stringify(settings, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  save(join(home, "journal-home"), { version: 1 });
  console.log("Created your private journal settings. Save the password in your password manager.");
  if (process.stdout.isTTY) console.log("Username digest\nPassword " + settings.password);
  else console.log("Run npm run password in a private terminal to see your login.");
  return settings;
}

// Only pass selected options to children. Never pick up a shell API key or another deployment's database.
export function baseEnv(c) {
  const env = { NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_DIGEST_TIMEZONE: c.zone, TZ: c.zone };
  for (const k of [
    "PATH",
    "HOME",
    "USER",
    "LANG",
    "TMPDIR",
    "TERM",
    "CI",
    "NO_COLOR",
    "NODE_EXTRA_CA_CERTS",
  ])
    if (process.env[k]) env[k] = process.env[k];
  return env;
}
export const dataEnv = (c) => ({ ...baseEnv(c), DIGEST_DATA_DIR: data, DIGEST_OWNER_ID: owner });
export const origin = (c) => c.origin || "http://127.0.0.1:" + c.port;
export function serverEnv(c) {
  const x = c.connections;
  const env = {
    ...dataEnv(c),
    DIGEST_LOGIN_SHA256: hash(c.password),
    DIGEST_WEB_ORIGIN: origin(c),
    DIGEST_PASSKEY_ENABLED: c.passkeys ? "1" : "0",
    DIGEST_CONNECTIONS: Object.keys(x).join(","),
  };
  if (x.codex) env.DIGEST_CODEX_PHOTO_REVIEW = "1";
  else if (x.ai) env.OPENAI_API_KEY = x.ai;
  if (x.mcp) env.DIGEST_BRIDGE_MCP_SHA256 = x.mcp;
  if (x.air) env.DIGEST_AIR_SHA256 = x.air;
  if (x.foodmarble) env.DIGEST_FOODMARBLE_SHA256 = x.foodmarble;
  if (x.foodmarble && c.foodMarbleFrom)
    env.DIGEST_FOODMARBLE_FROM = new Date(c.foodMarbleFrom).toISOString();
  if (x.allergens) [env.DIGEST_AIRMINE_URL, env.DIGEST_AIRMINE_LABEL] = x.allergens;
  if (x.pollen) env.DIGEST_POLLEN_CITY = x.pollen;
  if (c.oauth) {
    requireThat(
      c.origin &&
        c.oauth.issuer?.startsWith("https://") &&
        c.oauth.introspection?.startsWith("https://") &&
        c.oauth.basic &&
        c.oauth.subject,
      "Complete OAuth settings or remove the oauth block.",
    );
    Object.assign(env, {
      DIGEST_MCP_RESOURCE: c.origin + "/mcp",
      DIGEST_OAUTH_ISSUER: c.oauth.issuer,
      DIGEST_OAUTH_INTROSPECTION: c.oauth.introspection,
      DIGEST_OAUTH_INTROSPECTION_BASIC: c.oauth.basic,
      DIGEST_MCP_SUBJECT: c.oauth.subject,
    });
  }
  return env;
}
