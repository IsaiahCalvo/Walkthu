import { AgentError, authenticateAgent } from "@/lib/agent/auth";
import { executeAgentTool } from "@/lib/agent/dispatch";
import { agentErrorResponse, agentHeaders, agentOptions, isObject, readAgentJson, rejectOrigin } from "@/lib/agent/http";
import { isAgentToolName, toolResult } from "@/lib/agent/tools";

export const OPTIONS = agentOptions;

export async function POST(request: Request) {
  try {
    rejectOrigin(request);
    const actor = await authenticateAgent(request, true);
    const body = await readAgentJson(request);
    if (!isObject(body) || !isAgentToolName(body.name)) throw new AgentError(400, "Unknown or missing tool name.");
    const value = await executeAgentTool(actor, body.name, body.arguments === undefined ? {} : body.arguments, new URL(request.url).origin);
    return Response.json(toolResult(value), { headers: agentHeaders(request) });
  } catch (error) {
    return agentErrorResponse(request, error);
  }
}
