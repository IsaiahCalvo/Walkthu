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
const categoryReference = { nodeTypeId: entityId.nullable().optional() };

export const agentToolSchemas = {
  walkthru_whoami: z.strictObject({}),
  walkthru_list_templates: z.strictObject(page),
  walkthru_get_template: z.strictObject(templateId),
  walkthru_create_template: z.strictObject({ name, description }),
  walkthru_update_template: z.strictObject({ ...templateId, name: name.optional(), description }),
  walkthru_delete_template: z.strictObject(templateId),
  walkthru_upsert_category: z.strictObject({
    ...templateId,
    categoryId: entityId.optional(),
    name,
    color,
    fillColor: color,
    icon: z.string().trim().max(32).nullable().optional(),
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
  walkthru_list_nodes: z.strictObject({ ...walkthroughId, ...page, floorId: entityId.optional() }),
  walkthru_create_node: z.strictObject({
    ...walkthroughId,
    ...position,
    ...categoryReference,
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
  walkthru_export_kvjob: z.strictObject(walkthroughId),
};

export type AgentToolName = keyof typeof agentToolSchemas;
export type ToolInput<T extends AgentToolName> = z.output<(typeof agentToolSchemas)[T]>;

const toolDetails = {
  walkthru_whoami: ["Read the active Walkthru identity and its access scope.", "read"],
  walkthru_list_templates: ["List templates you can access with pagination.", "read"],
  walkthru_get_template: ["Read a template and its Categories.", "read"],
  walkthru_create_template: ["Create a personal template.", "create"],
  walkthru_update_template: ["Rename a template or change its description.", "update"],
  walkthru_delete_template: ["Delete a template. Its Categories remain in your library.", "delete"],
  walkthru_upsert_category: ["Create or update a template Category. Icon sets its glyph. Fields and defaults are JSON objects.", "update"],
  walkthru_delete_category: ["Delete a Category from its template.", "delete"],
  walkthru_list_walkthroughs: ["List walkthroughs you can access with pagination.", "read"],
  walkthru_get_walkthrough: ["Read a walkthrough and its floors. Use list_nodes to read its nodes.", "read"],
  walkthru_create_walkthrough: ["Create a walkthrough without a floor plan. Add a plan in Walkthru before placing nodes.", "create"],
  walkthru_list_nodes: ["List a walkthrough's nodes with pagination and an optional floor filter.", "read"],
  walkthru_create_node: ["Place an automatically named node on a floor. Page indexes are zero-based and coordinates run from 0 to 1.", "create"],
  walkthru_update_node: ["Edit a node's title, floor, position, Category or Location.", "update"],
  walkthru_delete_node: ["Delete a node and its attached notes and media from the walkthrough.", "delete"],
  walkthru_export_kvjob: ["Get an authenticated download URL for a .kvjob package for Plot or Survey.", "read"],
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
      idempotentHint: operation === "update" && name !== "walkthru_upsert_category",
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
