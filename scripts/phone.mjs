import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { configPath, database, load, requireThat, save, validate } from "./home.mjs";

function revokePhones() {
  if (!existsSync(database)) return;
  const db = new DatabaseSync(database);
  try {
    db.exec("PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE");
    for (const table of ["digest_phones", "digest_phone_pairing"]) {
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE name=?").get(table))
        db.exec("DELETE FROM " + table);
    }
    db.exec("COMMIT");
  } finally {
    db.close();
  }
}

export function configurePhone(option) {
  const c = load();
  if (option === "--revoke-all") {
    revokePhones();
    console.log("Disconnected all phones and cancelled pending pairing.");
    return;
  }
  if (!option) {
    console.log(
      c.origin
        ? "Open your HTTPS journal and choose Connections → Pair a phone."
        : "Point a private HTTPS proxy at http://127.0.0.1:" +
            c.port +
            " and run npm run phone -- https://YOUR-HOST",
    );
    console.log(
      "See mobile/README.md for setup. Use npm run phone -- --revoke-all to disconnect every phone.",
    );
    return;
  }
  const local = option === "--local";
  const url = !local && URL.parse(option);
  requireThat(
    local ||
      (url &&
        url.protocol === "https:" &&
        url.href === url.origin + "/" &&
        !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)),
    "Use a phone-reachable HTTPS origin without credentials, path, query or fragment.",
  );
  const origin = local ? undefined : url.origin;
  if (c.origin !== origin) {
    requireThat(
      !c.passkeys && !c.oauth,
      "Your existing passkeys or OAuth depend on the current origin. Keep that address for pairing.",
    );
    const next = validate({ ...c, origin });
    revokePhones();
    save(configPath, next);
  }
  console.log(
    local
      ? "Restart Digest to use loopback. Disable your HTTPS proxy separately."
      : "Restart Digest, open it at the HTTPS address, then choose Connections → Pair a phone.",
  );
}
