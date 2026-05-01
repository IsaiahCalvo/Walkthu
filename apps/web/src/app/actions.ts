"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deriveWalkthroughName } from "@walkthrough/shared";
import { requireUser } from "@/lib/auth";
import {
  floorAssetFormatForFile,
  storagePathForFloorUpload,
} from "@/lib/floor-assets";
import { createClient } from "@/utils/supabase/server";

// ---------------------------------------------------------------------------
// Type exports for the new client-orchestrator-driven Server Actions.
// These three actions return discriminated-union results — they MUST NEVER
// call redirect() mid-flow (CONC-01 root-cause fix; see 02-PLAN-02 §objective).
// ---------------------------------------------------------------------------

export type CreateSignedUploadUrlInput = {
  fileName: string;
  fileSize: number;
  fileType: string;
};

export type CreateSignedUploadUrlResult =
  | {
      ok: true;
      walkthroughId: string;
      floorId: string;
      assetId: string;
      uploadUrl: string;
      storagePath: string;
    }
  | { ok: false; reason: string };

export type RegisterFloorAssetResult =
  | { ok: true }
  | { ok: false; reason: string };

export type GenerateReadOnlyShareLinkResult =
  | { ok: true; url: string }
  | { ok: false; reason: string };

export type RenameWalkthroughResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

export type DeleteWalkthroughsResult =
  | { ok: true; deleted: number }
  | { ok: false; reason: string };

export type CreateTemplateResult =
  | { ok: true; templateId: string }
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

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const MAX_NODE_TYPE_ICON_BYTES = 5 * 1024 * 1024;
const SVG_PREFIX_RE =
  /^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE\s+svg[^>]*>\s*)?<svg\b/i;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ALLOWED_NODE_TYPE_ICON_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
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

// ---------------------------------------------------------------------------
// FORM-DRIVEN ACTIONS (legacy callers still use <form action={...}>).
// These keep their (formData) => redirect() shape, but the inner
// uploadFloorPlan helper now THROWS instead of redirecting mid-flow — the
// outer action catches and emits a single redirect at the end.
// ---------------------------------------------------------------------------

function isNextRedirectError(err: unknown): boolean {
  // redirect() throws an Error whose message contains the internal
  // "NEXT_REDIRECT" marker. Re-throwing lets Next.js's framework handler
  // catch it. Source: node_modules/next/dist/docs/01-app/03-api-reference/04-functions/redirect.md
  return err instanceof Error && err.message.includes("NEXT_REDIRECT");
}

export async function createWalkthroughAction(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const floorPlan = formData.get("floorPlan");

  if (!(floorPlan instanceof File) || floorPlan.size === 0) {
    redirect("/?error=Choose%20a%20PDF%20or%20image%20to%20start");
  }

  try {
    const name = deriveWalkthroughName({ fileName: floorPlan.name });

    const { data: walkthrough, error } = await supabase
      .from("walkthroughs")
      .insert({
        owner_id: user.id,
        client_id: randomUUID(),
        name,
        address: null,
        status: "field-ready",
      })
      .select("id")
      .single();

    if (error || !walkthrough) {
      throw new Error(error?.message ?? "Create failed");
    }

    await supabase.from("node_types").insert({
      owner_id: user.id,
      walkthrough_id: walkthrough.id,
      client_id: randomUUID(),
      name: "Default",
      color: "#2563eb",
    });

    await uploadFloorPlan({
      userId: user.id,
      walkthroughId: walkthrough.id,
      floorName: name,
      file: floorPlan,
      levelIndex: 0,
    });

    revalidatePath("/");
    redirect(`/walkthroughs/${walkthrough.id}`);
  } catch (err) {
    if (isNextRedirectError(err)) throw err;
    const reason = err instanceof Error ? err.message : "Create failed";
    redirect(`/?error=${encodeURIComponent(reason)}`);
  }
}

export async function updateWalkthroughDetailsAction(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const walkthroughId = String(formData.get("walkthroughId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim() || null;

  if (!name) {
    redirect(`/walkthroughs/${walkthroughId}?error=Name%20cannot%20be%20blank`);
  }

  const { error } = await supabase
    .from("walkthroughs")
    .update({ name, address })
    .eq("id", walkthroughId)
    .eq("owner_id", user.id);

  if (error) {
    redirect(`/walkthroughs/${walkthroughId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath("/");
  revalidatePath(`/walkthroughs/${walkthroughId}`);
  redirect(`/walkthroughs/${walkthroughId}`);
}

export async function addFloorPlanAction(formData: FormData) {
  const user = await requireUser();
  const walkthroughId = String(formData.get("walkthroughId") ?? "");
  const floorName = String(formData.get("floorName") ?? "").trim() || "New floor";
  const levelIndex = Number(formData.get("levelIndex") ?? 0);
  const floorPlan = formData.get("floorPlan");

  if (!(floorPlan instanceof File) || floorPlan.size === 0) {
    redirect(`/walkthroughs/${walkthroughId}?error=Choose%20a%20floor%20plan`);
  }

  try {
    await uploadFloorPlan({
      userId: user.id,
      walkthroughId,
      floorName,
      file: floorPlan,
      levelIndex: Number.isFinite(levelIndex) ? levelIndex : 0,
    });

    revalidatePath(`/walkthroughs/${walkthroughId}`);
    redirect(`/walkthroughs/${walkthroughId}`);
  } catch (err) {
    if (isNextRedirectError(err)) throw err;
    const reason = err instanceof Error ? err.message : "Upload failed";
    redirect(`/walkthroughs/${walkthroughId}?error=${encodeURIComponent(reason)}`);
  }
}

export async function inviteViewerAction(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const walkthroughId = String(formData.get("walkthroughId") ?? "");
  const inviteeEmail = String(formData.get("inviteeEmail") ?? "").trim();

  if (!inviteeEmail) {
    redirect(`/walkthroughs/${walkthroughId}?error=Email%20is%20required`);
  }

  const { error } = await supabase.from("walkthrough_shares").upsert(
    {
      walkthrough_id: walkthroughId,
      owner_id: user.id,
      invitee_email: inviteeEmail,
      role: "viewer",
      revoked_at: null,
    },
    { onConflict: "walkthrough_id,invitee_email" },
  );

  if (error) {
    redirect(`/walkthroughs/${walkthroughId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath(`/walkthroughs/${walkthroughId}`);
  redirect(`/walkthroughs/${walkthroughId}`);
}

// ---------------------------------------------------------------------------
// CLIENT-ORCHESTRATOR-DRIVEN ACTIONS (called from upload-flow.ts).
// Return { ok, reason } discriminated unions; NEVER call redirect().
// ---------------------------------------------------------------------------

export async function createSignedUploadUrlAction(
  input: CreateSignedUploadUrlInput,
): Promise<CreateSignedUploadUrlResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // (b) Empty-file guard
  if (!Number.isFinite(input.fileSize) || input.fileSize <= 0) {
    return { ok: false, reason: "Empty file" };
  }
  // (c) 100 MB cap
  if (input.fileSize > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: "File too large — 100 MB max." };
  }

  // (d) Re-derive format SERVER-SIDE — never trust input.fileType for routing.
  const lowerName = input.fileName.toLowerCase();
  if (lowerName.endsWith(".svg") || input.fileType === "image/svg+xml") {
    return {
      ok: false,
      reason: "SVG isn't supported yet — try PDF, PNG, JPG, or HEIC",
    };
  }
  let format: ReturnType<typeof floorAssetFormatForFile>;
  try {
    format = floorAssetFormatForFile({
      name: input.fileName,
      type: input.fileType,
    } as File);
  } catch (err) {
    const reason =
      err instanceof Error
        ? err.message
        : "Unsupported format — try PDF, PNG, JPG, or HEIC.";
    return { ok: false, reason };
  }

  const walkthroughId = randomUUID();
  const floorId = randomUUID();
  const assetId = randomUUID();

  const storagePath = storagePathForFloorUpload({
    ownerId: user.id,
    walkthroughId,
    assetId,
    kind: "source",
    file: { name: input.fileName, type: input.fileType } as File,
  });

  const name = deriveWalkthroughName({ fileName: input.fileName });

  // (h-k) Insert metadata rows BEFORE generating the signed URL — order:
  // walkthroughs → floors → floor_assets. Roll back in reverse order on failure.
  const { error: walkthroughErr } = await supabase
    .from("walkthroughs")
    .insert({
      id: walkthroughId,
      owner_id: user.id,
      client_id: randomUUID(),
      name,
      address: null,
      status: "field-ready",
    });

  if (walkthroughErr) {
    console.error(
      "[createSignedUploadUrlAction] walkthroughs insert failed",
      { reason: walkthroughErr.message, fileName: input.fileName },
    );
    return { ok: false, reason: walkthroughErr.message };
  }

  const { error: floorErr } = await supabase.from("floors").insert({
    id: floorId,
    owner_id: user.id,
    walkthrough_id: walkthroughId,
    client_id: randomUUID(),
    name,
    level_index: 0,
  });

  if (floorErr) {
    console.error(
      "[createSignedUploadUrlAction] floors insert failed — rolling back walkthroughs row",
      { reason: floorErr.message, walkthroughId, fileName: input.fileName },
    );
    await supabase
      .from("walkthroughs")
      .delete()
      .eq("id", walkthroughId)
      .eq("owner_id", user.id);
    return { ok: false, reason: floorErr.message };
  }

  const { error: assetErr } = await supabase.from("floor_assets").insert({
    id: assetId,
    owner_id: user.id,
    walkthrough_id: walkthroughId,
    floor_id: floorId,
    client_id: randomUUID(),
    kind: "source",
    format,
    storage_path: storagePath,
    original_filename: input.fileName,
  });

  if (assetErr) {
    console.error(
      "[createSignedUploadUrlAction] floor_assets insert failed — rolling back floors + walkthroughs rows",
      {
        reason: assetErr.message,
        walkthroughId,
        floorId,
        assetId,
        fileName: input.fileName,
      },
    );
    await supabase
      .from("floors")
      .delete()
      .eq("id", floorId)
      .eq("owner_id", user.id);
    await supabase
      .from("walkthroughs")
      .delete()
      .eq("id", walkthroughId)
      .eq("owner_id", user.id);
    return { ok: false, reason: assetErr.message };
  }

  // (l) Three inserts succeeded — now generate the signed upload URL.
  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUploadUrl(storagePath);

  if (signErr || !signed) {
    console.error(
      "[createSignedUploadUrlAction] createSignedUploadUrl failed — rolling back all three rows",
      {
        reason: signErr?.message ?? "no signedUrl returned",
        walkthroughId,
        floorId,
        assetId,
        storagePath,
        fileName: input.fileName,
      },
    );
    // Roll back all three inserts in reverse order.
    await supabase
      .from("floor_assets")
      .delete()
      .eq("id", assetId)
      .eq("owner_id", user.id);
    await supabase
      .from("floors")
      .delete()
      .eq("id", floorId)
      .eq("owner_id", user.id);
    await supabase
      .from("walkthroughs")
      .delete()
      .eq("id", walkthroughId)
      .eq("owner_id", user.id);
    return {
      ok: false,
      reason: signErr?.message ?? "Failed to create signed upload URL",
    };
  }

  // (m) NOTE: do NOT revalidatePath here — the walkthrough is not "complete"
  // until registerFloorAssetAction confirms the bytes uploaded.
  return {
    ok: true,
    walkthroughId,
    floorId,
    assetId,
    uploadUrl: signed.signedUrl,
    storagePath,
  };
}

export async function registerFloorAssetAction(input: {
  walkthroughId: string;
  floorId: string;
  assetId: string;
}): Promise<RegisterFloorAssetResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // (b) Server-side magic-byte SVG check (T-02-02-07 belt-and-suspenders).
  const { data: assetRow } = await supabase
    .from("floor_assets")
    .select("storage_path")
    .eq("id", input.assetId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!assetRow) {
    console.error(
      "[registerFloorAssetAction] asset row not found",
      { assetId: input.assetId, walkthroughId: input.walkthroughId },
    );
    return { ok: false, reason: "Asset not found." };
  }

  const { data: blob, error: dlErr } = await supabase.storage
    .from("walkthrough-assets")
    .download(assetRow.storage_path);

  if (dlErr || !blob) {
    console.error(
      "[registerFloorAssetAction] storage download failed — bytes likely never uploaded",
      {
        reason: dlErr?.message ?? "no blob returned",
        storagePath: assetRow.storage_path,
        walkthroughId: input.walkthroughId,
      },
    );
    return {
      ok: false,
      reason: dlErr?.message ?? "Failed to read uploaded bytes.",
    };
  }

  const head = await blob.slice(0, 64).arrayBuffer();
  const text = new TextDecoder("utf-8", { fatal: false }).decode(head);
  if (SVG_PREFIX_RE.test(text)) {
    console.error(
      "[registerFloorAssetAction] server-side SVG sniff matched — rolling back walkthrough/floor/asset",
      {
        storagePath: assetRow.storage_path,
        walkthroughId: input.walkthroughId,
        prefix: text.slice(0, 64),
      },
    );
    // Delete the storage object FIRST, then roll back metadata rows.
    await supabase.storage
      .from("walkthrough-assets")
      .remove([assetRow.storage_path]);
    await supabase
      .from("floor_assets")
      .delete()
      .eq("id", input.assetId)
      .eq("owner_id", user.id);
    await supabase
      .from("floors")
      .delete()
      .eq("id", input.floorId)
      .eq("owner_id", user.id);
    await supabase
      .from("walkthroughs")
      .delete()
      .eq("id", input.walkthroughId)
      .eq("owner_id", user.id);
    return { ok: false, reason: "Upload rejected: SVG content detected." };
  }

  // (c) UNCONDITIONAL active_asset_id update — this is the line-206 bug fix
  // from the legacy uploadFloorPlan helper. PDFs need active_asset_id set so
  // getWalkthroughDetails can find the source asset.
  const { error: updateErr } = await supabase
    .from("floors")
    .update({ active_asset_id: input.assetId })
    .eq("id", input.floorId)
    .eq("owner_id", user.id);

  if (updateErr) {
    console.error(
      "[registerFloorAssetAction] floors.active_asset_id update failed — walkthrough left in inconsistent state",
      {
        reason: updateErr.message,
        floorId: input.floorId,
        assetId: input.assetId,
        walkthroughId: input.walkthroughId,
      },
    );
    return { ok: false, reason: updateErr.message };
  }

  // (e) Now safe to revalidate — walkthrough is fully assembled.
  revalidatePath("/");
  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return { ok: true };
}

export async function generateReadOnlyShareLinkAction(input: {
  walkthroughId: string;
}): Promise<GenerateReadOnlyShareLinkResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("walkthroughs")
    .select("id")
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (error || !data) {
    return { ok: false, reason: "Walkthrough not found." };
  }

  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  if (!base) {
    return { ok: false, reason: "App URL not configured." };
  }

  const url = `${base}/walkthroughs/${input.walkthroughId}`;
  return { ok: true, url };
}

export async function renameWalkthroughAction(input: {
  walkthroughId: string;
  name: string;
}): Promise<RenameWalkthroughResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const trimmed = input.name.trim();
  if (!trimmed) {
    return { ok: false, reason: "Name cannot be blank." };
  }
  if (trimmed.length > 200) {
    return { ok: false, reason: "Name is too long (max 200 chars)." };
  }
  // Defensive: strip ASCII control chars (0x00–0x1F) other than space.
  // Tab/newline in a title input would either be sanitized by the browser
  // <input type="text"> or — if synthesized via the Server Action call —
  // need to be rejected here. The character-class form `[\x00-\x1f]` covers
  // the entire C0 control range WITHOUT rejecting hyphens (an early draft
  // wrote `[-\x1f]` which collapsed to "hyphen OR \x1f" and rejected real
  // walkthrough names like "Collier NYC - 120 East 23rd Street").
  // (no-control-regex is not enabled by the project's eslint config; no
  // disable directive needed.)
  if (/[\x00-\x1f]/.test(trimmed)) {
    return { ok: false, reason: "Name contains invalid characters." };
  }

  const { data, error } = await supabase
    .from("walkthroughs")
    .update({ name: trimmed })
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)
    .select("updated_at")
    .single();

  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Save failed." };
  }

  revalidatePath("/");
  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return { ok: true, updatedAt: data.updated_at };
}

export async function createTemplateAction(input: {
  name: string;
  description?: string | null;
}): Promise<CreateTemplateResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const name = cleanName(input.name, "Template name");
  if (typeof name !== "string") return { ok: false, reason: name.reason };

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
  iconStoragePath?: string | null;
}): Promise<UpdateTemplateNodeTypeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.nodeTypeId) return { ok: false, reason: "Missing category." };
  const patch: Record<string, string | null> = {};

  if (input.name !== undefined) {
    const name = cleanName(input.name, "Category name");
    if (typeof name !== "string") return { ok: false, reason: name.reason };
    patch.name = name;
  }
  if (input.color !== undefined) {
    const color = cleanOptionalColor(input.color);
    if (color && typeof color !== "string") return { ok: false, reason: color.reason };
    patch.color = color ?? "#2563eb";
  }
  if (input.fillColor !== undefined) {
    const fillColor = cleanOptionalColor(input.fillColor);
    if (fillColor && typeof fillColor !== "string") return { ok: false, reason: fillColor.reason };
    patch.fill_color = fillColor ?? "#ffffff";
  }
  if (input.iconStoragePath !== undefined) {
    patch.icon_storage_path = input.iconStoragePath;
  }
  if (Object.keys(patch).length === 0) return { ok: true };

  const { error } = await supabase
    .from("node_types")
    .update(patch)
    .eq("id", input.nodeTypeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null);

  if (error) return { ok: false, reason: error.message };
  revalidatePath("/");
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
    return { ok: false, reason: "Use PNG, JPG, WebP, or GIF." };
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
  if (!["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) {
    return { ok: false, reason: "Use PNG, JPG, WebP, or GIF." };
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

// ---------------------------------------------------------------------------
// Plan 02-06 FIX 2: bulk delete from Home tab.
// Schema (20260425153252_phase1_capture_schema.sql) declares ON DELETE CASCADE
// from walkthroughs to: floors, walkthrough_shares, floor_assets, nodes, notes,
// node_links, node_types, media_assets, audio_recordings, audio_ranges,
// transcripts, action_items, movement_paths. So a single
// `delete from walkthroughs where id = any(ids) and owner_id = auth.uid()`
// cleans up every DB row. Storage objects live OUTSIDE the SQL FK graph and
// must be deleted explicitly via the Storage API.
// ---------------------------------------------------------------------------

export async function deleteWalkthroughsAction(
  ids: string[],
): Promise<DeleteWalkthroughsResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!Array.isArray(ids) || ids.length === 0) {
    return { ok: true, deleted: 0 };
  }

  // (a) Ownership filter: pull only the ids the caller actually owns.
  const { data: owned, error: ownErr } = await supabase
    .from("walkthroughs")
    .select("id")
    .in("id", ids)
    .eq("owner_id", user.id);

  if (ownErr) {
    return { ok: false, reason: ownErr.message };
  }

  const ownedIds = (owned ?? []).map((row) => row.id);
  if (ownedIds.length === 0) {
    // None matched — caller doesn't own any of these (or they don't exist).
    return { ok: true, deleted: 0 };
  }

  // (b) Collect storage paths for owned walkthroughs' floor_assets.
  const { data: assets, error: assetsErr } = await supabase
    .from("floor_assets")
    .select("storage_path")
    .in("walkthrough_id", ownedIds)
    .eq("owner_id", user.id);

  if (assetsErr) {
    return { ok: false, reason: assetsErr.message };
  }

  const storagePaths = (assets ?? [])
    .map((a) => a.storage_path)
    .filter((p): p is string => typeof p === "string" && p.length > 0);

  // (c) Delete storage objects FIRST. Per the spec: if Storage cleanup fails
  // for one object, log and continue — don't block DB rows. The Storage
  // delete API is best-effort and may leave orphans on partial failure;
  // those are recoverable later via a janitor sweep, but losing the DB row
  // would be much harder to recover from.
  if (storagePaths.length > 0) {
    const { error: storageErr } = await supabase.storage
      .from("walkthrough-assets")
      .remove(storagePaths);
    if (storageErr) {
      // Best-effort log — Storage cleanup is non-blocking by design
      // (orphans are recoverable; lost DB rows are not).
      console.warn(
        `[deleteWalkthroughsAction] Storage cleanup partial failure: ${storageErr.message}`,
      );
    }
  }

  // (d) Cascade-delete the parent rows. The DB does the rest.
  const { error: delErr } = await supabase
    .from("walkthroughs")
    .delete()
    .in("id", ownedIds)
    .eq("owner_id", user.id);

  if (delErr) {
    return { ok: false, reason: delErr.message };
  }

  revalidatePath("/");
  return { ok: true, deleted: ownedIds.length };
}

// =============================================================================
// PHASE 3 — Pin layer / popup / sidebar / drawer Server Actions (D-47).
// All return discriminated unions; never call redirect() — Phase 2 CONC-01 lesson.
// =============================================================================

export type CreateNodeInput = {
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  nodeTypeId?: string | null;
};
export type CreateNodeResult =
  | { ok: true; node: { id: string; title: string; pageIndex: number; xPct: number; yPct: number; floorId: string; walkthroughId: string; nodeTypeId: string | null; updatedAt: string } }
  | { ok: false; reason: string };

export async function createNodeAction(input: CreateNodeInput): Promise<CreateNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // Validate
  if (!input.walkthroughId || !input.floorId) return { ok: false, reason: "Missing walkthrough or floor reference." };
  if (!Number.isInteger(input.pageIndex) || input.pageIndex < 0) return { ok: false, reason: "Invalid page index." };
  if (!Number.isFinite(input.xPct) || input.xPct < 0 || input.xPct > 1) return { ok: false, reason: "Invalid x position." };
  if (!Number.isFinite(input.yPct) || input.yPct < 0 || input.yPct > 1) return { ok: false, reason: "Invalid y position." };

  if (input.nodeTypeId) {
    const { data: nodeType, error: nodeTypeErr } = await supabase
      .from("node_types")
      .select("id")
      .eq("id", input.nodeTypeId)
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (nodeTypeErr || !nodeType) {
      return { ok: false, reason: nodeTypeErr?.message ?? "Node type not found." };
    }
  }

  const { data, error } = await supabase.rpc("create_node_with_auto_name", {
    p_walkthrough_id: input.walkthroughId,
    p_floor_id: input.floorId,
    p_owner_id: user.id,
    p_client_id: randomUUID(),
    p_page_index: input.pageIndex,
    p_x_pct: input.xPct,
    p_y_pct: input.yPct,
    p_node_type_id: input.nodeTypeId ?? null,
  });
  if (error || !data || (Array.isArray(data) && data.length === 0)) {
    return { ok: false, reason: error?.message ?? "Create failed." };
  }
  const row = Array.isArray(data) ? data[0] : data;

  // No revalidatePath: a full RSC restream re-mounts the asset-canvas / PDF
  // page wrappers, which can change wrapper dimensions by a pixel or two and
  // visually shift every percentage-positioned pin (the "nodes settle two
  // positions after first place + mouse move" report). PinLayer carries the
  // new node in optimistic client state until the user reloads. Matches the
  // updateNodeAction / upsertNodeNotesAction pattern.
  return {
    ok: true,
    node: {
      id: row.id,
      title: row.title,
      pageIndex: row.page_index,
      xPct: Number(row.x_pct),
      yPct: Number(row.y_pct),
      floorId: row.floor_id,
      walkthroughId: row.walkthrough_id,
      nodeTypeId: row.node_type_id ?? null,
      updatedAt: row.updated_at,
    },
  };
}

export type UpdateNodeInput = {
  nodeId: string;
  title?: string;
  pageIndex?: number;
  xPct?: number;
  yPct?: number;
  floorId?: string;
  nodeTypeId?: string | null;
};
export type UpdateNodeResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

export async function updateNodeAction(input: UpdateNodeInput): Promise<UpdateNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const patch: Record<string, unknown> = {};
  if (typeof input.title === "string") {
    const t = input.title.trim();
    if (t.length > 200) return { ok: false, reason: "Title too long (max 200)." };
    patch.title = t.length === 0 ? "Untitled node" : t;
  }
  if (input.pageIndex !== undefined) {
    if (!Number.isInteger(input.pageIndex) || input.pageIndex < 0) return { ok: false, reason: "Invalid page index." };
    patch.page_index = input.pageIndex;
  }
  if (input.xPct !== undefined) {
    if (!Number.isFinite(input.xPct) || input.xPct < 0 || input.xPct > 1) return { ok: false, reason: "Invalid x." };
    patch.x_pct = input.xPct;
  }
  if (input.yPct !== undefined) {
    if (!Number.isFinite(input.yPct) || input.yPct < 0 || input.yPct > 1) return { ok: false, reason: "Invalid y." };
    patch.y_pct = input.yPct;
  }
  if (input.floorId) patch.floor_id = input.floorId;
  if (input.nodeTypeId !== undefined) {
    if (input.nodeTypeId) {
      const { data: nodeType, error: nodeTypeErr } = await supabase
        .from("node_types")
        .select("id")
        .eq("id", input.nodeTypeId)
        .eq("owner_id", user.id)
        .is("deleted_at", null)
        .maybeSingle();
      if (nodeTypeErr || !nodeType) {
        return { ok: false, reason: nodeTypeErr?.message ?? "Node type not found." };
      }
    }
    patch.node_type_id = input.nodeTypeId || null;
  }
  if (Object.keys(patch).length === 0) return { ok: false, reason: "No fields to update." };

  const { data, error } = await supabase
    .from("nodes")
    .update(patch)
    .eq("id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .select("walkthrough_id, updated_at")
    .single();
  if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };

  // No revalidatePath here — pin moves and title edits are optimistic on the
  // client (Plan 04 inline-style mutation, Plan 05 popup-header local state).
  // Forcing a route revalidation on every drag end / blur causes the entire
  // viewer to re-stream, pdf-renderer to remount, and the pin layer's portal
  // targets to re-search — manifesting as the page "flashing" and pins
  // disappearing for a frame. Surfaced during Plan 03-09 manual verification.
  return { ok: true, updatedAt: data.updated_at };
}

export type DeleteNodeResult = { ok: true } | { ok: false; reason: string };

export async function deleteNodeAction(input: { nodeId: string }): Promise<DeleteNodeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // Look up the walkthroughId before delete (needed for revalidate + storage path).
  const { data: node, error: lookupErr } = await supabase
    .from("nodes")
    .select("id, walkthrough_id, owner_id")
    .eq("id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .single();
  if (lookupErr || !node) return { ok: false, reason: lookupErr?.message ?? "Node not found." };

  // 1. Soft-delete the node row. FK ON DELETE CASCADE on the schema would HARD-delete dependents;
  //    we use soft-delete to match Phase 1 SyncableEntity convention. Set deleted_at on the node and
  //    on its dependents in one transaction-like sequence.
  const now = new Date().toISOString();
  const { error: nodeErr } = await supabase
    .from("nodes")
    .update({ deleted_at: now })
    .eq("id", input.nodeId)
    .eq("owner_id", user.id);
  if (nodeErr) return { ok: false, reason: nodeErr.message };

  // 2. Soft-delete dependent rows (notes / media_assets). FK CASCADE on hard delete would handle this,
  //    but soft delete is safer for offline-sync compatibility (Phase 5).
  await supabase.from("notes").update({ deleted_at: now }).eq("node_id", input.nodeId).eq("owner_id", user.id);
  await supabase.from("media_assets").update({ deleted_at: now }).eq("node_id", input.nodeId).eq("owner_id", user.id);
  // audio_ranges: link table — also soft-delete if it has deleted_at; otherwise leave alone (Phase 5 owns it).
  // (Schema: audio_ranges has node_id but no deleted_at column — left as-is per Phase 5 boundary.)

  // 3. Storage cleanup — list and remove all objects under walkthroughs/{wId}/nodes/{nodeId}/.
  //    Pattern from deleteWalkthroughsAction. Best-effort — log on error
  //    but don't roll back the soft-delete (storage objects can be reaped by a later sweeper).
  const prefix = `walkthroughs/${node.walkthrough_id}/nodes/${input.nodeId}`;
  const { data: media } = await supabase.storage.from("walkthrough-assets").list(`${prefix}/media`, { limit: 1000 });
  const { data: audio } = await supabase.storage.from("walkthrough-assets").list(`${prefix}/audio`, { limit: 1000 });
  const toRemove = [
    ...(media ?? []).map((f) => `${prefix}/media/${f.name}`),
    ...(audio ?? []).map((f) => `${prefix}/audio/${f.name}`),
  ];
  if (toRemove.length > 0) {
    const { error: rmErr } = await supabase.storage.from("walkthrough-assets").remove(toRemove);
    if (rmErr && process.env.NODE_ENV !== "production") {
      console.warn("[deleteNodeAction] storage cleanup partial failure", rmErr.message);
    }
  }

  // 03.5-09j: no revalidatePath — full RSC restream re-mounts the asset-canvas
  // and PDF page wrappers, which causes pins to visually shift (the same
  // failure mode Plan 03-09 fixed for create). The client dispatches
  // NODE_DELETED to mark the row as locally tombstoned.
  return { ok: true };
}

export type UpsertNodeNotesInput = {
  nodeId: string;
  text: string;     // TipTap JSON string per D-32
  inputKind?: "typed" | "stylus";
};
export type UpsertNodeNotesResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

export async function upsertNodeNotesAction(input: UpsertNodeNotesInput): Promise<UpsertNodeNotesResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.nodeId) return { ok: false, reason: "Missing node reference." };
  if (typeof input.text !== "string") return { ok: false, reason: "Notes must be a string." };
  if (input.text.length > 1_000_000) return { ok: false, reason: "Notes too large (max 1 MB)." };

  // Resolve walkthroughId via node lookup (also enforces ownership).
  const { data: node, error: nodeErr } = await supabase
    .from("nodes")
    .select("id, walkthrough_id")
    .eq("id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .single();
  if (nodeErr || !node) return { ok: false, reason: nodeErr?.message ?? "Node not found." };

  // Find existing per-pin notes row, or insert.
  const { data: existing } = await supabase
    .from("notes")
    .select("id")
    .eq("node_id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (existing) {
    const { data, error } = await supabase
      .from("notes")
      .update({ text: input.text, input_kind: input.inputKind ?? "typed" })
      .eq("id", existing.id)
      .eq("owner_id", user.id)
      .select("updated_at")
      .single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — notes UI is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  } else {
    const { data, error } = await supabase
      .from("notes")
      .insert({
        owner_id: user.id,
        walkthrough_id: node.walkthrough_id,
        floor_id: null,
        node_id: input.nodeId,
        client_id: randomUUID(),
        input_kind: input.inputKind ?? "typed",
        text: input.text,
      })
      .select("updated_at")
      .single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — notes UI is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  }
}

export type UpsertWalkthroughNotesInput = {
  walkthroughId: string;
  text: string;
};
export type UpsertWalkthroughNotesResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

export async function upsertWalkthroughNotesAction(input: UpsertWalkthroughNotesInput): Promise<UpsertWalkthroughNotesResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId) return { ok: false, reason: "Missing walkthrough reference." };
  if (typeof input.text !== "string") return { ok: false, reason: "Notes must be a string." };
  if (input.text.length > 1_000_000) return { ok: false, reason: "Notes too large (max 1 MB)." };

  const { data: wt, error: wtErr } = await supabase
    .from("walkthroughs").select("id").eq("id", input.walkthroughId).eq("owner_id", user.id).is("deleted_at", null).single();
  if (wtErr || !wt) return { ok: false, reason: wtErr?.message ?? "Walkthrough not found." };

  const { data: existing } = await supabase
    .from("notes").select("id")
    .eq("walkthrough_id", input.walkthroughId).eq("owner_id", user.id)
    .is("node_id", null).is("floor_id", null).is("deleted_at", null)
    .maybeSingle();

  if (existing) {
    const { data, error } = await supabase
      .from("notes").update({ text: input.text, input_kind: "typed" })
      .eq("id", existing.id).eq("owner_id", user.id)
      .select("updated_at").single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — walkthrough-notes drawer is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  } else {
    const { data, error } = await supabase
      .from("notes").insert({
        owner_id: user.id, walkthrough_id: input.walkthroughId,
        floor_id: null, node_id: null, client_id: randomUUID(),
        input_kind: "typed", text: input.text,
      })
      .select("updated_at").single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — walkthrough-notes drawer is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  }
}

export type CreateSignedUploadUrlForPinMediaInput = {
  nodeId: string;
  kind: "photo" | "video" | "audio";
  fileName: string;
  fileSize: number;
  fileType: string;
};
export type CreateSignedUploadUrlForPinMediaResult =
  | { ok: true; uploadUrl: string; mediaAssetId: string; storagePath: string }
  | { ok: false; reason: string };

const MAX_PIN_UPLOAD_BYTES = 100 * 1024 * 1024;   // 100 MB cap, matches Phase 2.
const ALLOWED_AUDIO_MIME = new Set(["audio/mpeg", "audio/mp4", "audio/wav", "audio/webm", "audio/x-m4a", "audio/aac"]);

export async function createSignedUploadUrlForPinMediaAction(
  input: CreateSignedUploadUrlForPinMediaInput,
): Promise<CreateSignedUploadUrlForPinMediaResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // 1. Validate file type / kind alignment.
  if (!input.fileName || input.fileSize <= 0) return { ok: false, reason: "Empty or unnamed file." };
  if (input.fileSize > MAX_PIN_UPLOAD_BYTES) return { ok: false, reason: "File too large (max 100 MB)." };
  if (input.kind === "photo") {
    if (!input.fileType.startsWith("image/")) return { ok: false, reason: "Photo must be an image file." };
  } else if (input.kind === "video") {
    if (!input.fileType.startsWith("video/")) return { ok: false, reason: "Video must be a video file." };
  } else if (input.kind === "audio") {
    // Defensively strip any `;codecs=...` parameter — MediaRecorder emits e.g.
    // "audio/webm;codecs=opus" and clients may forward it without normalizing.
    const bareType = (input.fileType ?? "").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_AUDIO_MIME.has(bareType)) {
      return { ok: false, reason: "Audio must be mp3, mp4/m4a, wav, or webm." };
    }
  } else {
    return { ok: false, reason: "Unsupported media kind." };
  }

  // 2. Look up node + ownership (also resolves walkthrough_id and floor_id for the pre-insert row).
  const { data: node, error: nodeErr } = await supabase
    .from("nodes")
    .select("id, walkthrough_id, floor_id")
    .eq("id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .single();
  if (nodeErr || !node) return { ok: false, reason: nodeErr?.message ?? "Node not found." };

  // 3. Compute storage path (D-49). Extension derived from fileName, falling back to MIME.
  const ext = (input.fileName.split(".").pop() ?? "").toLowerCase() || mimeToExt(input.fileType);
  if (!ext) return { ok: false, reason: "Could not determine file extension." };
  const mediaAssetId = randomUUID();
  const folder = input.kind === "audio" ? "audio" : "media";
  // Path MUST start with `${user.id}/` so the bucket's INSERT RLS policy
  // (`walkthrough_assets_owner_insert`) accepts the signed-URL creation —
  // it requires `(storage.foldername(name))[1] = auth.uid()::text` exactly,
  // mirroring the Phase 2 floor_assets convention in
  // packages/shared/src/storage.ts/walkthroughStoragePath.
  const storagePath = `${user.id}/walkthroughs/${node.walkthrough_id}/nodes/${node.id}/${folder}/${mediaAssetId}.${ext}`;

  // 4. Pre-insert the media_assets row (captured_at_ms = Date.now() per planner-locked
  //    decision; deleteMediaAction is the rollback path for a failed upload).
  const { error: insertErr } = await supabase
    .from("media_assets")
    .insert({
      id: mediaAssetId,
      owner_id: user.id,
      walkthrough_id: node.walkthrough_id,
      floor_id: node.floor_id,
      node_id: node.id,
      kind: input.kind,
      storage_path: storagePath,
      client_id: randomUUID(),
      captured_at_ms: Date.now(),
    });
  if (insertErr) {
    return { ok: false, reason: insertErr.message };
  }

  // 5. Generate the signed upload URL.
  const { data: signed, error: signErr } = await supabase
    .storage
    .from("walkthrough-assets")
    .createSignedUploadUrl(storagePath);
  if (signErr || !signed) {
    // Roll back the inserted row before returning (per planner-locked decision: delete on signed-URL error).
    await supabase.from("media_assets").delete().eq("id", mediaAssetId).eq("owner_id", user.id);
    return { ok: false, reason: signErr?.message ?? "Could not create upload URL." };
  }

  return { ok: true, uploadUrl: signed.signedUrl, mediaAssetId, storagePath };
}

// Local helper — keep alongside the action body, NOT exported.
function mimeToExt(mime: string): string {
  if (mime === "audio/mpeg") return "mp3";
  if (mime === "audio/mp4" || mime === "audio/x-m4a" || mime === "audio/aac") return "m4a";
  if (mime === "audio/wav") return "wav";
  if (mime === "audio/webm") return "webm";
  if (mime.startsWith("image/")) return mime.slice("image/".length);
  if (mime.startsWith("video/")) return mime.slice("video/".length);
  return "";
}

export type AttachMediaInput = { nodeId: string; mediaAssetId: string };
export type AttachMediaResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function attachMediaAction(input: AttachMediaInput): Promise<AttachMediaResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.nodeId || !input.mediaAssetId) return { ok: false, reason: "Missing node or asset reference." };

  const { data: node, error: nodeErr } = await supabase
    .from("nodes").select("walkthrough_id").eq("id", input.nodeId).eq("owner_id", user.id).is("deleted_at", null).single();
  if (nodeErr || !node) return { ok: false, reason: nodeErr?.message ?? "Node not found." };

  const { error } = await supabase
    .from("media_assets")
    .update({ captured_at_ms: Date.now() })
    .eq("id", input.mediaAssetId).eq("node_id", input.nodeId).eq("owner_id", user.id);
  if (error) return { ok: false, reason: error.message };

  // 03.5-09j: no revalidatePath — popup MEDIA_UPLOAD_CONFIRMED already
  // pushes the new MediaRecord into client state via the optimistic
  // chassis so the carousel updates without a full page reload.
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Phase 03.5-04 (D-14) — return a 24h signed-read URL for a media_asset row.
//
// The TipTap image NodeView inserts an optimistic blob: URL on paste / drop /
// upload, then must swap to a real URL the <img> tag can render. The base
// `attachMediaAction` only returns `{ ok: true }` — it doesn't surface the
// URL because the carousel reads URLs separately (server-side). For editor
// inserts we need the URL up-front, so this action looks up the asset row,
// validates ownership, and returns a fresh signed-read URL. Same 24h TTL as
// the carousel's server-side `signedMediaUrl` helper in lib/walkthroughs.ts.
//
// IMPORTANT: this action does NOT call `revalidatePath` — Phase 03's
// optimistic-no-revalidate chassis applies (Plan 04 RESEARCH §B / Risk #3).
// ---------------------------------------------------------------------------

export type GetSignedReadUrlForMediaAssetInput = { mediaAssetId: string };
export type GetSignedReadUrlForMediaAssetResult =
  | { ok: true; signedReadUrl: string }
  | { ok: false; reason: string };

export async function getSignedReadUrlForMediaAssetAction(
  input: GetSignedReadUrlForMediaAssetInput,
): Promise<GetSignedReadUrlForMediaAssetResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.mediaAssetId) {
    return { ok: false, reason: "Missing media reference." };
  }

  const { data: row, error: lookupErr } = await supabase
    .from("media_assets")
    .select("storage_path")
    .eq("id", input.mediaAssetId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .single();
  if (lookupErr || !row) {
    return { ok: false, reason: lookupErr?.message ?? "Media asset not found." };
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUrl(row.storage_path, 60 * 60 * 24);
  if (signErr || !signed) {
    return { ok: false, reason: signErr?.message ?? "Could not create read URL." };
  }

  return { ok: true, signedReadUrl: signed.signedUrl };
}

export type DeleteMediaInput = { mediaAssetId: string };
export type DeleteMediaResult = { ok: true } | { ok: false; reason: string };

export async function deleteMediaAction(input: DeleteMediaInput): Promise<DeleteMediaResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.mediaAssetId) return { ok: false, reason: "Missing media reference." };

  // Look up the row first so we can read storage_path and walkthrough_id (for revalidate).
  const { data: row, error: lookupErr } = await supabase
    .from("media_assets")
    .select("id, storage_path, walkthrough_id")
    .eq("id", input.mediaAssetId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .single();
  if (lookupErr || !row) return { ok: false, reason: lookupErr?.message ?? "Media not found." };

  // 1. Soft-delete the row (matches Phase 1 SyncableEntity convention; preserves audit trail).
  const now = new Date().toISOString();
  const { error: updateErr } = await supabase
    .from("media_assets")
    .update({ deleted_at: now })
    .eq("id", input.mediaAssetId)
    .eq("owner_id", user.id);
  if (updateErr) return { ok: false, reason: updateErr.message };

  // 2. Remove the Storage object — best-effort. If it fails, log under non-production
  //    and proceed; the soft-delete already hides the row from the UI.
  const { error: rmErr } = await supabase.storage.from("walkthrough-assets").remove([row.storage_path]);
  if (rmErr && process.env.NODE_ENV !== "production") {
    console.warn("[deleteMediaAction] storage removal failed", rmErr.message);
  }

  // 03.5-09j: no revalidatePath — the carousel dispatches MEDIA_DELETED on
  // success so the row tombstones in client state and the carousel re-renders
  // without a full RSC restream (which would re-mount asset-canvas / pin
  // overlays — see Plan 03-09 D-32).
  return { ok: true };
}

export type AttachAudioInput = { nodeId: string; mediaAssetId: string };
export type AttachAudioResult = { ok: true } | { ok: false; reason: string };

export async function attachAudioAction(input: AttachAudioInput): Promise<AttachAudioResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.nodeId || !input.mediaAssetId) return { ok: false, reason: "Missing node or asset reference." };

  // Audio-specific guard: confirm the row's kind is 'audio' before attaching.
  const { data: row, error: lookupErr } = await supabase
    .from("media_assets")
    .select("id, kind")
    .eq("id", input.mediaAssetId)
    .eq("node_id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .single();
  if (lookupErr || !row) return { ok: false, reason: lookupErr?.message ?? "Audio asset not found." };
  if (row.kind !== "audio") return { ok: false, reason: "Asset is not an audio recording." };

  // Delegate to attachMediaAction for the actual update + revalidate.
  return attachMediaAction({ nodeId: input.nodeId, mediaAssetId: input.mediaAssetId });
}

export type DeleteAudioInput = { audioId: string };
export type DeleteAudioResult = { ok: true } | { ok: false; reason: string };

export async function deleteAudioAction(input: DeleteAudioInput): Promise<DeleteAudioResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.audioId) return { ok: false, reason: "Missing audio reference." };

  // Audio-specific guard: confirm the row's kind is 'audio' before delegating.
  const { data: row, error: lookupErr } = await supabase
    .from("media_assets")
    .select("id, kind")
    .eq("id", input.audioId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .single();
  if (lookupErr || !row) return { ok: false, reason: lookupErr?.message ?? "Audio not found." };
  if (row.kind !== "audio") return { ok: false, reason: "Asset is not an audio recording." };

  // Delegate to deleteMediaAction for the soft-delete + storage remove + revalidate.
  return deleteMediaAction({ mediaAssetId: input.audioId });
}

// =============================================================================
// PHASE 5 PLAN 01 — Audio lifecycle Server Actions (AUD-01 / AUD-02 / AUD-04).
// All return discriminated unions; never call redirect() — Phase 2 CONC-01
// lesson. Mobile (Phase 5 / AUD-03) owns actual audio capture; these actions
// only manage the *lifecycle row* + per-node range stamps.
// =============================================================================

export type StartWalkthroughRecordingInput = { walkthroughId: string };
export type StartWalkthroughRecordingResult =
  | { ok: true; recordingId: string }
  | { ok: false; reason: string };

export async function startWalkthroughRecordingAction(
  input: StartWalkthroughRecordingInput,
): Promise<StartWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId) {
    return { ok: false, reason: "Missing walkthrough reference." };
  }

  // Ownership check — also lets us bail with a clear message if the
  // walkthrough was deleted or doesn't belong to the caller.
  const { data: wt, error: wtErr } = await supabase
    .from("walkthroughs")
    .select("id")
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (wtErr || !wt) {
    return { ok: false, reason: wtErr?.message ?? "Walkthrough not found." };
  }

  // AUD-01 idempotency: if there's already an active (ended_at IS NULL,
  // deleted_at IS NULL) recording for this walkthrough, return its id rather
  // than creating a second. The Phase 1 schema's
  // `audio_recordings_one_master_per_walkthrough_idx` enforces this at the
  // DB level too — but pre-checking gives us a clean `{ ok: true }` instead
  // of a unique-violation error in the common "user double-clicks Start" path.
  const { data: existing } = await supabase
    .from("audio_recordings")
    .select("id")
    .eq("walkthrough_id", input.walkthroughId)
    .eq("owner_id", user.id)
    .is("ended_at", null)
    .is("deleted_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing) {
    return { ok: true, recordingId: existing.id };
  }

  const recordingId = randomUUID();
  const { data, error } = await supabase
    .from("audio_recordings")
    .insert({
      id: recordingId,
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
      client_id: randomUUID(),
      started_at: new Date().toISOString(),
      // storage_path stays NULL — bytes are owned by Phase 5 mobile (AUD-03).
    })
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Could not start recording." };
  }

  // The viewer top bar uses `router.refresh()` to pick up the new state, so
  // a `revalidatePath` here would just bounce the entire RSC stream and
  // remount the canvas/pin layers (Phase 03 lesson). Skip it.
  return { ok: true, recordingId: data.id };
}

export type EndWalkthroughRecordingInput = { recordingId: string };
export type EndWalkthroughRecordingResult =
  | { ok: true; durationMs: number }
  | { ok: false; reason: string };

export async function endWalkthroughRecordingAction(
  input: EndWalkthroughRecordingInput,
): Promise<EndWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }

  // Look up started_at + ended_at so we can compute duration AND bail if the
  // recording is already ended (idempotent end is a no-op success).
  const { data: row, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, started_at, ended_at, duration_ms")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) {
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }

  if (row.ended_at) {
    // Already ended — return the stored duration without overwriting.
    return { ok: true, durationMs: row.duration_ms ?? 0 };
  }

  const endedAt = new Date();
  const startedAt = new Date(row.started_at);
  const durationMs = Math.max(0, endedAt.getTime() - startedAt.getTime());

  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({
      ended_at: endedAt.toISOString(),
      duration_ms: durationMs,
    })
    .eq("id", input.recordingId)
    .eq("owner_id", user.id);
  if (updateErr) {
    return { ok: false, reason: updateErr.message };
  }

  return { ok: true, durationMs };
}

export type AttachNodeAudioRangeInput = {
  recordingId: string;
  nodeId: string;
  startMs: number;
  endMs?: number | null;
};
export type AttachNodeAudioRangeResult =
  | { ok: true; rangeId: string }
  | { ok: false; reason: string };

export async function attachNodeAudioRangeAction(
  input: AttachNodeAudioRangeInput,
): Promise<AttachNodeAudioRangeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId || !input.nodeId) {
    return { ok: false, reason: "Missing recording or node reference." };
  }
  if (!Number.isFinite(input.startMs) || input.startMs < 0) {
    return { ok: false, reason: "Invalid startMs." };
  }
  if (
    input.endMs !== undefined &&
    input.endMs !== null &&
    (!Number.isFinite(input.endMs) || input.endMs < input.startMs)
  ) {
    return { ok: false, reason: "Invalid endMs." };
  }

  // Resolve the recording's walkthrough_id (also enforces ownership).
  const { data: rec, error: recErr } = await supabase
    .from("audio_recordings")
    .select("id, walkthrough_id")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (recErr || !rec) {
    return { ok: false, reason: recErr?.message ?? "Recording not found." };
  }

  // Sanity-check the node belongs to the same walkthrough + same owner.
  const { data: node, error: nodeErr } = await supabase
    .from("nodes")
    .select("id, walkthrough_id")
    .eq("id", input.nodeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (nodeErr || !node) {
    return { ok: false, reason: nodeErr?.message ?? "Node not found." };
  }
  if (node.walkthrough_id !== rec.walkthrough_id) {
    return { ok: false, reason: "Node and recording belong to different walkthroughs." };
  }

  const endMs = input.endMs ?? null;
  const durationMs = endMs === null ? null : Math.max(0, endMs - input.startMs);
  const rangeId = randomUUID();

  const { data, error } = await supabase
    .from("audio_ranges")
    .insert({
      id: rangeId,
      owner_id: user.id,
      walkthrough_id: rec.walkthrough_id,
      recording_id: input.recordingId,
      node_id: input.nodeId,
      start_ms: input.startMs,
      end_ms: endMs,
      duration_ms: durationMs,
    })
    .select("id")
    .single();
  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Could not attach range." };
  }

  return { ok: true, rangeId: data.id };
}

// ---------------------------------------------------------------------------
// LEGACY HELPER — used only by createWalkthroughAction and addFloorPlanAction
// (form-driven flows). The new dropzone uses the signed-URL flow above and
// does NOT call this. Throws Error instead of redirect() so the outer action
// can convert errors to a single end-of-action redirect.
// ---------------------------------------------------------------------------

type UploadFloorPlanInput = {
  userId: string;
  walkthroughId: string;
  floorName: string;
  file: File;
  levelIndex: number;
};

async function uploadFloorPlan(input: UploadFloorPlanInput) {
  const supabase = await createClient();
  const format = floorAssetFormatForFile(input.file);
  const floorId = randomUUID();
  const assetId = randomUUID();
  const storagePath = storagePathForFloorUpload({
    ownerId: input.userId,
    walkthroughId: input.walkthroughId,
    assetId,
    kind: "source",
    file: input.file,
  });

  const { error: uploadError } = await supabase.storage
    .from("walkthrough-assets")
    .upload(storagePath, input.file, {
      contentType: input.file.type || "application/octet-stream",
      upsert: false,
    });

  if (uploadError) {
    throw new Error(uploadError.message ?? "Upload failed");
  }

  const { error: floorError } = await supabase.from("floors").insert({
    id: floorId,
    owner_id: input.userId,
    walkthrough_id: input.walkthroughId,
    client_id: randomUUID(),
    name: input.floorName,
    level_index: input.levelIndex,
  });

  if (floorError) {
    throw new Error(floorError.message ?? "Failed to insert floor row");
  }

  const { error: assetError } = await supabase.from("floor_assets").insert({
    id: assetId,
    owner_id: input.userId,
    walkthrough_id: input.walkthroughId,
    floor_id: floorId,
    client_id: randomUUID(),
    kind: "source",
    format,
    storage_path: storagePath,
    original_filename: input.file.name,
  });

  if (assetError) {
    throw new Error(assetError.message ?? "Failed to insert floor_asset row");
  }

  // UNCONDITIONAL active_asset_id update — line-206 PDF special-case removed
  // (RESEARCH.md §Q5). PDFs are now treated consistently with images.
  await supabase
    .from("floors")
    .update({ active_asset_id: assetId })
    .eq("id", floorId)
    .eq("owner_id", input.userId);
}
