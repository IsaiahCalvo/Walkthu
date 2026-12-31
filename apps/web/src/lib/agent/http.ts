import "server-only";

import { KVJOB_COMMENTS_LEFT_OUT_HEADER } from "@/lib/suite/kvjob-comments-left-out";
import { KVJOB_MEDIA_LEFT_OUT_HEADER } from "@/lib/suite/kvjob-media-left-out";
import { KVJOB_MARKS_LEFT_OUT_HEADER } from "@/lib/suite/kvjob-redactions";
import { KVJOB_NODES_LEFT_OUT_HEADER } from "@/lib/suite/kvjob-nodes-left-out";
import { KVJOB_PLANS_LEFT_OUT_HEADER } from "@/lib/suite/kvjob-plans-left-out";
import { AgentError } from "./auth";
import { MAX_AGENT_AUDIO_JSON_BYTES } from "./tools";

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
    headers.set("Access-Control-Expose-Headers", `Content-Disposition, WWW-Authenticate, Retry-After, ${KVJOB_MEDIA_LEFT_OUT_HEADER}, ${KVJOB_NODES_LEFT_OUT_HEADER}, ${KVJOB_MARKS_LEFT_OUT_HEADER}, ${KVJOB_PLANS_LEFT_OUT_HEADER}, ${KVJOB_COMMENTS_LEFT_OUT_HEADER}`);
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

/** Cap actual bytes even when Content-Length is missing or wrong. */
export async function readAgentBody(request: Request, maxBytes: number, limitMessage: string) {
  if (Number(request.headers.get("Content-Length")) > maxBytes) {
    throw new AgentError(413, limitMessage);
  }
  if (!request.body) throw new AgentError(400, "Missing request body.");
  const reader = request.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new AgentError(413, limitMessage);
      }
      chunks.push(new Uint8Array(value));
    }
  } finally {
    reader.releaseLock();
  }
  return new Blob(chunks);
}

export async function readAgentJson(
  request: Request,
  maxBytes = MAX_BODY_BYTES,
  limitMessage = "JSON body exceeds 64 KiB.",
  allowLargeBody?: (value: unknown) => boolean,
): Promise<unknown> {
  if (request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    throw new AgentError(415, "Content-Type must be application/json.");
  }
  if (!request.body) throw new SyntaxError("Missing JSON body.");
  const body = await readAgentBody(request, maxBytes, limitMessage);
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await body.arrayBuffer()));
  } catch {
    if (allowLargeBody && body.size > MAX_BODY_BYTES) throw new AgentError(413, "JSON body exceeds 64 KiB.");
    throw new SyntaxError("Invalid UTF-8 JSON body.");
  }
  if (allowLargeBody && body.size > MAX_BODY_BYTES && !allowLargeBody(value)) {
    throw new AgentError(413, "JSON body exceeds 64 KiB.");
  }
  return value;
}

export function readAgentToolJson(request: Request, isAudioUpload: (value: unknown) => boolean) {
  return readAgentJson(request, MAX_AGENT_AUDIO_JSON_BYTES, "Tool request exceeds the audio upload limit.", isAudioUpload);
}

export function agentErrorResponse(request: Request, error: unknown) {
  const headers = agentHeaders(request);
  const status = error instanceof AgentError ? error.status : error instanceof SyntaxError ? 400 : 500;
  const message = error instanceof AgentError ? error.message : status === 400 ? "Invalid JSON." : "Walkthru could not complete the request.";
  if (status === 401) headers.set("WWW-Authenticate", 'Bearer realm="Walkthru"');
  return Response.json({ error: message }, { status, headers });
}
