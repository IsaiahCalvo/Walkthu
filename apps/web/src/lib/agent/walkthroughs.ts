import "server-only";

import { planConfigFor } from "@/lib/account-plan";
import { AgentError, type AgentActor } from "./auth";
import {
  authorizedWalk, checkCreationQuota, checkDatabaseError, companyFilter, companyIds, data, floor, found, node, pageResult, supplied, walk,
  FLOOR_COLUMNS, NODE_COLUMNS, WALK_COLUMNS, type FloorRow, type NodeRow, type WalkRow,
} from "./data";
import type { ToolInput } from "./tools";
import { isWebFeatureOn } from "@/lib/release-channel";
import { walkPackageFileName } from "@/lib/suite/walk-package";

export async function listWalkthroughs(actor: AgentActor, { limit, offset }: ToolInput<"walkthru_list_walkthroughs">) {
  const shared = actor.credential === "shared";
  const query = actor.db.from("walkthroughs").select(WALK_COLUMNS).is("deleted_at", null);
  if (shared) query.eq("owner_id", actor.userId);
  const rows = data(await query.or(companyFilter(actor, await companyIds(actor), shared ? "owned" : "member"))
    .order("id").range(offset, offset + limit).overrideTypes<WalkRow[], { merge: false }>());
  return pageResult((rows ?? []).map(walk), limit, offset);
}

export async function getWalkthrough(actor: AgentActor, { walkthroughId }: ToolInput<"walkthru_get_walkthrough">) {
  const row = await authorizedWalk(actor, walkthroughId);
  const query = actor.db.from("floors").select(FLOOR_COLUMNS).eq("walkthrough_id", row.id).is("deleted_at", null);
  if (actor.credential === "shared") query.eq("owner_id", actor.userId);
  const floors = data(await query.order("level_index").order("id").overrideTypes<FloorRow[], { merge: false }>());
  return { walkthrough: walk(row), floors: (floors ?? []).map(floor) };
}

export async function createWalkthrough(actor: AgentActor, input: ToolInput<"walkthru_create_walkthrough">) {
  if (input.organizationId && !(await companyIds(actor)).includes(input.organizationId)) {
    throw new AgentError(404, "Company not found.");
  }
  await checkCreationQuota(actor, "walkthroughs", planConfigFor(actor.accountPlan).activeWalkthroughLimit);
  const row = data(await actor.db.from("walkthroughs").insert({
    owner_id: actor.userId, organization_id: input.organizationId ?? null,
    client_id: crypto.randomUUID(), name: input.name, address: input.address || null, status: input.status,
  }).select(WALK_COLUMNS).single<WalkRow>());
  return { walkthrough: walk(found(row, "Walkthrough")) };
}

export async function listNodes(actor: AgentActor, input: ToolInput<"walkthru_list_nodes">) {
  const row = await authorizedWalk(actor, input.walkthroughId);
  const query = actor.db.from("nodes").select(NODE_COLUMNS).eq("walkthrough_id", row.id).is("deleted_at", null);
  if (actor.credential === "shared") query.eq("owner_id", actor.userId);
  if (input.floorId) query.eq("floor_id", input.floorId);
  const rows = data(await query.order("id").range(input.offset, input.offset + input.limit)
    .overrideTypes<NodeRow[], { merge: false }>());
  return pageResult((rows ?? []).map(node), input.limit, input.offset);
}

async function checkNodeReferences(actor: AgentActor, walk: WalkRow, floorId?: string, nodeTypeId?: string | null) {
  const shared = actor.credential === "shared";
  if (floorId) {
    const query = actor.db.from("floors").select("id").eq("id", floorId)
      .eq("walkthrough_id", walk.id).is("deleted_at", null);
    if (shared) query.eq("owner_id", actor.userId);
    found(data(await query.maybeSingle()), "Floor");
  }
  if (nodeTypeId) {
    const personal = `and(owner_id.eq.${actor.userId},organization_id.is.null)`;
    const company = walk.organization_id ? `,organization_id.eq.${walk.organization_id}` : "";
    const query = actor.db.from("node_types").select("id").eq("id", nodeTypeId)
      .is("deleted_at", null).or(`${personal}${company}`)
      .or(`walkthrough_id.is.null,walkthrough_id.eq.${walk.id}`);
    if (shared) query.eq("owner_id", actor.userId);
    found(data(await query.maybeSingle()), "Category");
  }
}

async function getCreatedNode(actor: AgentActor, walkthroughId: string, clientId: string) {
  return data(await actor.db.from("nodes").select(NODE_COLUMNS).eq("walkthrough_id", walkthroughId)
    .eq("owner_id", actor.userId).eq("client_id", clientId).is("deleted_at", null).maybeSingle<NodeRow>());
}

export async function createNode(actor: AgentActor, input: ToolInput<"walkthru_create_node">) {
  const row = await authorizedWalk(actor, input.walkthroughId);
  const clientId = input.clientId ?? crypto.randomUUID();
  if (input.clientId) {
    const existing = await getCreatedNode(actor, row.id, clientId);
    if (existing) return { node: node(existing) };
  }
  await checkNodeReferences(actor, row, input.floorId, input.nodeTypeId);
  const procedure = actor.credential === "shared" ? "agent_create_owned_node" : "create_node_with_auto_name";
  const { error } = await actor.db.rpc(procedure, {
    p_walkthrough_id: row.id, p_floor_id: input.floorId, p_owner_id: actor.userId, p_client_id: clientId,
    p_page_index: input.pageIndex, p_x_pct: input.xPct, p_y_pct: input.yPct,
    p_node_type_id: input.nodeTypeId ?? null,
  });
  if (error?.code !== "23505") checkDatabaseError(error);
  const created = await getCreatedNode(actor, row.id, clientId);
  if (!created && error) checkDatabaseError(error);
  return { node: node(found(created, "Node")) };
}

export async function updateNode(actor: AgentActor, input: ToolInput<"walkthru_update_node">) {
  const row = await authorizedWalk(actor, input.walkthroughId);
  const patch = supplied({
    floor_id: input.floorId, node_type_id: input.nodeTypeId,
    page_index: input.pageIndex, title: input.title, x_pct: input.xPct, y_pct: input.yPct,
    location: input.location === "" ? null : input.location,
  });
  await checkNodeReferences(actor, row, input.floorId, input.nodeTypeId);
  const query = actor.db.from("nodes").update(patch).eq("id", input.nodeId)
    .eq("walkthrough_id", row.id).is("deleted_at", null);
  if (actor.credential === "shared") query.eq("owner_id", actor.userId);
  return { node: node(found(data(await query.select(NODE_COLUMNS).maybeSingle<NodeRow>()), "Node")) };
}

export async function deleteNode(actor: AgentActor, input: ToolInput<"walkthru_delete_node">) {
  const row = await authorizedWalk(actor, input.walkthroughId);
  const result = data(await actor.db.rpc("agent_delete_node", {
    p_actor_id: actor.userId, p_walkthrough_id: row.id, p_node_id: input.nodeId,
  }));
  if (!result) throw new AgentError(404, "Node not found.");
  return { deleted: true };
}

export async function exportKvjob(actor: AgentActor, input: ToolInput<"walkthru_export_kvjob">, origin: string) {
  if (!isWebFeatureOn("suite")) throw new AgentError(404, "Job export is available in Walkthru Nightly.");
  const row = await authorizedWalk(actor, input.walkthroughId);
  const route = actor.credential === "session" ? "/api/walkthroughs" : "/api/agent/walkthroughs";
  return {
    downloadUrl: new URL(`${route}/${row.id}/kvjob`, origin).href,
    fileName: walkPackageFileName(row.name),
  };
}
