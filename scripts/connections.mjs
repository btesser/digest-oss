import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { readFileSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import {
  baseEnv,
  dataEnv,
  home,
  hash,
  token,
  requireThat,
  UserError,
  configPath,
  save,
  read,
  protect,
} from "./home.mjs";

const providers = {
  govee: "Govee · read the current state of one cloud thermometer using an API key",
  levoit: "Levoit · sync a single purifier via VeSync and a private Python environment",
  totem: "WHOOP · read recent scores twice daily from your local Totem container",
  throne: "Throne personal API · import sessions and details every 30 minutes",
  weather: "Open-Meteo · share approximate coordinates for weather and air quality",
  pollen: "Pollen Monitor · share a supported city slug for daily estimates",
  allergens: "Airmine · fetch a supported neighborhood forecast",
  products: "Open Food Facts · send branded product names to fill missing details",
  codex: "Codex CLI · share selected photos and context on request using your CLI account",
  ai: "OpenAI API · share photos and journal context on review requests, charges may apply",
  mcp: "MCP · allow a trusted client to read and write your journal and photos",
  air: "Indoor air · accept Govee and Levoit measurements from your sender",
  foodmarble: "FoodMarble · accept readings and symptoms from your sender",
};
const intervals = {
  govee: 10,
  levoit: 10,
  totem: 720,
  throne: 30,
  weather: 60,
  pollen: 1440,
  allergens: 360,
  products: 1440,
};
const statusFile = (name) => join(home, name + "-status.json");
const venv = join(home, "levoit-venv");
const python = join(venv, "bin", "python");
const session = join(home, "vesync-session.json");
const throneFile = join(home, "throne.token");
const tokenNames = ["mcp", "air", "foodmarble"];

async function question(message, hidden = false) {
  requireThat(
    process.stdin.isTTY && process.stdout.isTTY,
    "Open a private terminal to configure this connection.",
  );
  const sink = new Writable({
    write(chunk, encoding, done) {
      done();
    },
  });
  const rl = createInterface({
    input: process.stdin,
    output: hidden ? sink : process.stdout,
    terminal: true,
    historySize: 0,
  });
  try {
    // Put the terminal in no-echo mode before displaying the prompt. A paste
    // can arrive immediately, even before the next turn of the event loop.
    requireThat(!hidden || process.stdin.isRaw, "Cannot hide input in this terminal.");
    const answer = rl.question(hidden ? "" : message + " ");
    if (hidden) process.stdout.write(message + " ");
    return (await answer).trim();
  } finally {
    rl.close();
    if (hidden) console.log();
  }
}

export function verify(name, value) {
  const valid = () => {
    if (tokenNames.includes(name)) return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
    if (name === "govee") return typeof value === "string" && value.length >= 10 && !/\s/.test(value);
    if (name === "levoit")
      return (
        Array.isArray(value) &&
        value.length === 2 &&
        value.every((v) => typeof v === "string" && v) &&
        existsSync(python)
      );
    if (name === "totem")
      return (
        typeof value === "string" &&
        /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(value) &&
        spawnSync("python3", ["--version"]).status === 0 &&
        spawnSync("docker", ["inspect", "--format", "{{.State.Running}}", value], {
          encoding: "utf8",
          timeout: 8000,
        }).stdout?.trim() === "true"
      );
    if (name === "throne") {
      protect(throneFile);
      return value === true && !!readToken();
    }
    if (name === "codex")
      return (
        value === true &&
        spawnSync("python3", ["--version"]).status === 0 &&
        spawnSync("codex", ["login", "status"], { stdio: "ignore", timeout: 8000 }).status === 0
      );
    if (name === "products") return value === true;
    if (name === "ai") return typeof value === "string" && value.length >= 16 && !/\s/.test(value);
    if (name === "pollen") return typeof value === "string" && /^[a-z0-9-]{1,100}$/.test(value);
    if (name === "allergens")
      return (
        Array.isArray(value) &&
        value.length === 2 &&
        /^https:\/\/airmine\.ai\/pollen\/[a-z0-9/-]+\/$/.test(value[0]) &&
        !!value[1]?.trim()
      );
    if (name === "weather")
      return (
        Array.isArray(value) &&
        value.length === 2 &&
        value.every(
          (v, i) =>
            typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) && Math.abs(Number(v)) <= (i ? 180 : 90),
        )
      );
    return false;
  };
  requireThat(valid(), "Invalid connection settings. Reconnect with npm run connect.");
}
function readToken() {
  return readFileSync(throneFile, "utf8").trim();
}

export async function configure(c, name, remove) {
  if (!name) {
    const choices = Object.keys(providers);
    choices.forEach((id, i) =>
      console.log(i + 1 + ". " + id + " · " + providers[id] + (c.connections[id] ? " [enabled]" : "")),
    );
    if (!process.stdin.isTTY) return;
    const choice = await question("Choose a number or press Enter to keep current settings.");
    if (!choice) return;
    name = choices[Number(choice) - 1];
  }
  requireThat(Object.hasOwn(providers, name), "Choose a connection listed by npm run connect.");
  const x = c.connections;
  if (remove) {
    delete x[name];
    if (name === "foodmarble") delete c.foodMarbleFrom;
    save(configPath, c);
    if (name === "levoit") rmSync(session, { force: true });
    if (name === "throne") rmSync(throneFile, { force: true });
  } else {
    console.log(providers[name]);
    if (x[name] && (await question("Replace current authorization? Type yes to continue.")) !== "yes")
      return;
    let value = true,
      issued;
    if (name === "govee") value = await question("Govee API key (hidden)", true);
    if (name === "levoit") {
      if (
        (await question(
          "Create a Python environment and install pyvesync 3.6.0? Type yes to continue.",
        )) !== "yes"
      )
        return;
      const opts = { env: baseEnv(c), stdio: "inherit" };
      requireThat(
        spawnSync("python3", ["-m", "venv", venv], opts).status === 0 &&
          spawnSync(
            python,
            [
              "-m",
              "pip",
              "install",
              "--disable-pip-version-check",
              "pyvesync==3.6.0",
              "aiohttp==3.14.5",
              "orjson==3.13.0",
            ],
            opts,
          ).status === 0,
        "Check Python 3.13 with venv and pip, then reconnect.",
      );
      value = [
        await question("VeSync email (hidden)", true),
        await question("VeSync password (hidden)", true),
      ];
      rmSync(session, { force: true });
    }
    if (name === "totem")
      value = (await question("Trusted running Totem container name [totem-whoop]")) || "totem-whoop";
    if (name === "weather")
      value = [await question("Approximate latitude"), await question("Approximate longitude")];
    if (name === "allergens")
      value = [
        await question("Full Airmine pollen page URL"),
        await question("Exact location name on that page"),
      ];
    if (name === "pollen") value = await question("Pollen Monitor city slug");
    if (
      name === "products" &&
      (await question("Allow daily product lookups? Type yes to continue.")) !== "yes"
    )
      return;
    if (name === "codex") {
      requireThat(!x.ai, "Disconnect ai first with npm run disconnect -- ai.");
      if ((await question("Allow reviews through the signed-in CLI? Type yes to continue.")) !== "yes")
        return;
    }
    if (name === "ai") requireThat(!x.codex, "Disconnect codex first with npm run disconnect -- codex.");
    if (name === "ai") value = await question("OpenAI API key (hidden)", true);
    if (name === "throne") {
      const key = await question("Personal API token (hidden)", true);
      requireThat(key.length >= 8 && !/\s/.test(key), "Token missing or malformed.");
      if (existsSync(throneFile)) protect(throneFile);
      writeFileSync(throneFile, key, { mode: 0o600 });
    }
    if (tokenNames.includes(name)) {
      requireThat(process.stdout.isTTY, "Use a private terminal to display a new bearer token.");
      issued = token();
      value = hash(issued);
    }
    verify(name, value);
    x[name] = value;
    save(configPath, c);
    if (issued) console.log("Save this token now. Only its hash is retained.\n" + issued);
  }
  rmSync(statusFile(name), { force: true });
  console.log("Saved. Restart Digest for changes to take effect.");
}

export function checkConnections(c, report) {
  for (const [name, value] of Object.entries(c.connections)) {
    const title = Object.hasOwn(providers, name) ? name : "unknown provider";
    try {
      verify(name, value);
      if (intervals[name] && existsSync(statusFile(name))) {
        const last = read(statusFile(name));
        requireThat(last.ok && Date.now() - last.time < intervals[name] * 3 * 60000, "Sync delayed.");
        report(true, title + " · last sync completed");
      } else report(true, title + " · configured, remote access untested");
    } catch {
      report(false, title + " · check settings and run npm run connect again");
    }
  }
}

const jobs = {
  govee: ["sync-govee"],
  levoit: ["sync-levoit"],
  totem: ["sync-totem"],
  throne: ["sync-throne", "sync-throne-details"],
  weather: ["sync-environment"],
  pollen: ["sync-pollen-history"],
  allergens: ["sync-allergens"],
  products: ["reconcile-products"],
};
export async function sync(c, automatic, selected) {
  if (selected)
    requireThat(
      Object.hasOwn(jobs, selected) && c.connections[selected],
      "Enable a supported scheduled connection first.",
    );
  let success = true;
  for (const [name, tasks] of Object.entries(jobs)) {
    const value = c.connections[name];
    if (!value || (selected && selected !== name)) continue;
    const file = statusFile(name);
    let last;
    try {
      last = read(file);
    } catch {}
    if (
      automatic &&
      last &&
      Date.now() - last.time < (last.ok ? intervals[name] : Math.min(60, intervals[name])) * 60000
    )
      continue;
    let ok = false;
    try {
      verify(name, value);
      const env = dataEnv(c);
      if (name === "throne")
        Object.assign(env, {
          DIGEST_THRONE_TOKEN_FILE: throneFile,
          DIGEST_THRONE_SYNC_INTERVAL_MINUTES: "30",
        });
      if (name === "levoit")
        Object.assign(env, {
          DIGEST_LEVOIT_PYTHON: python,
          DIGEST_LEVOIT_SESSION: session,
          DIGEST_LEVOIT_LOGIN: JSON.stringify(value),
        });
      if (name === "govee") env.DIGEST_GOVEE_KEY = value;
      if (name === "totem") env.DIGEST_TOTEM_CONTAINER = value;
      if (name === "weather") [env.DIGEST_LATITUDE, env.DIGEST_LONGITUDE] = value;
      if (name === "allergens") [env.DIGEST_AIRMINE_URL, env.DIGEST_AIRMINE_LABEL] = value;
      if (name === "pollen") env.DIGEST_POLLEN_CITY = value;
      for (const task of tasks) {
        await new Promise((resolve, reject) => {
          const child = spawn(process.execPath, ["scripts/" + task + ".mts"], {
            env,
            stdio: "ignore",
            timeout: 15 * 60 * 1000,
          });
          child.once("error", reject);
          child.once("exit", (code) => (code === 0 ? resolve() : reject(new UserError("Job failed"))));
        });
      }
      ok = true;
    } catch {
      success = false;
    }
    save(file, { ok, time: Date.now() });
    console.log(
      name + (ok ? " · sync completed" : " · sync failed. Check your connection, then run npm run sync."),
    );
  }
  return success;
}
