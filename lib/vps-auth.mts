import { createHash, timingSafeEqual } from "node:crypto";

function matchesSecret(value: string, digest: string | undefined) {
  if (!digest || !/^[0-9a-f]{64}$/i.test(digest) || value.length < 32) return false;
  return timingSafeEqual(createHash("sha256").update(value).digest(), Buffer.from(digest, "hex"));
}

export function browserAuthorized(authorization: string | null) {
  if (!authorization?.startsWith("Basic ") || authorization.length > 1024) return false;
  const [user, password, extra] = Buffer.from(authorization.slice(6), "base64").toString().split(":");
  return user === "digest" && extra === undefined && enrollmentPasswordValid(password ?? "");
}

export function enrollmentPasswordValid(password: string) {
  return password.length <= 1024 && matchesSecret(password, process.env.DIGEST_LOGIN_SHA256);
}

export async function mcpAuthorized(authorization: string | null) {
  if (!authorization?.startsWith("Bearer ") || authorization.length > 8192) return false;
  const token = authorization.slice(7);
  const endpoint = process.env.DIGEST_OAUTH_INTROSPECTION;
  if (!endpoint)
    return matchesSecret(
      token,
      process.env.DIGEST_BRIDGE_MCP_SHA256 ?? process.env.DIGEST_STAGE_MCP_SHA256,
    );
  const resource = process.env.DIGEST_MCP_RESOURCE;
  const client = process.env.DIGEST_OAUTH_INTROSPECTION_BASIC;
  if (!endpoint.startsWith("https://") || !resource?.startsWith("https://") || !client) return false;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(4000),
      headers: {
        Authorization: `Basic ${client}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ token, token_type_hint: "access_token" }),
    });
    if (!response.ok) return false;
    const result = await response.json();
    if (!result || typeof result !== "object") return false;
    const claims = result as Record<string, unknown>;
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    return (
      claims.active === true &&
      audience.includes(resource) &&
      claims.sub === process.env.DIGEST_MCP_SUBJECT &&
      typeof claims.sub === "string" &&
      claims.sub.length > 0 &&
      typeof claims.scope === "string" &&
      claims.scope.split(" ").includes("digest:mcp") &&
      typeof claims.exp === "number" &&
      claims.exp > Date.now() / 1000
    );
  } catch {
    return false;
  }
}

// Only the FoodMarble route accepts this key. Its limited outbound feed requires a configured start date.
export function foodMarbleAuthorized(authorization: string | null) {
  return (
    !!authorization?.startsWith("Bearer ") &&
    authorization.length < 256 &&
    matchesSecret(authorization.slice(7), process.env.DIGEST_FOODMARBLE_SHA256)
  );
}

export function airAuthorized(authorization: string | null) {
  return (
    !!authorization?.startsWith("Bearer ") &&
    authorization.length < 256 &&
    matchesSecret(authorization.slice(7), process.env.DIGEST_AIR_SHA256)
  );
}
