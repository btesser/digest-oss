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

const dates = process.argv.slice(2);
const groups = [
  ["month", ["HOURS_V_NEED", "HOURS_V_NEEDED_PERCENT", "SLEEP_DEBT_POST", "VO2_MAX", "WEIGHT"]],
  ["month", ["BODY_COMPOSITION", "STRESS", "STRESS_DURING_SLEEP", "STRESS_DURING_NON_STRAIN", "STEPS"]],
  ["week", ["HR_ZONES_1_3", "HR_ZONES_4_5", "STRENGTH_ACTIVITY_TIME"]],
];

try {
  for (const item of dates) {
    const [end_date, which] = item.split(":");
    for (const [window, metrics] of groups) {
      if (which !== window) continue;
      {
        try {
          const x = await get("trend_pack", { end_date, window, metrics, include_points: true });
          for (const t of x.trends)
            console.log(JSON.stringify({ end_date, metric: t.metric, unit: t.unit, points: t.points }));
          if (x.trends.length !== metrics.length) throw Error("Incomplete trend response");
        } catch (e) {
          throw e;
        }
      }
      await new Promise((r) => setTimeout(r, 2400));
    }
  }
} finally {
  await c.close();
}
