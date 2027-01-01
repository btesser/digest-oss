import { spawnSync } from "node:child_process";
import { airBatch, importAir } from "../lib/air.mts";
import { sqlite } from "../db/sqlite.mts";

const owner = process.env.DIGEST_OWNER_ID;
const python = process.env.DIGEST_LEVOIT_PYTHON;
const session = process.env.DIGEST_LEVOIT_SESSION;
if (!owner || !python || !session) throw new Error("Missing Levoit configuration");
const result = spawnSync(python, ["-B", "scripts/levoit.py", session], {
  env: {
    TZ: process.env.TZ,
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: process.env.NODE_ENV,
  },
  input: process.env.DIGEST_LEVOIT_LOGIN,
  encoding: "utf8",
  timeout: 60000,
});
if (result.status !== 0) throw new Error("Check VeSync login and purifier status");
importAir(sqlite(), owner, airBatch.parse(JSON.parse(result.stdout)));
