export const MCP_METADATA_PATH = "/.well-known/oauth-protected-resource/api/mcp";
export const MCP_METADATA_ALIAS = "/.well-known/oauth-protected-resource/mcp";

export function resourceMetadataUrl(request: Request): string {
  return new URL(MCP_METADATA_PATH, request.url).href;
}

export function GET(request: Request): Response {
  return Response.json({
    resource: new URL("/api/mcp", request.url).href,
    authorization_servers: ["https://cvamwtpsuvxvjdnotbeg.supabase.co/auth/v1"],
    bearer_methods_supported: ["header"],
    scopes_supported: ["read", "write"],
  }, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=300",
    },
  });
}
