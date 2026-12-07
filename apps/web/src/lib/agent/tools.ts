import { z } from "zod/v4";
import { MAX_TEMPLATE_NAME_LENGTH } from "@/lib/template-name-validation";

export const entityId = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  "Expected a UUID",
);
const page = {
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).max(100_000).default(0),
};
const templateId = { templateId: entityId };
const walkthroughId = { walkthroughId: entityId };
const nodeId = { ...walkthroughId, nodeId: entityId };
const categoryId = { ...templateId, categoryId: entityId };
const name = z.string().trim().min(1).max(MAX_TEMPLATE_NAME_LENGTH);
const description = z.string().trim().max(2000).nullable().optional();
const color = z.string().regex(/^#[0-9a-f]{6}$/i).nullable().optional();
const location = z.string().trim().max(200).nullable().optional();
const position = {
  floorId: entityId,
  pageIndex: z.number().int().min(0).max(2147483647),
  xPct: z.number().min(0).max(1),
  yPct: z.number().min(0).max(1),
};
export const MAX_AGENT_PREVIEW_BYTES = 300 * 1024;
export const MAX_AGENT_PREVIEW_BASE64_LENGTH = Math.ceil(MAX_AGENT_PREVIEW_BYTES / 3) * 4;
export const MAX_AGENT_PLAN_BYTES = 10 * 1024 * 1024;
export const MAX_AGENT_PLAN_BASE64_LENGTH = Math.ceil(MAX_AGENT_PLAN_BYTES / 3) * 4;

export const agentFloorMetadata = z.strictObject({
  ...walkthroughId,
  name: z.string().trim().min(1).max(200),
  levelIndex: z.number().int().min(-1_000_000).max(1_000_000).default(0),
});
export const MAX_AGENT_AUDIO_BYTES = 4 * 1024 * 1024;
export const MAX_AGENT_AUDIO_JSON_BYTES = Math.ceil(MAX_AGENT_AUDIO_BYTES / 3) * 4 + 4096;
const recordingId = { ...walkthroughId, recordingId: entityId };

const categoryReference = { nodeTypeId: entityId.nullable().optional() };

export const agentToolSchemas = {
  walkthru_whoami: z.strictObject({}),
  walkthru_list_templates: z.strictObject(page),
  walkthru_get_template: z.strictObject(templateId),
  walkthru_create_template: z.strictObject({ name, description, organizationId: entityId.optional() }),
  walkthru_update_template: z.strictObject({ ...templateId, name: name.optional(), description }),
  walkthru_delete_template: z.strictObject(templateId),
  walkthru_upsert_category: z.strictObject({
    ...templateId,
    categoryId: entityId.optional(),
    name,
    color,
    fillColor: color,
    icon: z.string().trim().max(2, "Category glyph must be at most 2 characters.").nullable().optional(),
    fields: z.record(z.string(), z.json()).optional(),
    defaults: z.record(z.string(), z.json()).optional(),
  }),
  walkthru_delete_category: z.strictObject(categoryId),
  walkthru_list_walkthroughs: z.strictObject(page),
  walkthru_get_walkthrough: z.strictObject(walkthroughId),
  walkthru_create_walkthrough: z.strictObject({
    name: z.string().trim().min(1).max(200),
    address: z.string().trim().max(500).nullable().optional(),
    status: z.enum(["draft", "field-ready", "capturing", "review"]).default("draft"),
    organizationId: entityId.optional(),
  }),
  walkthru_add_floor: agentFloorMetadata.extend({
    fileName: z.string().trim().min(1).max(255),
    mimeType: z.enum(["application/pdf", "image/png", "image/jpeg", "image/webp"]),
    base64: z.string().min(1).max(MAX_AGENT_PLAN_BASE64_LENGTH),
    previewBase64: z.string().min(1).max(MAX_AGENT_PREVIEW_BASE64_LENGTH).optional(),
  }),
  walkthru_list_nodes: z.strictObject({ ...walkthroughId, ...page, floorId: entityId.optional() }),
  walkthru_create_node: z.strictObject({
    ...walkthroughId,
    ...position,
    ...categoryReference,
    location,
    clientId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/).optional(),
  }),
  walkthru_update_node: z.strictObject({
    ...nodeId,
    ...z.object(position).partial().shape,
    ...categoryReference,
    title: z.string().trim().min(1).max(200).optional(),
    location,
  }),
  walkthru_delete_node: z.strictObject(nodeId),
  walkthru_upsert_node_note: z.strictObject({
    ...nodeId,
    text: z.string().max(32_000),
    expectedVersion: z.number().int().min(0).max(2147483647).optional(),
  }),
  walkthru_list_recordings: z.strictObject({ ...walkthroughId, ...page }),
  walkthru_get_transcript_and_actions: z.strictObject(recordingId),
  walkthru_upload_recording: z.strictObject({
    ...walkthroughId,
    nodeId: entityId.optional(),
    mimeType: z.enum(["audio/mp4", "audio/x-m4a", "audio/aac", "audio/mpeg", "audio/wav", "audio/webm"]),
    durationMs: z.number().int().min(1).max(86_400_000),
    base64: z.string().min(1).max(Math.ceil(MAX_AGENT_AUDIO_BYTES / 3) * 4),
  }),
  walkthru_start_transcription: z.strictObject({
    ...recordingId, mode: z.enum(["auto", "offline", "cloud"]).optional(),
  }),
  walkthru_export_kvjob: z.strictObject(walkthroughId),
};

export type AgentToolName = keyof typeof agentToolSchemas;
export type ToolInput<T extends AgentToolName> = z.output<(typeof agentToolSchemas)[T]>;

const toolDetails = {
  walkthru_whoami: ["Read the active Walkthru identity and its access scope.", "read"],
  walkthru_list_templates: ["List templates you can access with pagination.", "read"],
  walkthru_get_template: ["Read a template and its Categories.", "read"],
  walkthru_create_template: ["Create a personal or company template.", "create"],
  walkthru_update_template: ["Rename a template or change its description.", "update"],
  walkthru_delete_template: ["Delete a template. Its Categories remain in your library.", "delete"],
  walkthru_upsert_category: ["Create or update a template Category. Icon sets its glyph. Fields and defaults are JSON objects.", "update"],
  walkthru_delete_category: ["Delete a Category from its template.", "delete"],
  walkthru_list_walkthroughs: ["List walkthroughs you can access with pagination.", "read"],
  walkthru_get_walkthrough: ["Read a walkthrough and its floors. Use list_nodes to read its nodes.", "read"],
  walkthru_create_walkthrough: ["Create a walkthrough without a floor plan. Use walkthru_add_floor before placing nodes.", "create"],
  walkthru_add_floor: ["Add a floor from a base64 PDF, PNG, JPEG or WebP. For files that exceed the 64 KiB MCP request limit, use the agent floors upload route.", "create"],
  walkthru_list_nodes: ["List a walkthrough's nodes with pagination and an optional floor filter.", "read"],
  walkthru_create_node: ["Place an automatically named node on a floor. Page indexes are zero-based and coordinates run from 0 to 1.", "create"],
  walkthru_update_node: ["Edit a node's title, floor, position, Category or Location.", "update"],
  walkthru_delete_node: ["Delete a node and its attached notes and media from the walkthrough.", "delete"],
  walkthru_upsert_node_note: ["Create or replace a node's typed note. Pass expectedVersion to guard against concurrent edits.", "update"],
  walkthru_list_recordings: ["List owned audio recordings and transcription status.", "read"],
  walkthru_get_transcript_and_actions: ["Read a recording's transcript, meeting summary, next steps and action items.", "read"],
  walkthru_upload_recording: ["Upload up to 4 MiB of base64 audio to a walkthrough, optionally linked to a node.", "create"],
  walkthru_start_transcription: ["Run transcription and meeting notes for an uploaded recording.", "create"],
  walkthru_export_kvjob: ["Get an authenticated .kvjob download URL and a list and count of nodes left out because they have no Category.", "read"],
} satisfies Record<AgentToolName, [string, "read" | "create" | "update" | "delete"]>;

export function isAgentToolName(value: unknown): value is AgentToolName {
  return typeof value === "string" && Object.hasOwn(agentToolSchemas, value);
}

export const agentTools = Object.keys(agentToolSchemas).filter(isAgentToolName).map((name) => {
  const [description, operation] = toolDetails[name];
  return {
    name,
    description,
    inputSchema: z.toJSONSchema(agentToolSchemas[name], { target: "draft-7", io: "input" }),
    annotations: {
      readOnlyHint: operation === "read",
      destructiveHint: operation === "delete" || operation === "update",
      idempotentHint: operation === "update" && name !== "walkthru_upsert_category" && name !== "walkthru_upsert_node_note",
      openWorldHint: false,
    },
  };
});

export function isReadTool(name: AgentToolName) {
  return toolDetails[name][1] === "read";
}

export function toolResult(value: unknown, isError = false) {
  return {
    content: [{ type: "text", text: isError ? String(value) : JSON.stringify(value) }],
    ...(isError ? { isError } : {}),
  };
}
