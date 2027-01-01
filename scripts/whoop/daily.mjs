import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const c = new Client({ name: "digest-sync", version: "1" });
await c.connect(
  new StreamableHTTPClientTransport(new URL("http://127.0.0.1:3000/mcp"), {
    requestInit: { headers: { Authorization: "Bearer " + process.env.MCP_AUTH_TOKEN } },
  }),
);
async function get(name, args) {
  let r = await c.callTool({ name: "whoop_" + name, arguments: args });
  let s = r.content[0].text;
  if (r.isError) throw Error("Totem request failed");
  return JSON.parse(s);
}

try {
  for (const date of process.argv.slice(2)) {
    const sleep = await get("sleep", { date });
    if (sleep.date !== date) throw Error("Unexpected sleep date");
    console.log(JSON.stringify({ date, sleep: { ended_at: sleep.ended_at, sleep_hr: sleep.sleep_hr } }));
    await new Promise((r) => setTimeout(r, 1100));
  }
} finally {
  await c.close();
}
