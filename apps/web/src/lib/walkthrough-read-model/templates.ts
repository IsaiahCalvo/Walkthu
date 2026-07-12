import { createClient } from "@/utils/supabase/server";
import { pgrErrorFields } from "./errors";
import { createStorageUrlSigner } from "./storage-urls";
import type { NodeTypeRecord, TemplateRecord } from "./types";

export async function getTemplateCount(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("templates")
    .select("id", { count: "exact", head: true })
    .is("deleted_at", null);

  if (error) {
    console.error("[getTemplateCount]", pgrErrorFields(error));
    return 0;
  }

  return count ?? 0;
}

export async function getTemplates(): Promise<TemplateRecord[]> {
  const supabase = await createClient();
  const [
    { data: templates, error: templatesErr },
    { data: nodeTypes, error: nodeTypesErr },
  ] = await Promise.all([
    supabase
      .from("templates")
      .select("id,name,description")
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    supabase
      .from("node_types")
      .select("id,template_id,walkthrough_id,name,color,fill_color,text_color,glyph,icon_storage_path,icon_mode,icon_offset_x,icon_offset_y,icon_scale,sort_order")
      .is("deleted_at", null)
      .is("walkthrough_id", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  if (templatesErr) console.error("[getTemplates:templates]", pgrErrorFields(templatesErr));
  if (nodeTypesErr) console.error("[getTemplates:nodeTypes]", pgrErrorFields(nodeTypesErr));

  const nodeTypeRows = (nodeTypes as NodeTypeRecord[] | null) ?? [];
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
