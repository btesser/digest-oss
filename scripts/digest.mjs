import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, readdirSync, accessSync, constants } from "node:fs";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { createHash } from "node:crypto";
import {
  root,
  home,
  database,
  configPath,
  data,
  folder,
  initialize,
  load,
  origin,
  requireThat,
  UserError,
  checkHome,
  baseEnv,
  serverEnv,
  dataEnv,
  read,
  hash,
  save,
  token,
} from "./home.mjs";
import { inspect, checkFiles, snapshot, restore } from "./storage.mjs";
import { service } from "./service.mjs";
import { configure, sync, checkConnections } from "./connections.mjs";

process.umask(0o077);
process.chdir(root);
const [action = "start", option, file] = process.argv.slice(2);
const next = "node_modules/next/dist/bin/next";
const stamp = "node_modules/.digest-install";
const buildStamp = ".next/digest-build";
const lock = () => hash(readFileSync("package-lock.json"));
function matches(path, expected) {
  return existsSync(path) && readFileSync(path, "utf8") === expected;
}
function installed() {
  const pkg = read("package.json");
  return (
    existsSync(next) &&
    matches(stamp, lock()) &&
    Object.entries({ ...pkg.dependencies, ...pkg.devDependencies }).every(([name, version]) => {
      try {
        return read("node_modules/" + name + "/package.json").version === version;
      } catch {
        return false;
      }
    })
  );
}
function signature(c) {
  const digest = createHash("sha256").update(lock()).update(c.zone).update(process.versions.node);
  for (const dir of ["app", "lib", "components", "db", "public"]) {
    for (const path of readdirSync(dir, { recursive: true }).sort()) {
      if (/\.(ts|tsx|mts|css|svg|js|png|webmanifest)$/.test(path))
        digest.update(path).update(readFileSync(join(dir, path)));
    }
  }
  for (const path of ["proxy.ts", "next.config.ts", "postcss.config.mjs", "tsconfig.json"])
    digest.update(readFileSync(path));
  return digest.digest("hex");
}
function built(c) {
  return existsSync(".next/BUILD_ID") && existsSync(".next/server") && matches(buildStamp, signature(c));
}
function run(program, args, env, message, quiet = false) {
  const result = spawnSync(program, args, { env, stdio: quiet ? "ignore" : "inherit" });
  requireThat(result.status === 0, message);
}
function install(c) {
  console.log("Installing pinned dependencies with npm…");
  run(
    "npm",
    ["ci", "--ignore-scripts", "--no-audit", "--no-fund", "--include=dev"],
    baseEnv(c),
    "Installation failed. Check Node, npm and network access, then retry npm start.",
  );
  writeFileSync(stamp, lock());
}
function build(c) {
  console.log("Building Digest for this installation…");
  run(
    process.execPath,
    [next, "build"],
    baseEnv(c),
    "Build failed. Check Node and free disk space, then run npm run build.",
  );
  writeFileSync(buildStamp, signature(c));
}
async function setup({ fix = false, forceBuild = false, dev = false } = {}) {
  const c = initialize(fix);
  if (!installed()) install(c);
  if (!existsSync(database)) {
    requireThat(
      !existsSync(join(home, "initialized")),
      "Journal database missing. Restore a backup into a fresh DIGEST_HOME.",
    );
    folder(data);
  }
  const fresh = !existsSync(database);
  const pending = fresh || inspect().length > 0;
  if (pending) {
    if (!fresh) await snapshot(c);
    console.log("Applying journal migrations…");
    run(
      process.execPath,
      ["scripts/migrate.mts"],
      dataEnv(c),
      "Migration failed. Check npm run doctor. Your data was not reset.",
      true,
    );
    requireThat(!inspect().length, "Incomplete migration. Check npm run doctor.");
  }
  if (!existsSync(join(home, "initialized"))) save(join(home, "initialized"), { version: 1 });
  if (!dev && (forceBuild || !built(c))) build(c);
  return c;
}

async function available(port) {
  return new Promise((resolve) => {
    const test = createServer();
    test.once("error", () => resolve(false));
    test.listen(port, "127.0.0.1", () => test.close(() => resolve(true)));
  });
}
async function doctor() {
  let errors = 0;
  function report(ok, message) {
    console.log((ok ? "OK    " : "FIX   ") + message);
    if (!ok) errors++;
  }
  report(true, "Supported Node runtime");
  const deps = installed();
  report(
    deps,
    deps ? "Pinned packages installed" : "Packages missing or stale. Run npm run doctor -- --fix.",
  );
  const c = load();
  serverEnv(c);
  report(true, "Private settings and permissions");
  const ready = built(c);
  report(ready, ready ? "Application built" : "Build missing or out of date. Run npm run doctor -- --fix.");
  try {
    const pending = inspect();
    report(
      !pending.length,
      pending.length ? "Migrations pending. Run npm run doctor -- --fix." : "SQLite integrity and schema",
    );
    accessSync(data, constants.W_OK);
    accessSync(database, constants.W_OK);
    checkFiles();
    report(true, "Writable journal and referenced photos");
  } catch (e) {
    report(
      false,
      e instanceof UserError ? e.message : "Storage check failed. Check permissions and backups.",
    );
  }
  if (await available(c.port)) report(true, "Local port available. Start with npm start.");
  else {
    let ok = false;
    try {
      // Never send a password to an unidentified local listener.
      const res = await fetch("http://127.0.0.1:" + c.port + "/api/journal", {
        redirect: "manual",
        signal: AbortSignal.timeout(2000),
      });
      ok =
        res.status === 401 &&
        (c.passkeys || res.headers.get("www-authenticate")?.includes("Private Digest"));
      await res.body?.cancel();
    } catch {}
    report(
      ok,
      ok
        ? "Local server rejects anonymous journal requests"
        : "Port busy or sign-in check failed. Stop the conflicting service or change port in settings.json.",
    );
  }
  checkConnections(c, report);
  if (!Object.keys(c.connections).length) report(true, "Optional connections off");
  if (errors) process.exitCode = 1;
  else console.log("Digest checks passed.");
}

async function serve(dev) {
  const c = initialize();
  requireThat(await available(c.port), "Port in use. Run npm run doctor to check for a running copy.");
  await setup({ dev });
  const child = spawn(
    process.execPath,
    [next, dev ? "dev" : "start", "--hostname", "127.0.0.1", "--port", String(c.port)],
    { env: serverEnv(c), stdio: "inherit" },
  );
  let busy = false;
  async function maintenance() {
    if (busy || dev) return;
    busy = true;
    try {
      await snapshot(c, true);
      await sync(c, true);
    } catch {
      console.error("Maintenance failed. Run npm run doctor and check backup storage.");
    } finally {
      busy = false;
    }
  }
  const interval = setInterval(maintenance, 5 * 60000);
  const initial = setTimeout(maintenance, 10000);
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => child.kill(signal));
  console.log(
    "Open " + origin(c) + " · sign in as digest · npm run password shows your login in a terminal.",
  );
  const exit = await new Promise((resolve, reject) => {
    child.once("exit", resolve);
    child.once("error", reject);
  }).finally(() => {
    clearInterval(interval);
    clearTimeout(initial);
  });
  process.exitCode = exit ?? 0;
}
function localImport(c) {
  const types = ["labs", "lab-notes", "whoop", "lingo", "foodmarble", "air", "measurements"];
  requireThat(
    types.includes(option) && file && existsSync(file),
    "Use npm run import -- <" + types.join("|") + "> /path/to/file",
  );
  const path = resolve(file);
  const env = dataEnv(c);
  const message = "Import failed. Check file format in docs/connections.md and Python 3.10+ for WHOOP.";
  if (option === "whoop") run("python3", ["scripts/import-whoop-export.py", path], env, message, true);
  else if (option === "labs") run(process.execPath, ["scripts/import-labs.mts", path], env, message, true);
  else if (option === "lab-notes") {
    const result = spawnSync(process.execPath, ["scripts/import-lab-notes.mts"], {
      input: readFileSync(path),
      env,
    });
    requireThat(result.status === 0, message);
  } else run(process.execPath, ["scripts/import.mjs", option, path], env, message, true);
  console.log("Import completed. Refresh the journal to see changes.");
}

async function main() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  requireThat(major > 24 || (major === 24 && minor >= 12), "Install Node 24.12 or later with npm.");
  requireThat(process.platform !== "win32", "Use a Linux checkout under WSL on Windows.");
  requireThat(
    !readdirSync(root).some((p) => /^\.env($|\.)/.test(p)),
    "Move .env files out of this checkout. Use npm run connect to keep credentials private.",
  );
  checkHome();
  switch (action) {
    case "start":
    case "dev":
      return serve(action === "dev");
    case "setup":
    case "build":
      requireThat(
        await available(initialize().port),
        "Stop Digest first or check the configured port with npm run doctor.",
      );
      await setup({ forceBuild: action === "build" });
      console.log("Ready. Run npm start.");
      break;
    case "doctor":
      if (option === "--fix") {
        const c = initialize(true);
        requireThat(
          await available(c.port),
          "Stop the server before repair. Run npm run doctor for read-only checks.",
        );
        await setup({ fix: true });
      }
      return doctor();
    case "phone":
      return (await import("./phone.mjs")).configurePhone(option);
    case "password": {
      const c = load();
      requireThat(process.stdout.isTTY, "Show the password only in a private terminal.");
      if (option === "--rotate") {
        c.password = token();
        save(configPath, c);
        console.log("Restart Digest to activate the new password. Existing passkeys are unchanged.");
      }
      console.log("Username digest\nPassword " + c.password);
      break;
    }
    case "service":
      if (option === "install") {
        const c = load();
        requireThat(await available(c.port), "Stop the current server before installing the service.");
        await setup();
      }
      return service(option);
    case "connect":
    case "disconnect":
      return configure(load(), option, action === "disconnect");
    case "backup":
      return snapshot(load());
    case "restore":
      return restore(option);
    case "sync":
      requireThat(existsSync(database), "Missing journal. Check npm run doctor before importing.");
      if (!(await sync(load(), false, option))) process.exitCode = 1;
      break;
    case "import":
      requireThat(existsSync(database), "Missing journal. Check npm run doctor before importing.");
      return localImport(load());
    case "update": {
      const c = load();
      requireThat(await available(c.port), "Stop Digest before updating.");
      const git = (args) => spawnSync("git", args, { encoding: "utf8" });
      const status = git(["status", "--porcelain"]);
      requireThat(
        status.status === 0 && !status.stdout,
        "A clean Git clone is required for updates. Save your local changes first.",
      );
      await snapshot(c);
      run(
        "git",
        ["pull", "--ff-only"],
        process.env,
        "Cannot fast-forward. Check the configured remote and local changes.",
      );
      run(
        process.execPath,
        ["scripts/digest.mjs", "setup"],
        process.env,
        "Update needs attention. Run npm run doctor.",
      );
      break;
    }
    default:
      throw new UserError("Unknown command. See README.md.");
  }
}
main().catch((e) => {
  console.error(
    e instanceof UserError
      ? e.message
      : "Digest could not finish. Check your private directory, permissions and free space. See docs/maintenance.md.",
  );
  process.exitCode = 1;
});
