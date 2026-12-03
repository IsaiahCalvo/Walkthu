import { AgentError, authenticateAgent } from "@/lib/agent/auth";
import { executeAgentTool } from "@/lib/agent/dispatch";
import {
  agentHeaders, agentOptions, isObject, PROTOCOL_VERSIONS, readAgentJson, rejectOrigin,
} from "@/lib/agent/http";
import { agentTools, isAgentToolName, toolResult } from "@/lib/agent/tools";

const serverInfo = { name: "walkthru", version: "1.0.0" };
const capabilities = { tools: {} };

export const OPTIONS = agentOptions;

export function GET(request: Request) {
  const headers = agentHeaders(request);
  headers.append("Vary", "Accept");
  try {
    rejectOrigin(request);
  } catch {
    return Response.json({ error: "Origin is not allowed." }, { status: 403, headers });
  }
  const accept = request.headers.get("Accept") ?? "";
  if (accept.split(",").some((value) => value.split(";")[0]?.trim() === "text/event-stream")) {
    return new Response(null, { status: 405, headers });
  }
  return Response.json({
    serverInfo, capabilities, protocolVersions: PROTOCOL_VERSIONS,
    transport: "streamable-http", endpoint: "/api/mcp", authentication: "/auth.md",
  }, { headers });
}

export async function POST(request: Request) {
  const headers = agentHeaders(request);
  let id: string | number | null = null;
  const result = (value: unknown) => Response.json({ jsonrpc: "2.0", id, result: value }, { headers });
  const failure = (code: number, message: string, status = 200) =>
    Response.json({ jsonrpc: "2.0", id, error: { code, message } }, { status, headers });

  try {
    rejectOrigin(request);
    const actor = await authenticateAgent(request);
    const raw = await readAgentJson(request);
    if (!isObject(raw) || raw.jsonrpc !== "2.0" || typeof raw.method !== "string" ||
        (Object.hasOwn(raw, "id") && typeof raw.id !== "string" && typeof raw.id !== "number")) {
      return failure(-32600, "Invalid JSON-RPC request.", 400);
    }
    if (typeof raw.id === "string" || typeof raw.id === "number") id = raw.id;
    const version = request.headers.get("MCP-Protocol-Version");
    if (version && !PROTOCOL_VERSIONS.includes(version)) {
      return failure(-32600, "Unsupported MCP-Protocol-Version.", 400);
    }
    if (id === null) return new Response(null, { status: 202, headers });

    switch (raw.method) {
      case "initialize": {
        if (!isObject(raw.params) || typeof raw.params.protocolVersion !== "string" ||
            !isObject(raw.params.capabilities) || !isObject(raw.params.clientInfo) ||
            typeof raw.params.clientInfo.name !== "string" || typeof raw.params.clientInfo.version !== "string") {
          return failure(-32602, "initialize requires protocolVersion, capabilities and clientInfo.");
        }
        const requested = raw.params.protocolVersion;
        return result({
          protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
          serverInfo, capabilities,
        });
      }
      case "ping":
        return result({});
      case "tools/list":
        return result({ tools: agentTools });
      case "tools/call": {
        const params = raw.params;
        if (!isObject(params) || !isAgentToolName(params.name)) {
          return failure(-32602, "Unknown or missing tool name.");
        }
        try {
          return result(toolResult(await executeAgentTool(
            actor, params.name, params.arguments === undefined ? {} : params.arguments, new URL(request.url).origin,
          )));
        } catch (error) {
          return result(toolResult(error instanceof AgentError ? error.message : "Tool execution failed.", true));
        }
      }
      default:
        return failure(-32601, "Method not found.");
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      return failure(-32700, "Invalid JSON.", 400);
    }
    if (error instanceof AgentError) {
      if (error.status === 401) headers.set("WWW-Authenticate", 'Bearer realm="Walkthru"');
      return failure(-32000, error.message, error.status);
    }
    return failure(-32603, "Internal error.", 500);
  }
}
