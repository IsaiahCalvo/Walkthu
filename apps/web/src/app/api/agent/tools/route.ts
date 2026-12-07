import { AgentError, authenticateAgent } from "@/lib/agent/auth";
import { executeAgentTool } from "@/lib/agent/dispatch";
import { agentErrorResponse, agentHeaders, agentOptions, isObject, readAgentToolJson, rejectOrigin } from "@/lib/agent/http";
import { isAgentToolName, isReadTool, toolResult } from "@/lib/agent/tools";

export const OPTIONS = agentOptions;

export async function POST(request: Request) {
  try {
    rejectOrigin(request);
    const actor = await authenticateAgent(request, true);
    const body = await readAgentToolJson(request, (value) => isObject(value) && value.name === "walkthru_upload_recording");
    if (!isObject(body) || !isAgentToolName(body.name)) throw new AgentError(400, "Unknown or missing tool name.");
    if (!actor.canWrite && !isReadTool(body.name)) {
      const headers = agentHeaders(request);
      headers.set("WWW-Authenticate", 'Bearer error="insufficient_scope", scope="write"');
      return Response.json({ error: "This token has read access only.", code: "insufficient_scope", scope: "write" }, { status: 403, headers });
    }
    const value = await executeAgentTool(actor, body.name, body.arguments === undefined ? {} : body.arguments, new URL(request.url).origin);
    return Response.json(toolResult(value), { headers: agentHeaders(request) });
  } catch (error) {
    return agentErrorResponse(request, error);
  }
}
