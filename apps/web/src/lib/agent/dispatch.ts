import "server-only";

import { AgentError, type AgentActor } from "./auth";
import * as recordings from "./recordings";
import * as templates from "./templates";
import { addFloorFromBase64 } from "./floors";
import * as walkthroughs from "./walkthroughs";
import { agentToolSchemas, isReadTool, type AgentToolName, type ToolInput } from "./tools";

type Handler<T extends AgentToolName> = (actor: AgentActor, input: ToolInput<T>, origin: string) => unknown;

const handlers: { [T in AgentToolName]: Handler<T> } = {
  walkthru_whoami: (actor) => ({
    userId: actor.userId,
    authentication: actor.credential === "shared-jwt" ? "shared" : actor.credential,
    scopes: actor.canWrite ? ["read", "write"] : ["read"],
  }),
  walkthru_list_templates: templates.listTemplates,
  walkthru_get_template: templates.getTemplate,
  walkthru_create_template: templates.createTemplate,
  walkthru_update_template: templates.updateTemplate,
  walkthru_delete_template: templates.deleteTemplate,
  walkthru_upsert_category: templates.upsertCategory,
  walkthru_delete_category: templates.deleteCategory,
  walkthru_list_walkthroughs: walkthroughs.listWalkthroughs,
  walkthru_get_walkthrough: walkthroughs.getWalkthrough,
  walkthru_create_walkthrough: walkthroughs.createWalkthrough,
  walkthru_add_floor: addFloorFromBase64,
  walkthru_list_nodes: walkthroughs.listNodes,
  walkthru_create_node: walkthroughs.createNode,
  walkthru_update_node: walkthroughs.updateNode,
  walkthru_delete_node: walkthroughs.deleteNode,
  walkthru_upsert_node_note: walkthroughs.upsertNodeNote,
  walkthru_list_recordings: recordings.listRecordings,
  walkthru_get_transcript_and_actions: recordings.getTranscriptAndActions,
  walkthru_upload_recording: recordings.uploadRecording,
  walkthru_start_transcription: recordings.startTranscription,
  walkthru_export_kvjob: walkthroughs.exportKvjob,
};

export async function executeAgentTool<T extends AgentToolName>(
  actor: AgentActor, name: T, args: unknown, origin: string,
) {
  if (!actor.canWrite && !isReadTool(name)) {
    throw new AgentError(403, "This token has read access only.");
  }
  const schema = agentToolSchemas[name];
  const parsed = schema.safeParse(args);
  if (!parsed.success) {
    throw new AgentError(400, parsed.error.issues.map(({ path, message }) =>
      path.length ? `${path.join(".")}: ${message}` : message).join("; "));
  }
  // The schema and handler share the same indexed key. Zod widens safeParse
  // across the schema union even though this call uses one specific schema.
  return handlers[name](actor, parsed.data as ToolInput<T>, origin);
}
