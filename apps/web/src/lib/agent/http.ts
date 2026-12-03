import "server-only";

import { KVJOB_MEDIA_LEFT_OUT_HEADER } from "@/lib/suite/kvjob-media-left-out";
import { AgentError } from "./auth";

export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const MAX_BODY_BYTES = 65_536;

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function agentHeaders(request: Request) {
  const headers = new Headers({ "Cache-Control": "private, no-store", Vary: "Origin" });
  const origin = request.headers.get("Origin");
  if (origin && isAllowedOrigin(request)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, MCP-Protocol-Version, X-Walkthru-WebMCP");
    headers.set("Access-Control-Expose-Headers", `Content-Disposition, WWW-Authenticate, ${KVJOB_MEDIA_LEFT_OUT_HEADER}`);
  }
  return headers;
}

export function isAllowedOrigin(request: Request) {
  const origin = request.headers.get("Origin");
  if (origin === null || origin === new URL(request.url).origin) return true;
  if (origin === "null") return false;
  return (process.env.WALKTHRU_AGENT_ALLOWED_ORIGINS ?? "").split(",")
    .some((allowed) => allowed.trim() !== "" && allowed.trim() === origin);
}

export function rejectOrigin(request: Request) {
  if (!isAllowedOrigin(request)) throw new AgentError(403, "Origin is not allowed.");
}

export function agentOptions(request: Request) {
  const headers = agentHeaders(request);
  return new Response(null, { status: isAllowedOrigin(request) ? 204 : 403, headers });
}

export async function readAgentJson(request: Request): Promise<unknown> {
  if (request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    throw new AgentError(415, "Content-Type must be application/json.");
  }
  if (!request.body) throw new SyntaxError("Missing JSON body.");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let json = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new AgentError(413, "JSON body exceeds 64 KiB.");
      }
      json += decoder.decode(value, { stream: true });
    }
    return JSON.parse(json + decoder.decode());
  } catch (error) {
    if (error instanceof TypeError) {
      throw new SyntaxError("Invalid UTF-8 JSON body.");
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export function agentErrorResponse(request: Request, error: unknown) {
  const headers = agentHeaders(request);
  const status = error instanceof AgentError ? error.status : error instanceof SyntaxError ? 400 : 500;
  const message = error instanceof AgentError ? error.message : status === 400 ? "Invalid JSON." : "Walkthru could not complete the request.";
  if (status === 401) headers.set("WWW-Authenticate", 'Bearer realm="Walkthru"');
  return Response.json({ error: message }, { status, headers });
}
