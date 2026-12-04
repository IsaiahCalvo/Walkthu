import "server-only";

import { AgentError, authenticateAgent } from "./auth";
import { executeAgentTool } from "./dispatch";
import { agentErrorResponse, agentHeaders, agentOptions, isObject, readAgentJson, rejectOrigin } from "./http";
import type { AgentToolName } from "./tools";

type RouteParams = { params: Promise<Record<string, string>> };
type RestMethod = "GET" | "POST" | "PATCH" | "DELETE";

function listArguments(url: URL) {
  const { searchParams } = url;
  return {
    ...(searchParams.has("limit") ? { limit: Number(searchParams.get("limit")) } : {}),
    ...(searchParams.has("offset") ? { offset: Number(searchParams.get("offset")) } : {}),
    ...(searchParams.has("floorId") ? { floorId: searchParams.get("floorId") } : {}),
  };
}

function handle(method: RestMethod, name: AgentToolName) {
  return async (request: Request, context?: RouteParams) => {
    try {
      rejectOrigin(request);
      const actor = await authenticateAgent(request);
      const url = new URL(request.url);
      const params = await context?.params;
      let args: Record<string, unknown> = {};
      if (method === "GET") {
        args = listArguments(url);
      } else if (method === "POST" || method === "PATCH") {
        const value = await readAgentJson(request);
        if (!isObject(value)) throw new AgentError(400, "Expected a JSON object.");
        args = value;
      }
      for (const key of Object.keys(params ?? {})) {
        if (Object.hasOwn(args, key)) throw new AgentError(400, `Pass ${key} in the URL.`);
      }
      const result = await executeAgentTool(actor, name, { ...args, ...params }, url.origin);
      const status = name === "walkthru_create_template" || name === "walkthru_create_walkthrough" ||
        name === "walkthru_create_node" ? 201 : 200;
      return Response.json(result, { status, headers: agentHeaders(request) });
    } catch (error) {
      return agentErrorResponse(request, error);
    }
  };
}

export const templateCollection = {
  GET: handle("GET", "walkthru_list_templates"),
  POST: handle("POST", "walkthru_create_template"),
  OPTIONS: agentOptions,
};
export const templateItem = {
  GET: handle("GET", "walkthru_get_template"),
  PATCH: handle("PATCH", "walkthru_update_template"),
  DELETE: handle("DELETE", "walkthru_delete_template"),
  OPTIONS: agentOptions,
};
export const categoryCollection = {
  POST: handle("POST", "walkthru_upsert_category"),
  OPTIONS: agentOptions,
};
export const categoryItem = {
  PATCH: handle("PATCH", "walkthru_upsert_category"),
  DELETE: handle("DELETE", "walkthru_delete_category"),
  OPTIONS: agentOptions,
};
export const walkthroughCollection = {
  GET: handle("GET", "walkthru_list_walkthroughs"),
  POST: handle("POST", "walkthru_create_walkthrough"),
  OPTIONS: agentOptions,
};
export const walkthroughItem = {
  GET: handle("GET", "walkthru_get_walkthrough"),
  OPTIONS: agentOptions,
};
export const nodeCollection = {
  GET: handle("GET", "walkthru_list_nodes"),
  POST: handle("POST", "walkthru_create_node"),
  OPTIONS: agentOptions,
};
export const nodeItem = {
  PATCH: handle("PATCH", "walkthru_update_node"),
  DELETE: handle("DELETE", "walkthru_delete_node"),
  OPTIONS: agentOptions,
};

export const nodeNote = {
  POST: handle("POST", "walkthru_upsert_node_note"),
  OPTIONS: agentOptions,
};
