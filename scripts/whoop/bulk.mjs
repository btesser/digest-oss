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
  const seen = new Set();
  for (const key of ["activity/sleep", "cycle", "recovery", "activity/workout"]) {
    let nextToken;
    do {
      const query = {
        limit: 25,
        ...(process.argv[2] ? { start: process.argv[2] } : {}),
        ...(nextToken ? { nextToken } : {}),
      };
      const x = (await get("raw", { path: "/developer/v2/" + key, query })).response;
      for (const r of x.records) {
        delete r.user_id;
        console.log(JSON.stringify({ key, r }));
      }
      nextToken = x.next_token;
      if (nextToken && seen.has(key + nextToken)) throw Error("repeated page");
      if (nextToken) seen.add(key + nextToken);
      await new Promise((r) => setTimeout(r, 250));
    } while (nextToken);
  }
} finally {
  await c.close();
}
