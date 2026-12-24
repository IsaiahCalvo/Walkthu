import type { createClient } from "@/utils/supabase/server";
import type { NodeTypeRecord, TemplateRecord } from "./types";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export const NODE_TYPE_SELECT =
  "id,template_id,walkthrough_id,name,color,fill_color,text_color,glyph,icon_storage_path,icon_mode,icon_offset_x,icon_offset_y,icon_scale,sort_order";

export const TEMPLATE_SELECT = "id,name,description,deleted_at";

export function combineScopedNodeTypes({
  globalNodeTypes,
  walkthroughNodeTypes,
}: {
  globalNodeTypes: NodeTypeRecord[] | null;
  walkthroughNodeTypes: NodeTypeRecord[] | null;
}) {
  const byId = new Map<string, NodeTypeRecord>();
  for (const nodeType of [
    ...(globalNodeTypes ?? []),
    ...(walkthroughNodeTypes ?? []),
  ]) {
    if (!byId.has(nodeType.id)) byId.set(nodeType.id, nodeType);
  }
  return [...byId.values()];
}

export function templateIdsForNodeTypes(nodeTypes: readonly NodeTypeRecord[]) {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const nodeType of nodeTypes) {
    if (!nodeType.template_id || seen.has(nodeType.template_id)) continue;
    seen.add(nodeType.template_id);
    ids.push(nodeType.template_id);
  }
  return ids;
}

export function buildTemplatesForNodeTypes(
  templates: readonly Omit<TemplateRecord, "nodeTypes">[],
  nodeTypes: readonly NodeTypeRecord[],
) {
  const wantedTemplateIds = new Set(templateIdsForNodeTypes(nodeTypes));
  const typesByTemplate = new Map<string, NodeTypeRecord[]>();
  for (const nodeType of nodeTypes) {
    if (!nodeType.template_id || !wantedTemplateIds.has(nodeType.template_id)) {
      continue;
    }
    const existing = typesByTemplate.get(nodeType.template_id) ?? [];
    existing.push(nodeType);
    typesByTemplate.set(nodeType.template_id, existing);
  }

  return templates
    .filter((template) => wantedTemplateIds.has(template.id))
    .map((template) => ({
      ...template,
      nodeTypes: typesByTemplate.get(template.id) ?? [],
    }));
}

export async function loadScopedNodeTypes({
  supabase,
  walkthroughId,
}: {
  supabase: SupabaseServerClient;
  walkthroughId: string;
}) {
  const [
    { data: globalNodeTypes, error: nodeTypesGlobalErr },
    { data: walkthroughNodeTypes, error: nodeTypesWalkthroughErr },
  ] = await Promise.all([
    supabase
      .from("node_types")
      .select(NODE_TYPE_SELECT)
      .is("deleted_at", null)
      .is("walkthrough_id", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("node_types")
      .select(NODE_TYPE_SELECT)
      .is("deleted_at", null)
      .eq("walkthrough_id", walkthroughId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  return {
    nodeTypes: combineScopedNodeTypes({
      globalNodeTypes: globalNodeTypes as NodeTypeRecord[] | null,
      walkthroughNodeTypes: walkthroughNodeTypes as NodeTypeRecord[] | null,
    }),
    errors: {
      nodeTypesGlobalErr,
      nodeTypesWalkthroughErr,
    },
  };
}

/** The Categories of a template in Archive read as deleted from the library:
 * no template, so nothing offers them, while Nodes that use one keep it. */
export function leaveArchivedTemplates(
  nodeTypes: readonly NodeTypeRecord[],
  archivedTemplateIds: ReadonlySet<string>,
): NodeTypeRecord[] {
  return nodeTypes.map((nodeType) =>
    nodeType.template_id && archivedTemplateIds.has(nodeType.template_id)
      ? { ...nodeType, template_id: null }
      : nodeType,
  );
}

export async function loadTemplatesForNodeTypes({
  supabase,
  nodeTypes,
}: {
  supabase: SupabaseServerClient;
  nodeTypes: readonly NodeTypeRecord[];
}) {
  const templateIds = templateIdsForNodeTypes(nodeTypes);
  if (templateIds.length === 0) {
    return { templates: [], archivedTemplateIds: new Set<string>(), templatesErr: null };
  }

  const { data: templates, error: templatesErr } = await supabase
    .from("templates")
    .select(TEMPLATE_SELECT)
    .in("id", templateIds)
    .order("created_at", { ascending: true });

  const rows = (templates as Array<Omit<TemplateRecord, "nodeTypes"> & { deleted_at?: string | null }> | null) ?? [];
  return {
    templates: buildTemplatesForNodeTypes(
      rows.filter((row) => !row.deleted_at).map(({ id, name, description }) => ({ id, name, description })),
      nodeTypes,
    ),
    archivedTemplateIds: new Set(rows.filter((row) => row.deleted_at).map((row) => row.id)),
    templatesErr,
  };
}
