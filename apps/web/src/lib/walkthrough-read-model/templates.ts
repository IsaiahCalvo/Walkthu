import { createClient } from "@/utils/supabase/server";
import { categoryTypesOf, isMissingTypesColumn } from "@/lib/category-types";
import { NODE_TYPE_SELECT } from "./details-templates";
import { ListReadError, pgrErrorFields, readOnceSignedIn } from "./errors";
import { createStorageUrlSigner } from "./storage-urls";
import type { NodeTypeRecord, TemplateRecord } from "./types";

export async function getTemplates(): Promise<TemplateRecord[]> {
  const supabase = await createClient();
  const loadNodeTypes = (columns: string) =>
    readOnceSignedIn(() => supabase
      .from("node_types")
      .select(columns)
      .is("deleted_at", null)
      .is("walkthrough_id", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }));
  const [
    { data: templates, error: templatesErr },
    { data: nodeTypes, error: nodeTypesErr },
  ] = await Promise.all([
    readOnceSignedIn(() => supabase
      .from("templates")
      .select("id,name,description,owner_id")
      .is("deleted_at", null)
      .order("created_at", { ascending: true })),
    // A database without the Types column still lists every Category.
    loadNodeTypes(`${NODE_TYPE_SELECT},category_types`).then((result) =>
      isMissingTypesColumn(result.error) ? loadNodeTypes(NODE_TYPE_SELECT) : result),
  ]);

  if (templatesErr) console.error("[getTemplates:templates]", pgrErrorFields(templatesErr));
  if (nodeTypesErr) console.error("[getTemplates:nodeTypes]", pgrErrorFields(nodeTypesErr));
  if (templatesErr || nodeTypesErr) throw new ListReadError("templates");

  const nodeTypeRows = ((nodeTypes as unknown as NodeTypeRecord[] | null) ?? []).map((row) =>
    row.category_types === undefined ? row : { ...row, category_types: categoryTypesOf(row.category_types) });
  await createStorageUrlSigner(supabase).attachNodeTypeIconUrls(nodeTypeRows);

  const typesByTemplate = new Map<string, NodeTypeRecord[]>();
  for (const nodeType of nodeTypeRows) {
    if (!nodeType.template_id) continue;
    const existing = typesByTemplate.get(nodeType.template_id) ?? [];
    existing.push(nodeType);
    typesByTemplate.set(nodeType.template_id, existing);
  }

  return ((templates as Omit<TemplateRecord, "nodeTypes">[] | null) ?? []).map((template) => ({
    ...template,
    nodeTypes: typesByTemplate.get(template.id) ?? [],
  }));
}
