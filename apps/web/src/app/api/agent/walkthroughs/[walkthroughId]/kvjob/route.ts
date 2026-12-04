import { AgentError, authenticateAgent } from "@/lib/agent/auth";
import { authorizedWalk } from "@/lib/agent/data";
import { agentErrorResponse, agentHeaders, agentOptions, rejectOrigin } from "@/lib/agent/http";
import { entityId } from "@/lib/agent/tools";
import { walkPackageResponse } from "@/lib/suite/walk-package-response";

export const OPTIONS = agentOptions;

export async function GET(request: Request, context: { params: Promise<{ walkthroughId: string }> }) {
  try {
    rejectOrigin(request);
    const actor = await authenticateAgent(request, true);
    const id = entityId.safeParse((await context.params).walkthroughId);
    if (!id.success) throw new AgentError(400, "walkthroughId must be a UUID.");
    const walk = await authorizedWalk(actor, id.data);
    const response = await walkPackageResponse(actor.db, walk.id, agentHeaders(request),
      actor.credential === "shared" ? actor.userId : undefined);
    if (!response) throw new AgentError(404, "Walkthrough not found.");
    return response;
  } catch (error) {
    return agentErrorResponse(request, error);
  }
}
