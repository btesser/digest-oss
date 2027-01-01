import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { home, root, load, requireThat } from "./home.mjs";

const name = "local.digest.journal";
const xml = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const quote = (value) =>
  '"' +
  value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("%", "%%").replaceAll("$", "$$") +
  '"';
const path = [
  ...new Set([
    dirname(process.execPath),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
    "/usr/sbin",
    "/sbin",
  ]),
].join(":");
const program = join(root, "scripts", "launch.mjs");
export function definition(platform) {
  requireThat(!/[\r\n]/.test(root + home + process.execPath), "Use paths without newlines.");
  if (platform === "darwin")
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<plist version="1.0"><dict>',
      "<key>Label</key><string>" + name + "</string>",
      "<key>WorkingDirectory</key><string>" + xml(root) + "</string>",
      "<key>ProgramArguments</key><array>",
      ...[process.execPath, program, "start"].map((item) => "<string>" + xml(item) + "</string>"),
      "</array><key>EnvironmentVariables</key><dict>",
      "<key>PATH</key><string>" + xml(path) + "</string>",
      "<key>DIGEST_HOME</key><string>" + xml(home) + "</string></dict>",
      "<key>RunAtLoad</key><true/>",
      "<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>",
      "<key>ThrottleInterval</key><integer>60</integer>",
      "</dict></plist>",
      "",
    ].join("\n");
  return [
    "[Unit]",
    "Description=Digest private journal",
    "[Service]",
    "Type=simple",
    "UMask=0077",
    "WorkingDirectory=" + root.replaceAll("%", "%%"),
    "Environment=" + quote("PATH=" + path),
    "Environment=" + quote("DIGEST_HOME=" + home),
    "ExecStart=" + quote(process.execPath) + " " + quote(program) + " start",
    "Restart=on-failure",
    "RestartSec=60",
    "[Install]",
    "WantedBy=default.target",
    "",
  ].join("\n");
}

export function service(action) {
  const mac = process.platform === "darwin";
  requireThat(
    mac || process.platform === "linux",
    "Use launchd on macOS or a systemd user session on Linux.",
  );
  const file = join(
    homedir(),
    mac ? "Library/LaunchAgents/" + name + ".plist" : ".config/systemd/user/" + name + ".service",
  );
  const gui = "gui/" + process.getuid();
  const run = (...args) => {
    const result = spawnSync(mac ? "launchctl" : "systemctl", mac ? args : ["--user", ...args], {
      stdio: "ignore",
    });
    return result.status === 0;
  };
  const running = () => (mac ? run("print", gui + "/" + name) : run("is-active", name + ".service"));
  const stop = () => (mac ? run("bootout", gui + "/" + name) : run("disable", "--now", name + ".service"));
  const start = () =>
    mac ? run("bootstrap", gui, file) : run("daemon-reload") && run("enable", "--now", name + ".service");
  const unit = definition(process.platform);
  if (action === "status") {
    console.log(
      !existsSync(file)
        ? "Not installed"
        : running()
          ? "Service loaded. Run npm run doctor to check the port."
          : "Service inactive.",
    );
    return;
  }
  if (action === "install") {
    load();
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    if (!existsSync(file)) writeFileSync(file, unit, { flag: "wx", mode: 0o600 });
    requireThat(
      readFileSync(file, "utf8") === unit,
      "A different service definition exists. Review it before installing.",
    );
    requireThat(
      running() || start(),
      "Could not start the user service. Check launchd or systemd and use npm start.",
    );
    console.log("Login service enabled. Check npm run doctor in a few seconds.");
    return;
  }
  requireThat(action === "remove", "Use npm run service -- install, status or remove.");
  requireThat(
    existsSync(file) && readFileSync(file, "utf8") === unit,
    "No matching service file. Check the original checkout and Node path.",
  );
  requireThat(stop() || !running(), "Could not stop service. Check the user service manager.");
  unlinkSync(file);
  if (!mac) run("daemon-reload");
  console.log("Login service removed. Journal data retained.");
}
