export function GET() {
  const resource = process.env.DIGEST_MCP_RESOURCE;
  const issuer = process.env.DIGEST_OAUTH_ISSUER;
  if (!resource?.startsWith("https://") || !issuer?.startsWith("https://")) {
    return new Response(null, { status: 404 });
  }
  return Response.json({
    resource,
    authorization_servers: [issuer],
    scopes_supported: ["digest:mcp"],
    bearer_methods_supported: ["header"],
  });
}
