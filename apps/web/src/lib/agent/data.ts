import "server-only";

import type { Floor, Node, NodeType, SyncableEntity, Template, Walkthrough } from "@walkthrough/shared";
import { isWalkthroughLocked } from "@/lib/walkthrough-lock-columns";
import { WALKTHROUGH_LOCKED } from "@/lib/walkthrough-lock-copy";
import { AgentError, type AgentActor } from "./auth";

export const SYNC_COLUMNS = "id,owner_id,client_id,version,created_at,updated_at,deleted_at";
export const TEMPLATE_COLUMNS = "id,owner_id,organization_id,name,description,created_at,updated_at,deleted_at";
export const WALK_COLUMNS = `${SYNC_COLUMNS},organization_id,name,address,status`;
export const FLOOR_COLUMNS = `${SYNC_COLUMNS},walkthrough_id,name,level_index,active_asset_id`;
export const NODE_COLUMNS = `${SYNC_COLUMNS},walkthrough_id,floor_id,node_type_id,title,page_index,x_pct,y_pct,suite_device_id,building,wing,floor_label,location`;

type SyncRow = {
  id: string;
  owner_id: string;
  client_id?: string;
  version?: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};
type CompanyRow = { organization_id: string | null };
export type TemplateRow = SyncRow & CompanyRow & { name: string; description: string | null };
export type WalkRow = SyncRow & CompanyRow & { name: string; address: string | null; status: Walkthrough["status"] };
export type FloorRow = SyncRow & { walkthrough_id: string; name: string; level_index: number; active_asset_id: string | null };
export type CategoryRow = SyncRow & {
  template_id: string | null;
  walkthrough_id: string | null;
  name: string;
  color: string | null;
  fill_color: string | null;
  glyph: string | null;
  icon_storage_path: string | null;
  sort_order: number | null;
  agent_fields?: Record<string, unknown>;
  agent_defaults?: Record<string, unknown>;
};
export type NodeRow = SyncRow & {
  walkthrough_id: string;
  floor_id: string;
  node_type_id: string | null;
  title: string;
  page_index: number;
  x_pct: number | string;
  y_pct: number | string;
  suite_device_id: string | null;
  building: string | null;
  wing: string | null;
  floor_label: string | null;
  location: string | null;
};

function sync(row: SyncRow): SyncableEntity {
  return {
    id: row.id,
    ownerId: row.owner_id,
    clientId: row.client_id ?? row.id,
    version: row.version ?? 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export function template(row: TemplateRow): Template & { organizationId: string | null } {
  return { ...sync(row), name: row.name, description: row.description, organizationId: row.organization_id };
}

export function walk(row: WalkRow): Walkthrough & { organizationId: string | null } {
  return { ...sync(row), name: row.name, address: row.address, status: row.status, organizationId: row.organization_id };
}

export function floor(row: FloorRow): Floor {
  return {
    ...sync(row), walkthroughId: row.walkthrough_id, name: row.name,
    levelIndex: row.level_index, activeAssetId: row.active_asset_id,
  };
}

export function category(row: CategoryRow): Omit<NodeType, "walkthroughId"> & {
  walkthroughId: string | null;
  icon: string | null;
  fields: Record<string, unknown>;
  defaults: Record<string, unknown>;
} {
  return {
    ...sync(row), templateId: row.template_id, walkthroughId: row.walkthrough_id, name: row.name,
    color: row.color, fillColor: row.fill_color, icon: row.glyph, iconStoragePath: row.icon_storage_path,
    fields: row.agent_fields ?? {}, defaults: row.agent_defaults ?? {},
  };
}

export function node(row: NodeRow): Node {
  return {
    ...sync(row), walkthroughId: row.walkthrough_id, floorId: row.floor_id,
    nodeTypeId: row.node_type_id, title: row.title, pageIndex: row.page_index,
    xPct: Number(row.x_pct), yPct: Number(row.y_pct), suiteDeviceId: row.suite_device_id,
    building: row.building, wing: row.wing, floorLabel: row.floor_label, location: row.location,
  };
}

export function data<T>({ data, error }: { data: T; error: { code?: string } | null }): T {
  checkDatabaseError(error);
  return data;
}

export function checkDatabaseError(error: { code?: string } | null) {
  if (!error) return;
  if (error.code === "23505") throw new AgentError(409, "A conflicting record already exists.");
  if (error.code === "42501") throw new AgentError(403, "This account cannot perform the operation.");
  throw new AgentError(503, "Walkthru could not complete the database operation.");
}

export async function checkCreationQuota(
  actor: AgentActor, table: "templates" | "walkthroughs", limit: number | null,
) {
  if (limit === null) return;
  const query = actor.db.from(table).select("id", { count: "exact", head: true })
    .eq("owner_id", actor.userId).is("deleted_at", null);
  const { count, error } = await (table === "walkthroughs" ? query.is("archived_at", null) : query);
  checkDatabaseError(error);
  if ((count ?? 0) >= limit) {
    throw new AgentError(409, `This account can have up to ${limit} active ${table === "walkthroughs" ? "documents" : "templates"}.`);
  }
}

export function found<T>(value: T | null, resource: string): T {
  if (value === null) throw new AgentError(404, `${resource} not found.`);
  return value;
}

export function supplied<T extends Record<string, unknown>>(values: T) {
  const patch = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
  if (Object.keys(patch).length === 0) throw new AgentError(400, "Supply at least one field to update.");
  return patch;
}

export async function companyIds(actor: AgentActor) {
  const rows = data(await actor.db.from("organization_members").select("organization_id")
    .eq("user_id", actor.userId).eq("status", "active").in("role", ["owner", "admin", "member"])
    .overrideTypes<{ organization_id: string }[], { merge: false }>());
  return (rows ?? []).map(({ organization_id }) => organization_id);
}

export function companyFilter(actor: AgentActor, ids: string[], mode: "owned" | "member") {
  const personal = mode === "owned" ? "organization_id.is.null" : `and(organization_id.is.null,owner_id.eq.${actor.userId})`;
  return ids.length ? `${personal},organization_id.in.(${ids.join(",")})` : personal;
}

export async function authorizedWalk(actor: AgentActor, walkthroughId: string) {
  const ownerPinned = actor.credential === "shared";
  const query = actor.db.from("walkthroughs").select(WALK_COLUMNS).eq("id", walkthroughId).is("deleted_at", null);
  if (ownerPinned) query.eq("owner_id", actor.userId);
  const result = await query.or(companyFilter(actor, await companyIds(actor), ownerPinned ? "owned" : "member"))
    .maybeSingle<WalkRow>();
  return found(data(result), "Walkthrough");
}

/** A locked document takes no change from an agent either (KAL-1001). */
export async function refuseLocked(actor: AgentActor, walkthroughId: string) {
  const locked = await isWalkthroughLocked(actor.db, walkthroughId).catch(() => {
    throw new AgentError(503, "Could not check the document. Try again.");
  });
  if (locked) throw new AgentError(409, WALKTHROUGH_LOCKED);
}

export async function writableWalk(actor: AgentActor, walkthroughId: string) {
  const walk = await authorizedWalk(actor, walkthroughId);
  await refuseLocked(actor, walk.id);
  return walk;
}

export function pageResult<T>(values: T[], limit: number, offset: number) {
  return { items: values.slice(0, limit), nextOffset: values.length > limit ? offset + limit : null };
}
