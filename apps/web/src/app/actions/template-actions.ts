"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { planConfigFor, type AccountPlan } from "@/lib/account-plan";

export type CreateTemplateResult =
  | { ok: true; templateId: string }
  | { ok: false; reason: string };

export type UpdateTemplateResult =
  | { ok: true }
  | { ok: false; reason: string };

export type CreateTemplateNodeTypeResult =
  | { ok: true; nodeTypeId: string }
  | { ok: false; reason: string };

export type UpdateTemplateNodeTypeResult =
  | { ok: true }
  | { ok: false; reason: string };

export type CreateSignedUploadUrlForNodeTypeIconResult =
  | { ok: true; uploadUrl: string; storagePath: string }
  | { ok: false; reason: string };

const MAX_NODE_TYPE_ICON_BYTES = 5 * 1024 * 1024;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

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

function cleanName(value: string, label: string): string | { reason: string } {
  const trimmed = value.trim();
  if (!trimmed) return { reason: `${label} cannot be blank.` };
  if (trimmed.length > 80) return { reason: `${label} is too long (max 80 chars).` };
  return trimmed;
}

function cleanOptionalColor(value: string | null | undefined): string | null | { reason: string } {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  if (!HEX_COLOR_RE.test(trimmed)) return { reason: "Use a hex color like #2563eb." };
  return trimmed.toLowerCase();
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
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
  if (error) return { ok: false, reason: error.message };
  if ((count ?? 0) >= limit) {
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

  if (error || !data) return { ok: false, reason: error?.message ?? "Create failed." };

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

  const { error } = await supabase
    .from("templates")
    .update(patch)
    .eq("id", input.templateId)
    .eq("owner_id", user.id)
    .is("deleted_at", null);

  if (error) return { ok: false, reason: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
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
  const name = cleanName(input.name, "Node type name");
  if (typeof name !== "string") return { ok: false, reason: name.reason };
  const color = cleanOptionalColor(input.color);
  if (color && typeof color !== "string") return { ok: false, reason: color.reason };
  const fillColor = cleanOptionalColor(input.fillColor);
  if (fillColor && typeof fillColor !== "string") return { ok: false, reason: fillColor.reason };

  const { data: template, error: templateErr } = await supabase
    .from("templates")
    .select("id")
    .eq("id", input.templateId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (templateErr || !template) {
    return { ok: false, reason: templateErr?.message ?? "Template not found." };
  }

  const { data, error } = await supabase
    .from("node_types")
    .insert({
      owner_id: user.id,
      template_id: input.templateId,
      walkthrough_id: null,
      client_id: randomUUID(),
      name,
      color,
      fill_color: fillColor ?? "#ffffff",
    })
    .select("id")
    .single();

  if (error || !data) return { ok: false, reason: error?.message ?? "Create failed." };

  revalidatePath("/");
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
}): Promise<UpdateTemplateNodeTypeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.nodeTypeId) return { ok: false, reason: "Missing category." };
  const patch: Record<string, string | number | null> = {};

  if (input.name !== undefined) {
    const name = cleanName(input.name, "Category name");
    if (typeof name !== "string") return { ok: false, reason: name.reason };
    patch.name = name;
  }
  if (input.color !== undefined) {
    const color = cleanOptionalColor(input.color);
    if (color && typeof color !== "string") return { ok: false, reason: color.reason };
    // null = explicit "transparent / no ring" — persisted as null so the
    // render side knows to drop the border entirely.
    patch.color = color;
  }
  if (input.fillColor !== undefined) {
    const fillColor = cleanOptionalColor(input.fillColor);
    if (fillColor && typeof fillColor !== "string") return { ok: false, reason: fillColor.reason };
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
    if (!Number.isFinite(input.iconOffsetX)) return { ok: false, reason: "Invalid icon offset." };
    patch.icon_offset_x = clamp(input.iconOffsetX, -1, 1);
  }
  if (input.iconOffsetY !== undefined) {
    if (!Number.isFinite(input.iconOffsetY)) return { ok: false, reason: "Invalid icon offset." };
    patch.icon_offset_y = clamp(input.iconOffsetY, -1, 1);
  }
  if (input.iconScale !== undefined) {
    if (!Number.isFinite(input.iconScale)) return { ok: false, reason: "Invalid icon scale." };
    patch.icon_scale = clamp(input.iconScale, 0.1, 4);
  }
  if (Object.keys(patch).length === 0) return { ok: true };

  const { error } = await supabase
    .from("node_types")
    .update(patch)
    .eq("id", input.nodeTypeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null);

  if (error) return { ok: false, reason: error.message };
  // Broad invalidation: template appearance changes are read by the home
  // page (templates list) AND every walkthrough detail page (node_types
  // join). Without the layout-scoped revalidate, an already-loaded
  // /walkthroughs/<id> would keep serving stale node_type rows on next
  // visit until a hard reload.
  revalidatePath("/", "layout");
  return { ok: true };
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
    .select("id")
    .eq("id", input.nodeTypeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !nodeType) {
    return { ok: false, reason: lookupErr?.message ?? "Category not found." };
  }

  const ext = (input.fileName.split(".").pop() ?? "").toLowerCase() || mimeToExt(input.fileType);
  if (!["png", "jpg", "jpeg", "webp", "svg", "avif", "heic", "heif"].includes(ext)) {
    return { ok: false, reason: "Use PNG, JPG, WebP, SVG, AVIF, or HEIC." };
  }
  const storagePath = `${user.id}/templates/node-types/${input.nodeTypeId}/${randomUUID()}.${ext}`;
  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUploadUrl(storagePath);

  if (signErr || !signed) {
    return { ok: false, reason: signErr?.message ?? "Could not create upload URL." };
  }

  return { ok: true, uploadUrl: signed.signedUrl, storagePath };
}
