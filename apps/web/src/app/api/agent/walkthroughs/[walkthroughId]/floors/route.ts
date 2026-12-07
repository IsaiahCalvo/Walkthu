import { AgentError, authenticateAgent } from "@/lib/agent/auth";
import { executeAgentTool } from "@/lib/agent/dispatch";
import { addFloor } from "@/lib/agent/floors";
import { agentErrorResponse, agentHeaders, agentOptions, isObject, readAgentBody, readAgentJson, rejectOrigin } from "@/lib/agent/http";
import {
  agentFloorMetadata,
  MAX_AGENT_PLAN_BASE64_LENGTH,
  MAX_AGENT_PLAN_BYTES,
  MAX_AGENT_PREVIEW_BASE64_LENGTH,
  MAX_AGENT_PREVIEW_BYTES,
} from "@/lib/agent/tools";

export const OPTIONS = agentOptions;

const overhead = 16 * 1024;
const limitMessage = "Upload exceeds the 10 MiB floor plan limit and multipart or JSON overhead.";
const fields = new Set(["name", "levelIndex", "file", "preview"]);

async function readMultipart(request: Request, contentType: string) {
  const body = await readAgentBody(request, MAX_AGENT_PLAN_BYTES + MAX_AGENT_PREVIEW_BYTES + overhead, limitMessage);
  try {
    return await new Response(body, { headers: { "Content-Type": contentType } }).formData();
  } catch {
    throw new AgentError(400, "Invalid multipart floor upload.");
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ walkthroughId: string }> }) {
  try {
    rejectOrigin(request);
    const actor = await authenticateAgent(request, true);
    if (!actor.canWrite) throw new AgentError(403, "This token has read access only.");
    const { walkthroughId } = await params;
    const contentType = request.headers.get("Content-Type") ?? "";
    let result;
    if (contentType.split(";")[0]?.trim().toLowerCase() === "multipart/form-data") {
      const form = await readMultipart(request, contentType);
      for (const key of form.keys()) {
        if (!fields.has(key) || form.getAll(key).length !== 1) {
          throw new AgentError(400, `Unexpected or repeated upload field: ${key}.`);
        }
      }
      const file = form.get("file");
      const preview = form.get("preview");
      const levelIndex = form.get("levelIndex");
      const metadata = agentFloorMetadata.safeParse({
        walkthroughId, name: form.get("name"),
        levelIndex: levelIndex === null ? undefined : typeof levelIndex === "string" && /^-?\d+$/.test(levelIndex)
          ? Number(levelIndex) : NaN,
      });
      if (!metadata.success) throw new AgentError(400, metadata.error.issues.map((issue) => issue.message).join(". "));
      if (!(file instanceof Blob) || (preview !== null && !(preview instanceof Blob))) {
        throw new AgentError(400, "Provide the plan as a file and, optionally, a JPEG preview file.");
      }
      result = await addFloor(actor, metadata.data, file, preview ?? undefined);
    } else {
      const args = await readAgentJson(request, MAX_AGENT_PLAN_BASE64_LENGTH + MAX_AGENT_PREVIEW_BASE64_LENGTH + overhead, limitMessage);
      if (!isObject(args) || Object.hasOwn(args, "walkthroughId")) {
        throw new AgentError(400, "Provide JSON floor upload fields and pass walkthroughId in the URL.");
      }
      if (typeof args.base64 === "string" && args.base64.length > MAX_AGENT_PLAN_BASE64_LENGTH) {
        throw new AgentError(413, "Floor plans can be at most 10 MiB.");
      }
      result = await executeAgentTool(actor, "walkthru_add_floor", { ...args, walkthroughId }, new URL(request.url).origin);
    }
    return Response.json(result, { status: 201, headers: agentHeaders(request) });
  } catch (error) {
    return agentErrorResponse(request, error);
  }
}
