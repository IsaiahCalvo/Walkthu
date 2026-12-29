import "server-only";

import { planConfigFor } from "@/lib/account-plan";
import { withLibraryLinks } from "@/lib/library-link";
import { duplicateCategoryNameReason, normalizeCategoryName } from "@/lib/template-name-validation";
import { AgentError, type AgentActor } from "./auth";
import {
  category, checkCreationQuota, companyFilter, companyIds, data, found, pageResult, supplied, template,
  TEMPLATE_COLUMNS, type CategoryRow, type TemplateRow,
} from "./data";
import type { ToolInput } from "./tools";

async function authorizedTemplate(actor: AgentActor, templateId: string, write = false) {
  const owned = write || actor.credential === "shared";
  const query = actor.db.from("templates").select(TEMPLATE_COLUMNS)
    .eq("id", templateId).is("deleted_at", null);
  if (owned) query.eq("owner_id", actor.userId);
  return found(data(await query.or(companyFilter(actor, await companyIds(actor), owned ? "owned" : "member"))
    .maybeSingle<TemplateRow>()), "Template");
}

export async function listTemplates(actor: AgentActor, { limit, offset }: ToolInput<"walkthru_list_templates">) {
  const owned = actor.credential === "shared";
  const query = actor.db.from("templates").select(TEMPLATE_COLUMNS).is("deleted_at", null);
  if (owned) query.eq("owner_id", actor.userId);
  const rows = data(await query.or(companyFilter(actor, await companyIds(actor), owned ? "owned" : "member"))
    .order("id").range(offset, offset + limit).overrideTypes<TemplateRow[], { merge: false }>());
  return pageResult((rows ?? []).map(template), limit, offset);
}

const CATEGORY_COLUMNS = "id,owner_id,client_id,version,created_at,updated_at,deleted_at,template_id,walkthrough_id,name,color,fill_color,glyph,icon_storage_path,sort_order,agent_fields,agent_defaults";

function categoryRows(actor: AgentActor, row: TemplateRow, write = false) {
  const query = actor.db.from("node_types").select(CATEGORY_COLUMNS).eq("template_id", row.id)
    .is("walkthrough_id", null).is("deleted_at", null)
    .filter("organization_id", row.organization_id === null ? "is" : "eq", row.organization_id);
  if (write || actor.credential === "shared" || row.organization_id === null) query.eq("owner_id", actor.userId);
  return query;
}

export async function getTemplate(actor: AgentActor, { templateId }: ToolInput<"walkthru_get_template">) {
  const row = await authorizedTemplate(actor, templateId);
  const categories = data(await categoryRows(actor, row)
    .order("sort_order").order("id").overrideTypes<CategoryRow[], { merge: false }>());
  return { template: template(row), categories: (categories ?? []).map(category) };
}

export async function createTemplate(actor: AgentActor, input: ToolInput<"walkthru_create_template">) {
  if (input.organizationId && !(await companyIds(actor)).includes(input.organizationId)) {
    throw new AgentError(404, "Company not found.");
  }
  await checkCreationQuota(actor, "templates", planConfigFor(actor.accountPlan).templateLimit);

  const result = await actor.db.from("templates")
    .insert({
      owner_id: actor.userId, organization_id: input.organizationId ?? null,
      name: input.name, description: input.description || null,
    })
    .select(TEMPLATE_COLUMNS).single<TemplateRow>();
  return { template: template(found(data(result), "Template")) };
}

export async function updateTemplate(actor: AgentActor, input: ToolInput<"walkthru_update_template">) {
  const patch = supplied({ name: input.name, description: input.description === "" ? null : input.description });
  const result = await actor.db.from("templates").update(patch)
    .eq("id", input.templateId).eq("owner_id", actor.userId).is("deleted_at", null)
    .or(companyFilter(actor, await companyIds(actor), "owned"))
    .select(TEMPLATE_COLUMNS).maybeSingle<TemplateRow>();
  return { template: template(found(data(result), "Template")) };
}

export async function deleteTemplate(actor: AgentActor, { templateId }: ToolInput<"walkthru_delete_template">) {
  await authorizedTemplate(actor, templateId, true);
  const result = data(await actor.db.rpc("agent_delete_template", {
    p_actor_id: actor.userId, p_template_id: templateId,
  }));
  if (!result) throw new AgentError(404, "Template not found.");
  return { deleted: true };
}

export async function upsertCategory(actor: AgentActor, input: ToolInput<"walkthru_upsert_category">) {
  const row = await authorizedTemplate(actor, input.templateId, true);
  const existing = data(await categoryRows(actor, row, true)
    .order("sort_order", { ascending: false }).overrideTypes<CategoryRow[], { merge: false }>()) ?? [];

  if (existing.some((item) => item.id !== input.categoryId &&
      normalizeCategoryName(item.name) === normalizeCategoryName(input.name))) {
    throw new AgentError(409, duplicateCategoryNameReason(input.name));
  }
  const patch = supplied({
    name: input.name, color: input.color?.toLowerCase() ?? input.color,
    fill_color: input.fillColor?.toLowerCase() ?? input.fillColor,
    glyph: input.icon === "" ? null : input.icon,
    agent_fields: input.fields, agent_defaults: input.defaults,
  });
  // A new name, or a new Category, is tied to My library as the app itself does.
  const renamed = !existing.some((item) => item.id === input.categoryId && item.name === input.name);
  const [{ library_entry_id: entryId }] = renamed
    ? await withLibraryLinks(actor.db, [{ name: input.name }], actor.userId) : [{ library_entry_id: undefined }];
  const link = entryId ? { library_entry_id: entryId } : {};
  const result = input.categoryId
    ? await actor.db.from("node_types").update({ ...patch, ...link }).eq("id", input.categoryId)
      .eq("owner_id", actor.userId).eq("template_id", row.id)
      .filter("organization_id", row.organization_id === null ? "is" : "eq", row.organization_id)
      .is("walkthrough_id", null).is("deleted_at", null).select(CATEGORY_COLUMNS).maybeSingle<CategoryRow>()
    : await actor.db.from("node_types").insert({
      ...patch, ...link, owner_id: actor.userId, organization_id: row.organization_id,
      template_id: row.id, client_id: crypto.randomUUID(), sort_order: (existing[0]?.sort_order ?? -1) + 1,
    }).select(CATEGORY_COLUMNS).single<CategoryRow>();
  return { category: category(found(data(result), "Category")) };
}

export async function deleteCategory(actor: AgentActor, input: ToolInput<"walkthru_delete_category">) {
  const row = await authorizedTemplate(actor, input.templateId, true);
  found(data(await actor.db.from("node_types").update({ template_id: null })
    .eq("id", input.categoryId).eq("owner_id", actor.userId).eq("template_id", row.id)
    .filter("organization_id", row.organization_id === null ? "is" : "eq", row.organization_id)
    .is("walkthrough_id", null).is("deleted_at", null)
    .select("id").maybeSingle()), "Category");
  return { deleted: true };
}
