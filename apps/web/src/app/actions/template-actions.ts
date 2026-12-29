"use server";

import { inIdChunks } from "@/lib/in-id-chunks";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { linkCategoryToLibrary, withLibraryLinks } from "@/lib/library-link";
import { isWebFeatureOn } from "@/lib/release-channel";
import { planConfigFor, type AccountPlan } from "@/lib/account-plan";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import {
  removeWalkthroughStorageObject,
  validateUploadedWalkthroughObject,
} from "@/lib/uploaded-object-validation";
import {
  duplicateCategoryNameReason,
  duplicateWalkCategoryReason,
  CATEGORY_MOVE_NAME_TAKEN,
  freeCategoryName,
  normalizeCategoryName,
  validateTemplateOrCategoryName,
} from "@/lib/template-name-validation";
import { dbErrorReason, missingRowReason } from "@/lib/db-error-reason";
import {
  categoryTypesOf,
  checkCategoryTypes,
  copyCategoryTypes,
  isMissingTypesColumn,
  readCategoryTypes,
  writeCategoryTypes,
  type CategoryType,
} from "@/lib/category-types";

/** Shown when the database refuses for a reason only we can read. */
const TEMPLATE_SAVE_FAILED = "Couldn’t save the template. Try again.";
const CATEGORY_SAVE_FAILED = "Couldn’t save the Category. Try again.";

export type CreateTemplateResult =
  { ok: true; templateId: string } | { ok: false; reason: string };

export type UpdateTemplateResult = { ok: true } | { ok: false; reason: string };

export type CreateTemplateNodeTypeResult =
  { ok: true; nodeTypeId: string } | { ok: false; reason: string };

export type UpdateTemplateNodeTypeResult =
  { ok: true } | { ok: false; reason: string };

export type CreateSignedUploadUrlForNodeTypeIconResult =
  | { ok: true; uploadUrl: string; storagePath: string }
  | { ok: false; reason: string };

export type DeleteTemplatesResult =
  /** deletedIds: the ones really deleted; a template someone else owns is skipped. */
  | { ok: true; deleted: number; deletedIds: string[] }
  | { ok: false; reason: string };

export type DuplicateTemplatesResult =
  { ok: true; duplicated: number } | { ok: false; reason: string };

export type DeleteTemplateNodeTypesResult =
  { ok: true; deleted: number } | { ok: false; reason: string };

export type DuplicateTemplateNodeTypesResult =
  { ok: true; duplicated: number } | { ok: false; reason: string };

export type CopyTemplateNodeTypesResult =
  { ok: true; copied: number } | { ok: false; reason: string };

export type MoveTemplateNodeTypesResult =
  { ok: true; moved: number } | { ok: false; reason: string };

export type ReorderTemplateNodeTypesResult =
  { ok: true } | { ok: false; reason: string };

export type ShareTemplateLibraryItemResult =
  { ok: true; shareId: string } | { ok: false; reason: string };

export type AcceptTemplateLibraryShareResult =
  | { ok: true; templateId: string; nodeTypeId: string | null }
  | { ok: false; reason: string };

export type TemplateLibraryShareSummary = {
  id: string;
  kind: "template" | "category";
  senderEmail: string | null;
  title: string;
  createdAt: string | null;
};

export type ListTemplateLibrarySharesResult =
  | { ok: true; shares: TemplateLibraryShareSummary[] }
  | { ok: false; reason: string };

const MAX_NODE_TYPE_ICON_BYTES = 5 * 1024 * 1024;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const TEMPLATE_LIBRARY_TEMPLATE_COLUMNS =
  "id,owner_id,organization_id,name,description,deleted_at";
const TEMPLATE_LIBRARY_NODE_TYPE_COLUMNS =
  "id,owner_id,organization_id,template_id,walkthrough_id,client_id,version,name,color,fill_color,text_color,glyph,icon_storage_path,icon_mode,icon_offset_x,icon_offset_y,icon_scale,sort_order,deleted_at";
const WALKTHROUGH_ASSETS_BUCKET = "walkthrough-assets";

const ALLOWED_NODE_TYPE_ICON_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  // GIF deliberately omitted — animated GIFs would loop inside the node
  // circle and distract from the walkthrough.
  // SVG + AVIF: vector + modern-format icons. Both honor transparency
  // the same way PNG/WebP do. SVGs render via <img src>, so any embedded
  // <script>/<foreignObject> is inert (browsers treat <img>-loaded SVG
  // as a static image). The 5 MB cap on MAX_NODE_TYPE_ICON_BYTES still
  // applies as the abuse guard.
  "image/svg+xml",
  "image/avif",
  // HEIC / HEIF: iPhone + iPad native format. The client decodes these
  // to PNG before upload (see uploadIcon in templates-panel.tsx) so the
  // stored asset is always a universally-renderable PNG. We accept the
  // original mime here because the signed-URL request fires BEFORE the
  // decode rewrites the file — the actual PUT body carries the PNG.
  "image/heic",
  "image/heif",
]);

function cleanName(
  value: string,
  label: "Template name" | "Category name",
): string | { reason: string } {
  const checked = validateTemplateOrCategoryName(value, label);
  return checked.ok ? checked.value : { reason: checked.reason };
}

function cleanOptionalColor(
  value: string | null | undefined,
): string | null | { reason: string } {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  if (!HEX_COLOR_RE.test(trimmed))
    return { reason: "Use a hex color like #2563eb." };
  return trimmed.toLowerCase();
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function uniqueIds(ids: string[]): string[] {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
}

function timestamp() {
  return new Date().toISOString();
}

function cleanRecipientEmail(value: string): string | { reason: string } {
  const email = value.trim().toLowerCase();
  // The walk share's words (walkthrough-invite-actions.ts), so both say it alike.
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { reason: "Enter a full email address, like name@example.com." };
  }
  return email;
}

async function assertCanCreateTemplate(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  plan: AccountPlan;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const limit = planConfigFor(input.plan ?? "free").templateLimit;
  if (limit === null) return { ok: true };
  const { count, error } = await input.supabase
    .from("templates")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", input.userId)
    .is("deleted_at", null);
  if (error) return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };
  if ((count ?? 0) >= limit) {
    return {
      ok: false,
      reason: `Free accounts are limited to ${limit} template. Upgrade to Pro for unlimited templates.`,
    };
  }
  return { ok: true };
}

async function assertCanCreateTemplateCount(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  plan: AccountPlan;
  additional: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (input.additional <= 0) return { ok: true };
  const limit = planConfigFor(input.plan ?? "free").templateLimit;
  if (limit === null) return { ok: true };
  const { count, error } = await input.supabase
    .from("templates")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", input.userId)
    .is("deleted_at", null);
  if (error) return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };
  if ((count ?? 0) + input.additional > limit) {
    return {
      ok: false,
      reason: `Free accounts are limited to ${limit} template. Upgrade to Pro for unlimited templates.`,
    };
  }
  return { ok: true };
}

function mimeToExt(mime: string): string {
  const bare = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (bare === "image/jpeg") return "jpg";
  if (bare === "image/png") return "png";
  if (bare === "image/webp") return "webp";
  if (bare === "image/svg+xml") return "svg";
  if (bare === "image/avif") return "avif";
  if (bare === "image/heic") return "heic";
  if (bare === "image/heif") return "heif";
  return "bin";
}

type TemplateLibraryTemplateRow = {
  id: string;
  owner_id: string;
  organization_id: string | null;
  name: string;
  description: string | null;
  deleted_at?: string | null;
};

type TemplateLibraryNodeTypeRow = {
  id: string;
  owner_id: string;
  organization_id: string | null;
  template_id: string | null;
  walkthrough_id: string | null;
  client_id: string;
  version: number;
  name: string;
  color: string | null;
  fill_color: string | null;
  text_color: string | null;
  glyph: string | null;
  icon_storage_path: string | null;
  icon_mode: "inset" | "fullbleed" | null;
  icon_offset_x: number | null;
  icon_offset_y: number | null;
  icon_scale: number | null;
  sort_order: number;
  deleted_at?: string | null;
};

type TemplateShareNodeTypeSnapshot = Pick<
  TemplateLibraryNodeTypeRow,
  | "name"
  | "color"
  | "fill_color"
  | "text_color"
  | "glyph"
  | "icon_storage_path"
  | "icon_mode"
  | "icon_offset_x"
  | "icon_offset_y"
  | "icon_scale"
  | "sort_order"
> & { category_types?: CategoryType[] };

type TemplateSharePayload =
  | {
      kind: "template";
      template: Pick<TemplateLibraryTemplateRow, "name" | "description">;
      nodeTypes: TemplateShareNodeTypeSnapshot[];
    }
  | {
      kind: "category";
      nodeType: TemplateShareNodeTypeSnapshot;
    };

type TemplateShareInviteRow = {
  id: string;
  sender_id: string;
  sender_email?: string | null;
  recipient_email: string;
  kind: "template" | "category";
  payload: TemplateSharePayload;
  status: "pending" | "accepted" | "revoked";
  created_at?: string | null;
};

function snapshotNodeType(
  nodeType: TemplateLibraryNodeTypeRow,
): TemplateShareNodeTypeSnapshot {
  return {
    name: nodeType.name,
    color: nodeType.color,
    fill_color: nodeType.fill_color,
    text_color: nodeType.text_color,
    glyph: nodeType.glyph,
    icon_storage_path: nodeType.icon_storage_path,
    icon_mode: nodeType.icon_mode,
    icon_offset_x: nodeType.icon_offset_x,
    icon_offset_y: nodeType.icon_offset_y,
    icon_scale: nodeType.icon_scale,
    sort_order: nodeType.sort_order,
  };
}

function copyNodeTypeInsert(input: {
  source: TemplateShareNodeTypeSnapshot | TemplateLibraryNodeTypeRow;
  ownerId: string;
  templateId: string;
  organizationId: string | null;
  name?: string;
  iconStoragePath?: string | null;
  sortOrder?: number;
}) {
  return {
    id: randomUUID(),
    owner_id: input.ownerId,
    organization_id: input.organizationId,
    template_id: input.templateId,
    walkthrough_id: null,
    client_id: randomUUID(),
    version: 1,
    name: input.name ?? input.source.name,
    color: input.source.color,
    fill_color: input.source.fill_color,
    text_color: input.source.text_color,
    glyph: input.source.glyph,
    icon_storage_path:
      input.iconStoragePath === undefined
        ? input.source.icon_storage_path
        : input.iconStoragePath,
    icon_mode: input.source.icon_mode,
    icon_offset_x: input.source.icon_offset_x,
    icon_offset_y: input.source.icon_offset_y,
    icon_scale: input.source.icon_scale,
    sort_order: input.sortOrder ?? input.source.sort_order ?? 0,
    deleted_at: null,
  };
}

async function nextNodeTypeSortOrder(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  templateId: string;
}): Promise<number | { reason: string }> {
  const { data, error } = await input.supabase
    .from("node_types")
    .select("sort_order")
    .eq("template_id", input.templateId)
    .eq("owner_id", input.userId)
    .is("walkthrough_id", null)
    .is("deleted_at", null)
    .order("sort_order", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return { reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };
  return ((data as { sort_order: number | null } | null)?.sort_order ?? -1) + 1;
}

async function ownedActiveTemplates(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  ids: string[],
) {
  return inIdChunks<TemplateLibraryTemplateRow>(ids, (some) => supabase
    .from("templates")
    .select(TEMPLATE_LIBRARY_TEMPLATE_COLUMNS)
    .in("id", some)
    .eq("owner_id", userId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true }));
}

/** The names a template's Categories already use, in the form they are compared in. */
async function takenCategoryNames(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  templateId: string,
): Promise<Set<string>> {
  const { data } = await supabase
    .from("node_types")
    .select("name")
    .eq("template_id", templateId)
    .eq("owner_id", userId)
    .is("walkthrough_id", null)
    .is("deleted_at", null);
  return new Set(((data as Array<{ name: string | null }> | null) ?? []).map((row) => normalizeCategoryName(row.name ?? "")));
}

async function ownedActiveNodeTypes(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  ids: string[],
) {
  return inIdChunks<TemplateLibraryNodeTypeRow>(ids, (some) => supabase
    .from("node_types")
    .select(TEMPLATE_LIBRARY_NODE_TYPE_COLUMNS)
    .in("id", some)
    .eq("owner_id", userId)
    .is("walkthrough_id", null)
    .is("deleted_at", null)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true }));
}

async function copyIconForRecipient(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  ownerId: string;
  nodeTypeId: string;
  sourcePath: string | null;
}) {
  if (!input.sourcePath) return null;
  const fileName = input.sourcePath.split("/").pop() || `${randomUUID()}.bin`;
  const destination = `${input.ownerId}/templates/node-types/${input.nodeTypeId}/${fileName}`;
  const { error } = await input.supabase.storage
    .from(WALKTHROUGH_ASSETS_BUCKET)
    .copy(input.sourcePath, destination);
  return error ? null : destination;
}

function shareTitle(payload: TemplateSharePayload) {
  return payload.kind === "template"
    ? payload.template.name
    : payload.nodeType.name;
}

function isMissingTemplateShareInviteTableError(
  error: { message?: string; code?: string } | null | undefined,
) {
  const message = error?.message ?? "";
  return (
    error?.code === "PGRST205" ||
    (message.includes("template_share_invites") &&
      message.toLowerCase().includes("schema cache"))
  );
}

export async function createTemplateAction(input: {
  name: string;
  description?: string | null;
}): Promise<CreateTemplateResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const name = cleanName(input.name, "Template name");
  if (typeof name !== "string") return { ok: false, reason: name.reason };
  const templateQuota = await assertCanCreateTemplate({
    supabase,
    userId: user.id,
    plan: user.accountPlan,
  });
  if (!templateQuota.ok) return templateQuota;

  const description = (input.description ?? "").trim() || null;
  const { data, error } = await supabase
    .from("templates")
    .insert({
      owner_id: user.id,
      name,
      description,
    })
    .select("id")
    .single();

  if (error || !data)
    return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };

  revalidatePath("/");
  return { ok: true, templateId: data.id };
}

export async function updateTemplateAction(input: {
  templateId: string;
  name?: string;
  description?: string | null;
}): Promise<UpdateTemplateResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.templateId) return { ok: false, reason: "Missing template." };
  const patch: Record<string, string | null> = {};
  if (input.name !== undefined) {
    const name = cleanName(input.name, "Template name");
    if (typeof name !== "string") return { ok: false, reason: name.reason };
    patch.name = name;
  }
  if (input.description !== undefined) {
    const trimmed = (input.description ?? "").trim();
    patch.description = trimmed.length === 0 ? null : trimmed;
  }
  if (Object.keys(patch).length === 0) return { ok: true };

  const { data, error } = await supabase
    .from("templates")
    .update(patch)
    .eq("id", input.templateId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .select("id");

  if (error) return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };
  if (!data || data.length === 0) {
    return {
      ok: false,
      reason:
        input.name !== undefined && input.description === undefined
          ? "Only the template owner can rename this template."
          : "Only the template owner can edit this template.",
    };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteTemplatesAction(
  ids: string[],
): Promise<DeleteTemplatesResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const templateIds = uniqueIds(ids);
  if (templateIds.length === 0) return { ok: true, deleted: 0, deletedIds: [] };

  const { data, error } = await ownedActiveTemplates(
    supabase,
    user.id,
    templateIds,
  );
  if (error) return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };
  const ownedIds = ((data as TemplateLibraryTemplateRow[] | null) ?? []).map(
    (template) => template.id,
  );
  if (ownedIds.length === 0) return { ok: true, deleted: 0, deletedIds: [] };

  // Its Categories stay on it, so Restore brings them back with it. Until
  // then a walkthrough reads them as deleted from the library.
  const deletedAt = timestamp();
  const { error: templateErr } = await supabase
    .from("templates")
    .update({ deleted_at: deletedAt })
    .in("id", ownedIds)
    .eq("owner_id", user.id)
    .is("deleted_at", null);
  if (templateErr) return { ok: false, reason: dbErrorReason(templateErr, TEMPLATE_SAVE_FAILED) };

  revalidatePath("/", "layout");
  return { ok: true, deleted: ownedIds.length, deletedIds: ownedIds };
}

export async function duplicateTemplatesAction(
  ids: string[],
): Promise<DuplicateTemplatesResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const templateIds = uniqueIds(ids);
  if (templateIds.length === 0) return { ok: true, duplicated: 0 };

  // Any template this person can read can be copied into one of their own,
  // as Survey allows: their own, their Company's, one shared with them. Row
  // security decides what is readable, as it does for the Templates list.
  const { data: templates, error: templatesErr } = await supabase
    .from("templates")
    .select(TEMPLATE_LIBRARY_TEMPLATE_COLUMNS)
    .in("id", templateIds)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (templatesErr) return { ok: false, reason: dbErrorReason(templatesErr, TEMPLATE_SAVE_FAILED) };
  const sourceTemplates =
    (templates as TemplateLibraryTemplateRow[] | null) ?? [];
  if (sourceTemplates.length === 0) return { ok: true, duplicated: 0 };

  const quota = await assertCanCreateTemplateCount({
    supabase,
    userId: user.id,
    plan: user.accountPlan,
    additional: sourceTemplates.length,
  });
  if (!quota.ok) return quota;

  const sourceTemplateIds = sourceTemplates.map((template) => template.id);
  const { data: nodeTypes, error: nodeTypesErr } = await supabase
    .from("node_types")
    .select(TEMPLATE_LIBRARY_NODE_TYPE_COLUMNS)
    .in("template_id", sourceTemplateIds)
    .is("walkthrough_id", null)
    .is("deleted_at", null)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (nodeTypesErr) return { ok: false, reason: dbErrorReason(nodeTypesErr, TEMPLATE_SAVE_FAILED) };

  const nodeTypesByTemplate = new Map<string, TemplateLibraryNodeTypeRow[]>();
  for (const nodeType of (nodeTypes as TemplateLibraryNodeTypeRow[] | null) ??
    []) {
    if (!nodeType.template_id) continue;
    const existing = nodeTypesByTemplate.get(nodeType.template_id) ?? [];
    existing.push(nodeType);
    nodeTypesByTemplate.set(nodeType.template_id, existing);
  }

  // A copy of someone else's template is the person's own, kept to
  // themselves; a copy of their own keeps its Company.
  const copiedTemplates = sourceTemplates.map((template) => ({
    id: randomUUID(),
    owner_id: user.id,
    organization_id:
      template.owner_id === user.id ? (template.organization_id ?? null) : null,
    name: `${template.name} copy`,
    description: template.description,
    deleted_at: null,
  }));
  const { error: insertTemplatesErr } = await supabase
    .from("templates")
    .insert(copiedTemplates);
  if (insertTemplatesErr)
    return { ok: false, reason: dbErrorReason(insertTemplatesErr, TEMPLATE_SAVE_FAILED) };

  // In the order the copies below are made.
  const copiedFrom = sourceTemplates.flatMap((template) =>
    (nodeTypesByTemplate.get(template.id) ?? []).map((nodeType) => nodeType.id),
  );
  const copiedNodeTypes = (
    await Promise.all(
      sourceTemplates.map(async (template, index) => {
        const copiedTemplate = copiedTemplates[index];
        if (!copiedTemplate) return [];
        return Promise.all(
          (nodeTypesByTemplate.get(template.id) ?? []).map(async (nodeType) => {
            const row = copyNodeTypeInsert({
              source: nodeType,
              ownerId: user.id,
              templateId: copiedTemplate.id,
              organizationId: copiedTemplate.organization_id,
            });
            // Someone else's icon file is copied into this person's own
            // folder, as an accepted share's is; if that fails the copy
            // points at the same file it showed before.
            if (nodeType.owner_id !== user.id && nodeType.icon_storage_path) {
              row.icon_storage_path =
                (await copyIconForRecipient({
                  supabase,
                  ownerId: user.id,
                  nodeTypeId: row.id,
                  sourcePath: nodeType.icon_storage_path,
                })) ?? nodeType.icon_storage_path;
            }
            return row;
          }),
        );
      }),
    )
  ).flat();
  if (copiedNodeTypes.length > 0) {
    const { error: insertNodeTypesErr } = await supabase
      .from("node_types")
      .insert(await withLibraryLinks(supabase, copiedNodeTypes, user.id));
    if (insertNodeTypesErr) {
      return { ok: false, reason: dbErrorReason(insertNodeTypesErr, TEMPLATE_SAVE_FAILED) };
    }
    await copyCategoryTypes(supabase, copiedNodeTypes.map((row, index) => ({ from: copiedFrom[index]!, to: row.id })));
  }

  revalidatePath("/", "layout");
  return { ok: true, duplicated: copiedTemplates.length };
}

export async function createTemplateNodeTypeAction(input: {
  templateId: string;
  name: string;
  color?: string | null;
  fillColor?: string | null;
}): Promise<CreateTemplateNodeTypeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.templateId) return { ok: false, reason: "Missing template." };
  const name = cleanName(input.name, "Category name");
  if (typeof name !== "string") return { ok: false, reason: name.reason };
  const color = cleanOptionalColor(input.color);
  if (color && typeof color !== "string")
    return { ok: false, reason: color.reason };
  const fillColor = cleanOptionalColor(input.fillColor);
  if (fillColor && typeof fillColor !== "string")
    return { ok: false, reason: fillColor.reason };

  const { data: template, error: templateErr } = await supabase
    .from("templates")
    .select("id,organization_id")
    .eq("id", input.templateId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (templateErr || !template) {
    return { ok: false, reason: missingRowReason(templateErr, "Template not found.", TEMPLATE_SAVE_FAILED) };
  }

  const { data: existingNodeTypes, error: sortErr } = await supabase
    .from("node_types")
    .select("id,name,sort_order")
    .eq("template_id", input.templateId)
    .eq("owner_id", user.id)
    .is("walkthrough_id", null)
    .is("deleted_at", null)
    .order("sort_order", { ascending: false })
    .order("created_at", { ascending: false });
  if (sortErr) return { ok: false, reason: dbErrorReason(sortErr, TEMPLATE_SAVE_FAILED) };
  const existingRows =
    (existingNodeTypes as Array<{
      id: string;
      name: string | null;
      sort_order: number | null;
    }> | null) ?? [];
  const normalizedName = normalizeCategoryName(name);
  if (
    existingRows.some(
      (row) =>
        typeof row.name === "string" &&
        normalizeCategoryName(row.name) === normalizedName,
    )
  ) {
    return { ok: false, reason: duplicateCategoryNameReason(name) };
  }
  const sortOrder = (existingRows[0]?.sort_order ?? -1) + 1;

  const templateOrganizationId =
    (template as { organization_id?: string | null }).organization_id ?? null;

  const { data, error } = await supabase
    .from("node_types")
    .insert({
      owner_id: user.id,
      organization_id: templateOrganizationId,
      template_id: input.templateId,
      walkthrough_id: null,
      client_id: randomUUID(),
      name,
      color,
      fill_color: fillColor ?? "#ffffff",
      sort_order: sortOrder,
    })
    .select("id")
    .single();

  if (error || !data)
    return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };

  if (isWebFeatureOn("suite")) {
    await linkCategoryToLibrary(supabase as never, { nodeTypeId: data.id, name, userId: user.id });
  }

  revalidatePath("/");
  return { ok: true, nodeTypeId: data.id };
}

/** A new Category made on the walk itself: it lives in that walk only, and no
 * Template changes. */
export async function createWalkthroughNodeTypeAction(input: {
  walkthroughId: string;
  name: string;
  color?: string | null;
  fillColor?: string | null;
}): Promise<CreateTemplateNodeTypeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const name = cleanName(input.name, "Category name");
  if (typeof name !== "string") return { ok: false, reason: name.reason };
  const color = cleanOptionalColor(input.color);
  if (color && typeof color !== "string") return { ok: false, reason: color.reason };
  const fillColor = cleanOptionalColor(input.fillColor);
  if (fillColor && typeof fillColor !== "string") return { ok: false, reason: fillColor.reason };

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };

  const { data: existing, error: existingErr } = await supabase
    .from("node_types")
    .select("name,sort_order")
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null);
  if (existingErr) return { ok: false, reason: dbErrorReason(existingErr, CATEGORY_SAVE_FAILED) };
  const rows = (existing as Array<{ name: string | null; sort_order: number | null }> | null) ?? [];
  if (rows.some((row) => normalizeCategoryName(row.name ?? "") === normalizeCategoryName(name))) {
    return { ok: false, reason: duplicateWalkCategoryReason(name) };
  }

  const { data, error } = await supabase
    .from("node_types")
    .insert({
      owner_id: user.id,
      template_id: null,
      walkthrough_id: access.walkthroughId,
      client_id: randomUUID(),
      name,
      color,
      fill_color: fillColor ?? "#ffffff",
      sort_order: Math.max(-1, ...rows.map((row) => row.sort_order ?? 0)) + 1,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, reason: dbErrorReason(error, CATEGORY_SAVE_FAILED) };

  if (isWebFeatureOn("suite")) {
    await linkCategoryToLibrary(supabase as never, { nodeTypeId: data.id, name, userId: user.id });
  }
  return { ok: true, nodeTypeId: data.id };
}

export async function updateTemplateNodeTypeAction(input: {
  nodeTypeId: string;
  name?: string;
  color?: string | null;
  fillColor?: string | null;
  textColor?: string | null;
  glyph?: string | null;
  iconStoragePath?: string | null;
  iconMode?: "inset" | "fullbleed";
  iconOffsetX?: number;
  iconOffsetY?: number;
  iconScale?: number;
  /** The Category's Types, the whole list in its order. */
  categoryTypes?: CategoryType[];
}): Promise<UpdateTemplateNodeTypeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.nodeTypeId) return { ok: false, reason: "Missing category." };
  const { data: nodeType, error: lookupError } = await supabase
    .from("node_types")
    .select("id,owner_id,walkthrough_id,template_id")
    .eq("id", input.nodeTypeId)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupError || !nodeType) {
    return { ok: false, reason: "Category not found." };
  }
  if (nodeType.walkthrough_id) {
    const access = await authorizeWalkthroughAction({
      supabase,
      userId: user.id,
      walkthroughId: nodeType.walkthrough_id,
      permission: "write",
    });
    if (!access) return { ok: false, reason: "Category not found." };
  } else if (nodeType.owner_id !== user.id) {
    return { ok: false, reason: "Category not found." };
  }
  const patch: Record<string, string | number | null | CategoryType[]> = {};

  if (input.categoryTypes !== undefined) {
    const checked = checkCategoryTypes(input.categoryTypes);
    if (!checked.ok) return checked;
    patch.category_types = checked.types;
  }
  if (input.name !== undefined) {
    const name = cleanName(input.name, "Category name");
    if (typeof name !== "string") return { ok: false, reason: name.reason };
    if (nodeType.template_id && !nodeType.walkthrough_id) {
      const { data: siblings, error: siblingsErr } = await supabase
        .from("node_types")
        .select("id,name")
        .eq("template_id", nodeType.template_id)
        .eq("owner_id", nodeType.owner_id)
        .is("walkthrough_id", null)
        .is("deleted_at", null);
      if (siblingsErr) return { ok: false, reason: dbErrorReason(siblingsErr, TEMPLATE_SAVE_FAILED) };
      const normalizedName = normalizeCategoryName(name);
      const duplicate = (
        (siblings as Array<{ id: string; name: string | null }> | null) ?? []
      ).some(
        (row) =>
          row.id !== input.nodeTypeId &&
          typeof row.name === "string" &&
          normalizeCategoryName(row.name) === normalizedName,
      );
      if (duplicate) {
        return { ok: false, reason: duplicateCategoryNameReason(name) };
      }
    }
    patch.name = name;
  }
  if (input.color !== undefined) {
    const color = cleanOptionalColor(input.color);
    if (color && typeof color !== "string")
      return { ok: false, reason: color.reason };
    // null = explicit "transparent / no ring" — persisted as null so the
    // render side knows to drop the border entirely.
    patch.color = color;
  }
  if (input.fillColor !== undefined) {
    const fillColor = cleanOptionalColor(input.fillColor);
    if (fillColor && typeof fillColor !== "string")
      return { ok: false, reason: fillColor.reason };
    patch.fill_color = fillColor;
  }
  if (input.textColor !== undefined) {
    if (input.textColor === null) {
      // Explicit clear → fall back to ring color at render time.
      patch.text_color = null;
    } else {
      const textColor = cleanOptionalColor(input.textColor);
      if (textColor && typeof textColor !== "string") {
        return { ok: false, reason: textColor.reason };
      }
      patch.text_color = textColor ?? null;
    }
  }
  if (input.glyph !== undefined) {
    const trimmed = (input.glyph ?? "").trim();
    patch.glyph = trimmed.length === 0 ? null : trimmed.slice(0, 2);
  }
  if (input.iconStoragePath !== undefined) {
    if (input.iconStoragePath !== null) {
      const expectedPrefix = `${user.id}/templates/node-types/${input.nodeTypeId}/`;
      if (!input.iconStoragePath.startsWith(expectedPrefix)) {
        return {
          ok: false,
          reason: "Icon storage path does not match category.",
        };
      }
      const actualUpload = await validateUploadedWalkthroughObject({
        supabase,
        storagePath: input.iconStoragePath,
        maxBytes: MAX_NODE_TYPE_ICON_BYTES,
        plan: user.accountPlan,
        billingPlanId: user.billingPlanId,
        allowedMimeTypes: ALLOWED_NODE_TYPE_ICON_MIME,
      });
      if (!actualUpload.ok) {
        await removeWalkthroughStorageObject(supabase, input.iconStoragePath);
        return { ok: false, reason: actualUpload.reason };
      }
    }
    patch.icon_storage_path = input.iconStoragePath;
  }
  if (input.iconMode !== undefined) {
    if (input.iconMode !== "inset" && input.iconMode !== "fullbleed") {
      return { ok: false, reason: "Invalid icon mode." };
    }
    patch.icon_mode = input.iconMode;
    if (input.iconMode === "fullbleed") {
      patch.color = null;
      patch.fill_color = null;
      patch.text_color = null;
    }
  }
  if (input.iconOffsetX !== undefined) {
    if (!Number.isFinite(input.iconOffsetX))
      return { ok: false, reason: "Invalid icon offset." };
    patch.icon_offset_x = clamp(input.iconOffsetX, -1, 1);
  }
  if (input.iconOffsetY !== undefined) {
    if (!Number.isFinite(input.iconOffsetY))
      return { ok: false, reason: "Invalid icon offset." };
    patch.icon_offset_y = clamp(input.iconOffsetY, -1, 1);
  }
  if (input.iconScale !== undefined) {
    if (!Number.isFinite(input.iconScale))
      return { ok: false, reason: "Invalid icon scale." };
    patch.icon_scale = clamp(input.iconScale, 0.1, 4);
  }
  if (Object.keys(patch).length === 0) return { ok: true };

  const { error } = await supabase
    .from("node_types")
    .update(patch)
    .eq("id", input.nodeTypeId)
    .is("deleted_at", null);

  if (isMissingTypesColumn(error)) return { ok: false, reason: "Types can’t be saved yet. Try again tomorrow." };
  if (error) return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };
  // Only the Category's owner can make entries in their own library.
  if (typeof patch.name === "string" && nodeType.owner_id === user.id && isWebFeatureOn("suite")) {
    await linkCategoryToLibrary(supabase as never, { nodeTypeId: input.nodeTypeId, name: patch.name, userId: user.id });
  }
  // Broad invalidation: template appearance changes are read by the home
  // page (templates list) AND every walkthrough detail page (node_types
  // join). Without the layout-scoped revalidate, an already-loaded
  // /walkthroughs/<id> would keep serving stale node_type rows on next
  // visit until a hard reload.
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function reorderTemplateNodeTypesAction(input: {
  templateId: string;
  nodeTypeIds: string[];
}): Promise<ReorderTemplateNodeTypesResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.templateId) return { ok: false, reason: "Missing template." };
  const orderedIds = uniqueIds(input.nodeTypeIds);
  if (orderedIds.length !== input.nodeTypeIds.filter(Boolean).length) {
    return { ok: false, reason: "Category order contains duplicates." };
  }
  if (orderedIds.some((id) => id.startsWith("temp-"))) {
    return {
      ok: false,
      reason: "Wait for new categories to finish saving before reordering.",
    };
  }

  const { data: template, error: templateErr } = await supabase
    .from("templates")
    .select("id")
    .eq("id", input.templateId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (templateErr || !template) {
    return { ok: false, reason: missingRowReason(templateErr, "Template not found.", TEMPLATE_SAVE_FAILED) };
  }

  const { data, error } = await supabase
    .from("node_types")
    .select("id")
    .eq("template_id", input.templateId)
    .eq("owner_id", user.id)
    .is("walkthrough_id", null)
    .is("deleted_at", null);
  if (error) return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };

  const currentIds = ((data as Array<{ id: string }> | null) ?? []).map(
    (nodeType) => nodeType.id,
  );
  const currentIdSet = new Set(currentIds);
  if (
    currentIds.length !== orderedIds.length ||
    orderedIds.some((id) => !currentIdSet.has(id))
  ) {
    return {
      ok: false,
      reason: "Category order is out of date. Refresh and try again.",
    };
  }

  const updates = await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from("node_types")
        .update({ sort_order: index })
        .eq("id", id)
        .eq("template_id", input.templateId)
        .eq("owner_id", user.id)
        .is("walkthrough_id", null)
        .is("deleted_at", null),
    ),
  );
  const failed = updates.find((result) => result.error);
  if (failed?.error) return { ok: false, reason: dbErrorReason(failed.error, TEMPLATE_SAVE_FAILED) };

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteTemplateNodeTypesAction(
  ids: string[],
): Promise<DeleteTemplateNodeTypesResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const nodeTypeIds = uniqueIds(ids);
  if (nodeTypeIds.length === 0) return { ok: true, deleted: 0 };

  const { data, error } = await ownedActiveNodeTypes(
    supabase,
    user.id,
    nodeTypeIds,
  );
  if (error) return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };
  const ownedIds = ((data as TemplateLibraryNodeTypeRow[] | null) ?? []).map(
    (nodeType) => nodeType.id,
  );
  if (ownedIds.length === 0) return { ok: true, deleted: 0 };

  const { error: updateErr } = await inIdChunks(ownedIds, (some) => supabase
    .from("node_types")
    .update({ template_id: null })
    .in("id", some)
    .eq("owner_id", user.id)
    .is("walkthrough_id", null)
    .is("deleted_at", null));
  if (updateErr) return { ok: false, reason: dbErrorReason(updateErr, TEMPLATE_SAVE_FAILED) };

  revalidatePath("/", "layout");
  return { ok: true, deleted: ownedIds.length };
}

export async function duplicateTemplateNodeTypesAction(
  ids: string[],
): Promise<DuplicateTemplateNodeTypesResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const nodeTypeIds = uniqueIds(ids);
  if (nodeTypeIds.length === 0) return { ok: true, duplicated: 0 };

  const { data, error } = await ownedActiveNodeTypes(
    supabase,
    user.id,
    nodeTypeIds,
  );
  if (error) return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };
  const sourceNodeTypes = (data as TemplateLibraryNodeTypeRow[] | null) ?? [];
  if (sourceNodeTypes.length === 0) return { ok: true, duplicated: 0 };

  const nextOrderByTemplate = new Map<string, number>();
  const takenByTemplate = new Map<string, Set<string>>();
  const copiedNodeTypes = [];
  const copiedFrom: string[] = [];
  for (const nodeType of sourceNodeTypes) {
    if (!nodeType.template_id) continue;
    let sortOrder = nextOrderByTemplate.get(nodeType.template_id);
    if (sortOrder === undefined) {
      const nextOrder = await nextNodeTypeSortOrder({
        supabase,
        userId: user.id,
        templateId: nodeType.template_id,
      });
      if (typeof nextOrder !== "number")
        return { ok: false, reason: nextOrder.reason };
      sortOrder = nextOrder;
    }
    const taken = takenByTemplate.get(nodeType.template_id)
      ?? await takenCategoryNames(supabase, user.id, nodeType.template_id);
    takenByTemplate.set(nodeType.template_id, taken);
    copiedFrom.push(nodeType.id);
    copiedNodeTypes.push(
      copyNodeTypeInsert({
        source: nodeType,
        ownerId: user.id,
        templateId: nodeType.template_id,
        organizationId: nodeType.organization_id ?? null,
        name: freeCategoryName(nodeType.name, taken),
        sortOrder,
      }),
    );
    nextOrderByTemplate.set(nodeType.template_id, sortOrder + 1);
  }
  if (copiedNodeTypes.length === 0) return { ok: true, duplicated: 0 };

  const { error: insertErr } = await supabase
    .from("node_types")
    .insert(copiedNodeTypes);
  if (insertErr) return { ok: false, reason: dbErrorReason(insertErr, TEMPLATE_SAVE_FAILED) };
  await copyCategoryTypes(supabase, copiedNodeTypes.map((row, index) => ({ from: copiedFrom[index]!, to: row.id })));

  revalidatePath("/", "layout");
  return { ok: true, duplicated: copiedNodeTypes.length };
}

export async function copyTemplateNodeTypesAction(input: {
  nodeTypeIds: string[];
  destinationTemplateId: string;
}): Promise<CopyTemplateNodeTypesResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const nodeTypeIds = uniqueIds(input.nodeTypeIds);
  if (!input.destinationTemplateId) {
    return { ok: false, reason: "Choose a destination template." };
  }
  if (nodeTypeIds.length === 0) return { ok: true, copied: 0 };

  const { data: destination, error: destinationErr } = await supabase
    .from("templates")
    .select(TEMPLATE_LIBRARY_TEMPLATE_COLUMNS)
    .eq("id", input.destinationTemplateId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (destinationErr || !destination) {
    return {
      ok: false,
      reason: missingRowReason(destinationErr, "Template not found.", TEMPLATE_SAVE_FAILED),
    };
  }

  const { data, error } = await ownedActiveNodeTypes(
    supabase,
    user.id,
    nodeTypeIds,
  );
  if (error) return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };
  const sourceNodeTypes = (data as TemplateLibraryNodeTypeRow[] | null) ?? [];
  if (sourceNodeTypes.length === 0) return { ok: true, copied: 0 };

  const destinationTemplate = destination as TemplateLibraryTemplateRow;
  const nextOrder = await nextNodeTypeSortOrder({
    supabase,
    userId: user.id,
    templateId: destinationTemplate.id,
  });
  if (typeof nextOrder !== "number")
    return { ok: false, reason: nextOrder.reason };
  const taken = await takenCategoryNames(supabase, user.id, destinationTemplate.id);
  const copiedNodeTypes = sourceNodeTypes.map((nodeType, index) =>
    copyNodeTypeInsert({
      source: nodeType,
      name: freeCategoryName(nodeType.name, taken),
      ownerId: user.id,
      templateId: destinationTemplate.id,
      organizationId: destinationTemplate.organization_id ?? null,
      sortOrder: nextOrder + index,
    }),
  );
  const { error: insertErr } = await supabase
    .from("node_types")
    .insert(await withLibraryLinks(supabase, copiedNodeTypes, user.id));
  if (insertErr) return { ok: false, reason: dbErrorReason(insertErr, TEMPLATE_SAVE_FAILED) };
  await copyCategoryTypes(supabase, copiedNodeTypes.map((row, index) => ({ from: sourceNodeTypes[index]!.id, to: row.id })));

  revalidatePath("/", "layout");
  return { ok: true, copied: copiedNodeTypes.length };
}

export async function moveTemplateNodeTypesAction(input: {
  nodeTypeIds: string[];
  destinationTemplateId: string;
}): Promise<MoveTemplateNodeTypesResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const nodeTypeIds = uniqueIds(input.nodeTypeIds);
  if (!input.destinationTemplateId) {
    return { ok: false, reason: "Choose a destination template." };
  }
  if (nodeTypeIds.length === 0) return { ok: true, moved: 0 };

  const { data: destination, error: destinationErr } = await supabase
    .from("templates")
    .select(TEMPLATE_LIBRARY_TEMPLATE_COLUMNS)
    .eq("id", input.destinationTemplateId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (destinationErr || !destination) {
    return {
      ok: false,
      reason: missingRowReason(destinationErr, "Template not found.", TEMPLATE_SAVE_FAILED),
    };
  }

  const { data, error } = await ownedActiveNodeTypes(
    supabase,
    user.id,
    nodeTypeIds,
  );
  if (error) return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };
  const sourceNodeTypes = (data as TemplateLibraryNodeTypeRow[] | null) ?? [];
  const ownedIds = sourceNodeTypes.map((nodeType) => nodeType.id);
  if (ownedIds.length === 0) return { ok: true, moved: 0 };

  const destinationTemplate = destination as TemplateLibraryTemplateRow;
  const nextOrder = await nextNodeTypeSortOrder({
    supabase,
    userId: user.id,
    templateId: destinationTemplate.id,
  });
  if (typeof nextOrder !== "number")
    return { ok: false, reason: nextOrder.reason };
  const taken = await takenCategoryNames(supabase, user.id, destinationTemplate.id);
  if (sourceNodeTypes.some((row) => row.template_id !== destinationTemplate.id && taken.has(normalizeCategoryName(row.name)))) {
    return { ok: false, reason: CATEGORY_MOVE_NAME_TAKEN };
  }
  const updates = await Promise.all(
    ownedIds.map((id, index) =>
      supabase
        .from("node_types")
        .update({
          template_id: destinationTemplate.id,
          organization_id: destinationTemplate.organization_id ?? null,
          sort_order: nextOrder + index,
        })
        .eq("id", id)
        .eq("owner_id", user.id)
        .is("walkthrough_id", null)
        .is("deleted_at", null),
    ),
  );
  const failed = updates.find((result) => result.error);
  if (failed?.error) return { ok: false, reason: dbErrorReason(failed.error, TEMPLATE_SAVE_FAILED) };

  revalidatePath("/", "layout");
  return { ok: true, moved: ownedIds.length };
}

export async function shareTemplateLibraryItemAction(input: {
  kind: "template" | "category";
  templateId?: string;
  nodeTypeId?: string;
  recipientEmail: string;
}): Promise<ShareTemplateLibraryItemResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const recipientEmail = cleanRecipientEmail(input.recipientEmail);
  if (typeof recipientEmail !== "string") {
    return { ok: false, reason: recipientEmail.reason };
  }
  if ((user.email ?? "").trim().toLowerCase() === recipientEmail) {
    return { ok: false, reason: "That's your own email. You already have this." };
  }

  let payload: TemplateSharePayload;
  let sourceTemplateId: string | null = null;
  let sourceNodeTypeId: string | null = null;

  if (input.kind === "template") {
    if (!input.templateId) return { ok: false, reason: "Missing template." };
    const { data: template, error: templateErr } = await supabase
      .from("templates")
      .select(TEMPLATE_LIBRARY_TEMPLATE_COLUMNS)
      .eq("id", input.templateId)
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (templateErr || !template) {
      return {
        ok: false,
        reason: missingRowReason(templateErr, "Template not found.", TEMPLATE_SAVE_FAILED),
      };
    }
    const { data: nodeTypes, error: nodeTypesErr } = await supabase
      .from("node_types")
      .select(TEMPLATE_LIBRARY_NODE_TYPE_COLUMNS)
      .eq("template_id", input.templateId)
      .eq("owner_id", user.id)
      .is("walkthrough_id", null)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (nodeTypesErr) return { ok: false, reason: dbErrorReason(nodeTypesErr, TEMPLATE_SAVE_FAILED) };
    const templateRow = template as TemplateLibraryTemplateRow;
    sourceTemplateId = templateRow.id;
    const typeRows = (nodeTypes as TemplateLibraryNodeTypeRow[] | null) ?? [];
    const categoryTypes = await readCategoryTypes(supabase, typeRows.map((row) => row.id));
    payload = {
      kind: "template",
      template: {
        name: templateRow.name,
        description: templateRow.description,
      },
      nodeTypes: typeRows.map((row) => ({
        ...snapshotNodeType(row),
        ...(categoryTypes.has(row.id) ? { category_types: categoryTypes.get(row.id) } : {}),
      })),
    };
  } else {
    if (!input.nodeTypeId) return { ok: false, reason: "Missing category." };
    const { data: nodeType, error: nodeTypeErr } = await supabase
      .from("node_types")
      .select(TEMPLATE_LIBRARY_NODE_TYPE_COLUMNS)
      .eq("id", input.nodeTypeId)
      .eq("owner_id", user.id)
      .is("walkthrough_id", null)
      .is("deleted_at", null)
      .maybeSingle();
    if (nodeTypeErr || !nodeType) {
      return {
        ok: false,
        reason: missingRowReason(nodeTypeErr, "Category not found.", TEMPLATE_SAVE_FAILED),
      };
    }
    const nodeTypeRow = nodeType as TemplateLibraryNodeTypeRow;
    sourceTemplateId = nodeTypeRow.template_id;
    sourceNodeTypeId = nodeTypeRow.id;
    const categoryTypes = (await readCategoryTypes(supabase, [nodeTypeRow.id])).get(nodeTypeRow.id);
    payload = {
      kind: "category",
      nodeType: { ...snapshotNodeType(nodeTypeRow), ...(categoryTypes ? { category_types: categoryTypes } : {}) },
    };
  }

  // One pending share per item and person (invites retest Dec 8, W2): a
  // second share made a second row, and they saw the item twice under
  // Shared with me.
  let pendingQuery = supabase
    .from("template_share_invites")
    .select("id")
    .eq("sender_id", user.id)
    .eq("recipient_email", recipientEmail)
    .eq("kind", input.kind)
    .eq("status", "pending")
    .limit(1);
  pendingQuery = sourceNodeTypeId
    ? pendingQuery.eq("source_node_type_id", sourceNodeTypeId)
    : pendingQuery.eq("source_template_id", sourceTemplateId ?? "");
  const { data: pending, error: pendingError } = await pendingQuery;
  if (isMissingTemplateShareInviteTableError(pendingError)) {
    return {
      ok: false,
      reason: "Template sharing needs the latest database migration.",
    };
  }
  if (pendingError) return { ok: false, reason: dbErrorReason(pendingError, TEMPLATE_SAVE_FAILED) };
  if ((pending ?? []).length > 0) {
    return {
      ok: false,
      reason: `${recipientEmail} already has this waiting under Shared with me.`,
    };
  }

  const shareId = randomUUID();
  const { error } = await supabase.from("template_share_invites").insert({
    id: shareId,
    sender_id: user.id,
    sender_email: user.email ?? null,
    recipient_email: recipientEmail,
    kind: input.kind,
    source_template_id: sourceTemplateId,
    source_node_type_id: sourceNodeTypeId,
    payload,
    status: "pending",
  });
  if (isMissingTemplateShareInviteTableError(error)) {
    return {
      ok: false,
      reason: "Template sharing needs the latest database migration.",
    };
  }
  if (error) return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };

  revalidatePath("/", "layout");
  return { ok: true, shareId };
}

export async function listTemplateLibrarySharesAction(): Promise<ListTemplateLibrarySharesResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const recipientEmail = (user.email ?? "").trim().toLowerCase();
  if (!recipientEmail) return { ok: true, shares: [] };

  const { data, error } = await supabase
    .from("template_share_invites")
    .select("id,sender_email,kind,payload,created_at")
    .eq("recipient_email", recipientEmail)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (isMissingTemplateShareInviteTableError(error))
    return { ok: true, shares: [] };
  if (error) return { ok: false, reason: dbErrorReason(error, TEMPLATE_SAVE_FAILED) };

  const shares = ((data as TemplateShareInviteRow[] | null) ?? [])
    .filter((share) => share.payload && share.payload.kind === share.kind)
    .map((share) => ({
      id: share.id,
      kind: share.kind,
      senderEmail: share.sender_email ?? null,
      title: shareTitle(share.payload),
      createdAt: share.created_at ?? null,
    }));
  return { ok: true, shares };
}

export async function acceptTemplateLibraryShareAction(input: {
  shareId: string;
  destinationTemplateId?: string;
}): Promise<AcceptTemplateLibraryShareResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const shareId = input.shareId.trim();
  const recipientEmail = (user.email ?? "").trim().toLowerCase();
  if (!shareId) return { ok: false, reason: "Missing share." };
  if (!recipientEmail)
    return { ok: false, reason: "Your account has no email." };

  const { data: share, error: shareErr } = await supabase
    .from("template_share_invites")
    .select("id,sender_id,recipient_email,kind,payload,status")
    .eq("id", shareId)
    .eq("recipient_email", recipientEmail)
    .eq("status", "pending")
    .maybeSingle();
  if (isMissingTemplateShareInviteTableError(shareErr)) {
    return {
      ok: false,
      reason: "Template sharing needs the latest database migration.",
    };
  }
  if (shareErr || !share) {
    return { ok: false, reason: missingRowReason(shareErr, "Share not found.", TEMPLATE_SAVE_FAILED) };
  }
  const invite = share as TemplateShareInviteRow;
  const payload = invite.payload;
  if (!payload || payload.kind !== invite.kind) {
    return { ok: false, reason: "Share payload is invalid." };
  }

  let templateId: string;
  let nodeTypeId: string | null = null;

  if (payload.kind === "template") {
    const quota = await assertCanCreateTemplate({
      supabase,
      userId: user.id,
      plan: user.accountPlan,
    });
    if (!quota.ok) return quota;

    templateId = randomUUID();
    const { error: templateErr } = await supabase.from("templates").insert({
      id: templateId,
      owner_id: user.id,
      organization_id: null,
      name: payload.template.name,
      description: payload.template.description,
      deleted_at: null,
    });
    if (templateErr) return { ok: false, reason: dbErrorReason(templateErr, TEMPLATE_SAVE_FAILED) };

    const copiedNodeTypes = [];
    for (const nodeType of payload.nodeTypes) {
      const copiedNodeTypeId = randomUUID();
      const iconStoragePath = await copyIconForRecipient({
        supabase,
        ownerId: user.id,
        nodeTypeId: copiedNodeTypeId,
        sourcePath: nodeType.icon_storage_path,
      });
      copiedNodeTypes.push(
        copyNodeTypeInsert({
          source: nodeType,
          ownerId: user.id,
          templateId,
          organizationId: null,
          iconStoragePath,
          sortOrder: nodeType.sort_order ?? copiedNodeTypes.length,
        }),
      );
      copiedNodeTypes[copiedNodeTypes.length - 1]!.id = copiedNodeTypeId;
    }
    if (copiedNodeTypes.length > 0) {
      const { error: nodeTypeErr } = await supabase
        .from("node_types")
        .insert(await withLibraryLinks(supabase, copiedNodeTypes, user.id));
      if (nodeTypeErr) return { ok: false, reason: dbErrorReason(nodeTypeErr, TEMPLATE_SAVE_FAILED) };
      await writeCategoryTypes(supabase, copiedNodeTypes.map((row, index) => ({
        id: row.id,
        types: categoryTypesOf(payload.nodeTypes[index]?.category_types),
      })));
    }
  } else {
    if (!input.destinationTemplateId) {
      return { ok: false, reason: "Choose a destination template." };
    }
    const { data: destination, error: destinationErr } = await supabase
      .from("templates")
      .select(TEMPLATE_LIBRARY_TEMPLATE_COLUMNS)
      .eq("id", input.destinationTemplateId)
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (destinationErr || !destination) {
      return {
        ok: false,
        reason: missingRowReason(destinationErr, "Template not found.", TEMPLATE_SAVE_FAILED),
      };
    }
    const destinationTemplate = destination as TemplateLibraryTemplateRow;
    templateId = destinationTemplate.id;
    const copiedNodeTypeId = randomUUID();
    nodeTypeId = copiedNodeTypeId;
    const iconStoragePath = await copyIconForRecipient({
      supabase,
      ownerId: user.id,
      nodeTypeId,
      sourcePath: payload.nodeType.icon_storage_path,
    });
    const nextOrder = await nextNodeTypeSortOrder({
      supabase,
      userId: user.id,
      templateId,
    });
    if (typeof nextOrder !== "number")
      return { ok: false, reason: nextOrder.reason };
    const copiedNodeType = copyNodeTypeInsert({
      source: payload.nodeType,
      name: freeCategoryName(payload.nodeType.name, await takenCategoryNames(supabase, user.id, templateId)),
      ownerId: user.id,
      templateId,
      organizationId: destinationTemplate.organization_id ?? null,
      iconStoragePath,
      sortOrder: nextOrder,
    });
    copiedNodeType.id = copiedNodeTypeId;
    const { error: nodeTypeErr } = await supabase
      .from("node_types")
      .insert(await withLibraryLinks(supabase, [copiedNodeType], user.id));
    if (nodeTypeErr) return { ok: false, reason: dbErrorReason(nodeTypeErr, TEMPLATE_SAVE_FAILED) };
    await writeCategoryTypes(supabase, [{ id: copiedNodeTypeId, types: categoryTypesOf(payload.nodeType.category_types) }]);
  }

  const acceptedAt = timestamp();
  const { error: acceptErr } = await supabase
    .from("template_share_invites")
    .update({
      status: "accepted",
      accepted_by: user.id,
      accepted_at: acceptedAt,
    })
    .eq("id", invite.id)
    .eq("recipient_email", recipientEmail)
    .eq("status", "pending");
  if (acceptErr) return { ok: false, reason: dbErrorReason(acceptErr, TEMPLATE_SAVE_FAILED) };

  revalidatePath("/", "layout");
  return { ok: true, templateId, nodeTypeId };
}

export async function createSignedUploadUrlForNodeTypeIconAction(input: {
  nodeTypeId: string;
  fileName: string;
  fileSize: number;
  fileType: string;
}): Promise<CreateSignedUploadUrlForNodeTypeIconResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.nodeTypeId) return { ok: false, reason: "Missing category." };
  if (input.fileSize <= 0) return { ok: false, reason: "Image is empty." };
  if (input.fileSize > MAX_NODE_TYPE_ICON_BYTES) {
    return { ok: false, reason: "Image is too large. Use 5 MB or less." };
  }
  if (!ALLOWED_NODE_TYPE_ICON_MIME.has(input.fileType)) {
    return { ok: false, reason: "Use PNG, JPG, WebP, SVG, AVIF, or HEIC." };
  }

  const { data: nodeType, error: lookupErr } = await supabase
    .from("node_types")
    .select("id,owner_id,walkthrough_id")
    .eq("id", input.nodeTypeId)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !nodeType) {
    return { ok: false, reason: "Category not found." };
  }
  if (nodeType.walkthrough_id) {
    const access = await authorizeWalkthroughAction({
      supabase,
      userId: user.id,
      walkthroughId: nodeType.walkthrough_id,
      permission: "write",
    });
    if (!access) return { ok: false, reason: "Category not found." };
  } else if (nodeType.owner_id !== user.id) {
    return { ok: false, reason: "Category not found." };
  }

  const ext =
    (input.fileName.split(".").pop() ?? "").toLowerCase() ||
    mimeToExt(input.fileType);
  if (
    !["png", "jpg", "jpeg", "webp", "svg", "avif", "heic", "heif"].includes(ext)
  ) {
    return { ok: false, reason: "Use PNG, JPG, WebP, SVG, AVIF, or HEIC." };
  }
  const storagePath = `${user.id}/templates/node-types/${input.nodeTypeId}/${randomUUID()}.${ext}`;
  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUploadUrl(storagePath);

  if (signErr || !signed) {
    return {
      ok: false,
      reason: dbErrorReason(signErr, TEMPLATE_SAVE_FAILED),
    };
  }

  return { ok: true, uploadUrl: signed.signedUrl, storagePath };
}
