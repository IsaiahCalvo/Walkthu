"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  buildEvenTranscriptCues,
  cleanTranscriptText,
  computePausedDurationMs,
  computeRecordingDurationMs,
  deriveWalkthroughName,
  normalizeTranscriptCues,
  textFromTranscriptCues,
  type MeetingIntelligence,
  type MeetingDocumentJson,
  type TranscriptCue,
} from "@walkthrough/shared";
import { requireUser } from "@/lib/auth";
import {
  floorAssetFormatForFile,
  storagePathForFloorUpload,
} from "@/lib/floor-assets";
import {
  expiryPolicyToTimestamp,
  type ExpiryPolicy,
} from "@/lib/share-links";
import { generateShareToken } from "@/lib/share-links-server";
import { createClient } from "@/utils/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  canUseCloudTranscription,
  cloudTranscriptionLimitSecondsForBillingPlan,
  includedCloudTranscriptionCountForBillingPlan,
  maxCloudTranscriptionSecondsForBillingPlan,
  planConfigFor,
} from "@/lib/account-plan";
import {
  canManageWorkspace,
  canRemoveMember,
  createInviteToken,
  isValidInviteEmail,
  normalizeInviteEmail,
  normalizeOrganizationRole,
  seatAvailability,
  type OrganizationRole,
} from "@/lib/organizations";
import { sendOrganizationInviteEmail } from "@/lib/email-server";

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

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const MAX_NODE_TYPE_ICON_BYTES = 5 * 1024 * 1024;
const SVG_PREFIX_RE =
  /^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE\s+svg[^>]*>\s*)?<svg\b/i;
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

async function assertCanCreateWalkthrough(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  plan: import("@/lib/account-plan").AccountPlan;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const limit = planConfigFor(input.plan ?? "free").activeWalkthroughLimit;
  if (limit === null) return { ok: true };
  const { count, error } = await input.supabase
    .from("walkthroughs")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", input.userId)
    .is("deleted_at", null);
  if (error) return { ok: false, reason: error.message };
  if ((count ?? 0) >= limit) {
    return {
      ok: false,
      reason: `Free accounts are limited to ${limit} active walkthroughs. Upgrade to Pro for unlimited walkthroughs.`,
    };
  }
  return { ok: true };
}

async function assertCanCreateTemplate(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  plan: import("@/lib/account-plan").AccountPlan;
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

async function assertStorageAvailable(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  plan: import("@/lib/account-plan").AccountPlan;
  additionalBytes: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const storageGb = planConfigFor(input.plan ?? "free").storageGb;
  if (storageGb === null) return { ok: true };
  const limitBytes = storageGb * 1024 * 1024 * 1024;
  const { data, error } = await input.supabase.storage
    .from("walkthrough-assets")
    .list(input.userId, { limit: 1000, sortBy: { column: "name", order: "asc" } });
  if (error) return { ok: false, reason: error.message };
  const usedBytes = (data ?? []).reduce(
    (sum, item) => sum + Number(item.metadata?.size ?? 0),
    0,
  );
  if (usedBytes + input.additionalBytes > limitBytes) {
    return {
      ok: false,
      reason: `This upload would exceed the ${storageGb} GB storage limit for your plan.`,
    };
  }
  return { ok: true };
}

async function findActiveRecordingId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ownerId: string,
  walkthroughId: string,
): Promise<{ id: string; started_at: string } | null> {
  const { data } = await supabase
    .from("audio_recordings")
    .select("id,started_at")
    .eq("walkthrough_id", walkthroughId)
    .eq("owner_id", ownerId)
    .is("ended_at", null)
    .is("deleted_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return data ?? null;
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

async function activeOrganizationIdForUser(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", userId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return data?.organization_id ?? null;
}

export async function createWalkthroughAction(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const floorPlan = formData.get("floorPlan");

  if (!(floorPlan instanceof File) || floorPlan.size === 0) {
    redirect("/?error=Choose%20a%20PDF%20or%20image%20to%20start");
  }

  try {
    const organizationId = await activeOrganizationIdForUser(supabase, user.id);
    const walkthroughQuota = await assertCanCreateWalkthrough({
      supabase,
      userId: user.id,
      plan: user.accountPlan,
    });
    if (!walkthroughQuota.ok) throw new Error(walkthroughQuota.reason);
    const storageQuota = await assertStorageAvailable({
      supabase,
      userId: user.id,
      plan: user.accountPlan,
      additionalBytes: floorPlan.size,
    });
    if (!storageQuota.ok) throw new Error(storageQuota.reason);

    const name = deriveWalkthroughName({ fileName: floorPlan.name });

    const { data: walkthrough, error } = await supabase
      .from("walkthroughs")
      .insert({
        owner_id: user.id,
        organization_id: organizationId,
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
      organization_id: organizationId,
      walkthrough_id: walkthrough.id,
      client_id: randomUUID(),
      name: "Default",
      color: "#2563eb",
    });

    await uploadFloorPlan({
      userId: user.id,
      organizationId,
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
    const supabase = await createClient();
    const organizationId = await activeOrganizationIdForUser(supabase, user.id);
    await uploadFloorPlan({
      userId: user.id,
      organizationId,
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
  const walkthroughQuota = await assertCanCreateWalkthrough({
    supabase,
    userId: user.id,
    plan: user.accountPlan,
  });
  if (!walkthroughQuota.ok) return walkthroughQuota;
  const storageQuota = await assertStorageAvailable({
    supabase,
    userId: user.id,
    plan: user.accountPlan,
    additionalBytes: input.fileSize,
  });
  if (!storageQuota.ok) return storageQuota;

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
  const organizationId = await activeOrganizationIdForUser(supabase, user.id);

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
      organization_id: organizationId,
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
    organization_id: organizationId,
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
    organization_id: organizationId,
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

// ---------------------------------------------------------------------------
// SHARE-01 / SHARE-02 — Public share links with expiry.
//
// These three actions manage the `share_links` table created in
// supabase/migrations/20260430210000_share_links.sql. Owner-only via
// requireUser() + ownership check on the walkthrough. Tokens are minted
// server-side (24 random bytes → 32-char base64url) so they never leave the
// server logic without being persisted.
//
// Diagnostic seams `[share:link-created]` / `[share:link-revoked]` per
// memory/feedback_debug_when_asking_test.md. Token logged is masked
// (first 8 chars + "...") so a transcript paste doesn't leak the secret.
// Stripped at next phase close.
// ---------------------------------------------------------------------------

export type ShareLinkRecord = {
  id: string;
  walkthroughId: string;
  token: string;
  url: string;
  expiresAt: string | null;
  revokedAt: string | null;
  viewCount: number;
  lastViewedAt: string | null;
  createdAt: string;
};

export type CreateShareLinkInput = {
  walkthroughId: string;
  expiryPolicy: ExpiryPolicy;
};
export type CreateShareLinkResult =
  | { ok: true; link: ShareLinkRecord }
  | { ok: false; reason: string };

function shareLinkUrl(token: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  // Trim trailing slash so we don't produce double-slash links.
  const trimmed = base.endsWith("/") ? base.slice(0, -1) : base;
  return `${trimmed}/shared/${token}`;
}

export async function createShareLinkAction(
  input: CreateShareLinkInput,
): Promise<CreateShareLinkResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // Ownership check.
  const { data: wt, error: wtErr } = await supabase
    .from("walkthroughs")
    .select("id")
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (wtErr || !wt) {
    return { ok: false, reason: "Walkthrough not found." };
  }

  const expiresAt = expiryPolicyToTimestamp(input.expiryPolicy);
  // 'never' → null. Custom policies that fail to parse also return null —
  // distinguish with a typeof check on the input itself.
  if (
    typeof input.expiryPolicy === "object" &&
    input.expiryPolicy !== null &&
    "customExpiresAt" in input.expiryPolicy &&
    expiresAt === null
  ) {
    return { ok: false, reason: "Custom expiry must be a future date." };
  }

  const token = generateShareToken();

  const { data, error } = await supabase
    .from("share_links")
    .insert({
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
      token,
      expires_at: expiresAt,
    })
    .select("id, walkthrough_id, token, expires_at, revoked_at, view_count, last_viewed_at, created_at")
    .single();

  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Could not create link." };
  }

  console.log("[share:link-created]", {
    walkthroughId: input.walkthroughId,
    shareLinkId: data.id,
    tokenPrefix: token.slice(0, 8) + "...",
    expiresAt,
  });

  return {
    ok: true,
    link: {
      id: data.id,
      walkthroughId: data.walkthrough_id,
      token: data.token,
      url: shareLinkUrl(data.token),
      expiresAt: data.expires_at,
      revokedAt: data.revoked_at,
      viewCount: data.view_count,
      lastViewedAt: data.last_viewed_at,
      createdAt: data.created_at,
    },
  };
}

export type ListShareLinksInput = { walkthroughId: string };
export type ListShareLinksResult =
  | { ok: true; active: ShareLinkRecord[]; revoked: ShareLinkRecord[] }
  | { ok: false; reason: string };

export async function listShareLinksAction(
  input: ListShareLinksInput,
): Promise<ListShareLinksResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("share_links")
    .select(
      "id, walkthrough_id, token, expires_at, revoked_at, view_count, last_viewed_at, created_at",
    )
    .eq("walkthrough_id", input.walkthroughId)
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return { ok: false, reason: error.message };
  }

  const now = Date.now();
  type Row = {
    id: string;
    walkthrough_id: string;
    token: string;
    expires_at: string | null;
    revoked_at: string | null;
    view_count: number;
    last_viewed_at: string | null;
    created_at: string;
  };
  const map = (row: Row): ShareLinkRecord => ({
    id: row.id,
    walkthroughId: row.walkthrough_id,
    token: row.token,
    url: shareLinkUrl(row.token),
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    viewCount: row.view_count,
    lastViewedAt: row.last_viewed_at,
    createdAt: row.created_at,
  });

  const active: ShareLinkRecord[] = [];
  const revoked: ShareLinkRecord[] = [];
  for (const r of (data as Row[] | null) ?? []) {
    const isExpired =
      r.expires_at !== null && Date.parse(r.expires_at) <= now;
    if (r.revoked_at !== null || isExpired) {
      revoked.push(map(r));
    } else {
      active.push(map(r));
    }
  }
  return { ok: true, active, revoked };
}

export type RevokeShareLinkInput = { shareLinkId: string };
export type RevokeShareLinkResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function revokeShareLinkAction(
  input: RevokeShareLinkInput,
): Promise<RevokeShareLinkResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.shareLinkId) {
    return { ok: false, reason: "Missing share link reference." };
  }

  // Ownership-scoped update — the WHERE clause enforces the owner check
  // (RLS policy `share_links_owner_all` already does the same, but a clean
  // 0-row update gives us a clear "not yours / doesn't exist" message).
  const { data, error } = await supabase
    .from("share_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", input.shareLinkId)
    .eq("owner_id", user.id)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    return { ok: false, reason: error.message };
  }
  if (!data) {
    return { ok: false, reason: "Share link not found or already revoked." };
  }

  console.log("[share:link-revoked]", { shareLinkId: data.id });
  return { ok: true };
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
  | { ok: true; node: { id: string; title: string; pageIndex: number; xPct: number; yPct: number; floorId: string; walkthroughId: string; nodeTypeId: string | null; updatedAt: string; createdDuringRecordingId: string | null } }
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
  const activeRecording = await findActiveRecordingId(supabase, user.id, row.walkthrough_id);
  if (activeRecording) {
    await supabase
      .from("nodes")
      .update({ created_during_recording_id: activeRecording.id })
      .eq("id", row.id)
      .eq("owner_id", user.id);
  }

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
      createdDuringRecordingId: activeRecording?.id ?? null,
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
    const activeRecording = await findActiveRecordingId(supabase, user.id, node.walkthrough_id);
    const { data, error } = await supabase
      .from("notes")
      .update({
        text: input.text,
        input_kind: input.inputKind ?? "typed",
        ...(activeRecording ? { created_during_recording_id: activeRecording.id } : {}),
      })
      .eq("id", existing.id)
      .eq("owner_id", user.id)
      .select("updated_at")
      .single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — notes UI is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  } else {
    const activeRecording = await findActiveRecordingId(supabase, user.id, node.walkthrough_id);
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
        created_during_recording_id: activeRecording?.id ?? null,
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
    const activeRecording = await findActiveRecordingId(supabase, user.id, input.walkthroughId);
    const { data, error } = await supabase
      .from("notes").update({
        text: input.text,
        input_kind: "typed",
        ...(activeRecording ? { created_during_recording_id: activeRecording.id } : {}),
      })
      .eq("id", existing.id).eq("owner_id", user.id)
      .select("updated_at").single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
    // No revalidate — walkthrough-notes drawer is local; debounced auto-save shouldn't bounce the page.
    return { ok: true, updatedAt: data.updated_at };
  } else {
    const activeRecording = await findActiveRecordingId(supabase, user.id, input.walkthroughId);
    const { data, error } = await supabase
      .from("notes").insert({
        owner_id: user.id, walkthrough_id: input.walkthroughId,
        floor_id: null, node_id: null, client_id: randomUUID(),
        input_kind: "typed", text: input.text,
        created_during_recording_id: activeRecording?.id ?? null,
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
  | {
      ok: true;
      uploadUrl: string;
      mediaAssetId: string;
      storagePath: string;
      createdDuringRecordingId: string | null;
      createdDuringRecordingStartedAt: string | null;
    }
  | { ok: false; reason: string };

export type CreateSignedUploadUrlForWalkthroughMediaInput = {
  walkthroughId: string;
  kind: "photo" | "video";
  fileName: string;
  fileSize: number;
  fileType: string;
};
export type CreateSignedUploadUrlForWalkthroughMediaResult =
  | {
      ok: true;
      uploadUrl: string;
      mediaAssetId: string;
      storagePath: string;
      createdDuringRecordingId: string | null;
      createdDuringRecordingStartedAt: string | null;
    }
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
  const storageQuota = await assertStorageAvailable({
    supabase,
    userId: user.id,
    plan: user.accountPlan,
    additionalBytes: input.fileSize,
  });
  if (!storageQuota.ok) return storageQuota;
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
  const activeRecording = await findActiveRecordingId(supabase, user.id, node.walkthrough_id);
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
      created_during_recording_id: activeRecording?.id ?? null,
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

  return {
    ok: true,
    uploadUrl: signed.signedUrl,
    mediaAssetId,
    storagePath,
    createdDuringRecordingId: activeRecording?.id ?? null,
    createdDuringRecordingStartedAt: activeRecording?.started_at ?? null,
  };
}

export async function createSignedUploadUrlForWalkthroughMediaAction(
  input: CreateSignedUploadUrlForWalkthroughMediaInput,
): Promise<CreateSignedUploadUrlForWalkthroughMediaResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId) return { ok: false, reason: "Missing walkthrough." };
  if (!input.fileName || input.fileSize <= 0) return { ok: false, reason: "Empty or unnamed file." };
  if (input.fileSize > MAX_PIN_UPLOAD_BYTES) return { ok: false, reason: "File too large (max 100 MB)." };
  const storageQuota = await assertStorageAvailable({
    supabase,
    userId: user.id,
    plan: user.accountPlan,
    additionalBytes: input.fileSize,
  });
  if (!storageQuota.ok) return storageQuota;
  if (input.kind === "photo") {
    if (!input.fileType.startsWith("image/")) return { ok: false, reason: "Photo must be an image file." };
  } else if (input.kind === "video") {
    if (!input.fileType.startsWith("video/")) return { ok: false, reason: "Video must be a video file." };
  } else {
    return { ok: false, reason: "Unsupported media kind." };
  }

  const { data: walkthrough, error: walkthroughErr } = await supabase
    .from("walkthroughs")
    .select("id")
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .single();
  if (walkthroughErr || !walkthrough) {
    return { ok: false, reason: walkthroughErr?.message ?? "Walkthrough not found." };
  }

  const ext = (input.fileName.split(".").pop() ?? "").toLowerCase() || mimeToExt(input.fileType);
  if (!ext) return { ok: false, reason: "Could not determine file extension." };
  const mediaAssetId = randomUUID();
  const storagePath = `${user.id}/walkthroughs/${walkthrough.id}/global-media/${mediaAssetId}.${ext}`;
  const activeRecording = await findActiveRecordingId(supabase, user.id, walkthrough.id);

  const { error: insertErr } = await supabase
    .from("media_assets")
    .insert({
      id: mediaAssetId,
      owner_id: user.id,
      walkthrough_id: walkthrough.id,
      floor_id: null,
      node_id: null,
      kind: input.kind,
      storage_path: storagePath,
      client_id: randomUUID(),
      captured_at_ms: Date.now(),
      created_during_recording_id: activeRecording?.id ?? null,
    });
  if (insertErr) return { ok: false, reason: insertErr.message };

  const { data: signed, error: signErr } = await supabase
    .storage
    .from("walkthrough-assets")
    .createSignedUploadUrl(storagePath);
  if (signErr || !signed) {
    await supabase.from("media_assets").delete().eq("id", mediaAssetId).eq("owner_id", user.id);
    return { ok: false, reason: signErr?.message ?? "Could not create upload URL." };
  }

  return {
    ok: true,
    uploadUrl: signed.signedUrl,
    mediaAssetId,
    storagePath,
    createdDuringRecordingId: activeRecording?.id ?? null,
    createdDuringRecordingStartedAt: activeRecording?.started_at ?? null,
  };
}

// Local helper — keep alongside the action body, NOT exported.
function mimeToExt(mime: string): string {
  if (mime === "audio/mpeg") return "mp3";
  if (mime === "audio/mp4" || mime === "audio/x-m4a" || mime === "audio/aac") return "m4a";
  if (mime === "audio/wav") return "wav";
  if (mime === "audio/webm") return "webm";
  // SVG carries a "+xml" suffix on its image mime — strip it so the
  // extension allowlist sees the bare "svg".
  if (mime === "image/svg+xml") return "svg";
  if (mime === "image/jpeg") return "jpg";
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
    .select("id, started_at, ended_at, duration_ms, paused_at, paused_duration_ms")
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
  const pausedDurationMs = computePausedDurationMs({
    existingPausedDurationMs: row.paused_duration_ms ?? 0,
    pausedAt: row.paused_at ?? null,
    now: endedAt,
  });
  const durationMs = computeRecordingDurationMs({
    startedAt: row.started_at,
    endedAt,
    pausedDurationMs,
  });

  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({
      ended_at: endedAt.toISOString(),
      duration_ms: durationMs,
      paused_at: null,
      paused_duration_ms: pausedDurationMs,
    })
    .eq("id", input.recordingId)
    .eq("owner_id", user.id);
  if (updateErr) {
    return { ok: false, reason: updateErr.message };
  }

  return { ok: true, durationMs };
}

export type PauseWalkthroughRecordingInput = { recordingId: string };
export type PauseWalkthroughRecordingResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function pauseWalkthroughRecordingAction(
  input: PauseWalkthroughRecordingInput,
): Promise<PauseWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }

  const { data: row, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, ended_at, paused_at")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) {
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }
  if (row.ended_at) return { ok: false, reason: "Recording has already ended." };
  if (row.paused_at) return { ok: true };

  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({ paused_at: new Date().toISOString() })
    .eq("id", input.recordingId)
    .eq("owner_id", user.id);
  if (updateErr) return { ok: false, reason: updateErr.message };
  return { ok: true };
}

export type ResumeWalkthroughRecordingInput = { recordingId: string };
export type ResumeWalkthroughRecordingResult =
  | { ok: true; pausedDurationMs: number }
  | { ok: false; reason: string };

export async function resumeWalkthroughRecordingAction(
  input: ResumeWalkthroughRecordingInput,
): Promise<ResumeWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }

  const { data: row, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, ended_at, paused_at, paused_duration_ms")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) {
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }
  if (row.ended_at) return { ok: false, reason: "Recording has already ended." };

  const pausedDurationMs = computePausedDurationMs({
    existingPausedDurationMs: row.paused_duration_ms ?? 0,
    pausedAt: row.paused_at ?? null,
    now: new Date(),
  });

  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({
      paused_at: null,
      paused_duration_ms: pausedDurationMs,
    })
    .eq("id", input.recordingId)
    .eq("owner_id", user.id);
  if (updateErr) return { ok: false, reason: updateErr.message };
  return { ok: true, pausedDurationMs };
}

// Web audio capture (Walkthrough-scoped). The browser MediaRecorder produces
// a single Opus/WebM (or mp4 on Safari) blob on Stop; this action grants a
// signed PUT URL targeting `audio_recordings.storage_path`. The companion
// `attachWalkthroughRecordingStoragePathAction` finalizes the row once the
// upload succeeds. Mobile recordings keep using their own AUD-03 pipeline.
const ALLOWED_WALKTHROUGH_AUDIO_MIME = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
]);

export type CreateWalkthroughRecordingUploadUrlInput = {
  recordingId: string;
  mimeType: string;
  sizeBytes: number;
};
export type CreateWalkthroughRecordingUploadUrlResult =
  | { ok: true; uploadUrl: string; storagePath: string; mimeType: string }
  | { ok: false; reason: string };

export async function createWalkthroughRecordingUploadUrlAction(
  input: CreateWalkthroughRecordingUploadUrlInput,
): Promise<CreateWalkthroughRecordingUploadUrlResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) return { ok: false, reason: "Missing recording reference." };
  if (input.sizeBytes <= 0) return { ok: false, reason: "Empty audio." };
  if (input.sizeBytes > MAX_PIN_UPLOAD_BYTES) {
    return { ok: false, reason: "Audio too large (max 100 MB)." };
  }
  const storageQuota = await assertStorageAvailable({
    supabase,
    userId: user.id,
    plan: user.accountPlan,
    additionalBytes: input.sizeBytes,
  });
  if (!storageQuota.ok) return storageQuota;

  const bareType = (input.mimeType ?? "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_WALKTHROUGH_AUDIO_MIME.has(bareType)) {
    return { ok: false, reason: "Unsupported audio MIME." };
  }
  const ext = mimeToExt(bareType);
  if (!ext) return { ok: false, reason: "Could not determine file extension." };

  const { data: rec, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, walkthrough_id, storage_path")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !rec) {
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }
  if (rec.storage_path) {
    return { ok: false, reason: "Recording already has audio attached." };
  }

  // Path MUST start with `${user.id}/` to satisfy the bucket's INSERT RLS
  // policy (mirrors the per-pin media path in createSignedUploadUrlForPinMediaAction).
  const storagePath = `${user.id}/walkthroughs/${rec.walkthrough_id}/recordings/${rec.id}.${ext}`;

  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUploadUrl(storagePath);
  if (signErr || !signed) {
    return { ok: false, reason: signErr?.message ?? "Could not create upload URL." };
  }

  return { ok: true, uploadUrl: signed.signedUrl, storagePath, mimeType: bareType };
}

export type AttachWalkthroughRecordingStoragePathInput = {
  recordingId: string;
  storagePath: string;
};
export type AttachWalkthroughRecordingStoragePathResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function attachWalkthroughRecordingStoragePathAction(
  input: AttachWalkthroughRecordingStoragePathInput,
): Promise<AttachWalkthroughRecordingStoragePathResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId || !input.storagePath) {
    return { ok: false, reason: "Missing recording or storage reference." };
  }

  const { data: rec, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, storage_path, walkthrough_id")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !rec) {
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }
  // Defense-in-depth: storage path must live under the same walkthrough +
  // owner namespace. Pre-flight string check before mutating.
  const expectedPrefix = `${user.id}/walkthroughs/${rec.walkthrough_id}/recordings/${rec.id}.`;
  if (!input.storagePath.startsWith(expectedPrefix)) {
    return { ok: false, reason: "Storage path does not match recording." };
  }
  if (rec.storage_path && rec.storage_path !== input.storagePath) {
    return { ok: false, reason: "Recording already has different audio attached." };
  }

  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({ storage_path: input.storagePath })
    .eq("id", input.recordingId)
    .eq("owner_id", user.id);
  if (updateErr) return { ok: false, reason: updateErr.message };

  return { ok: true };
}

export type DeleteWalkthroughRecordingInput = { recordingId: string };
export type DeleteWalkthroughRecordingResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function deleteWalkthroughRecordingAction(
  input: DeleteWalkthroughRecordingInput,
): Promise<DeleteWalkthroughRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }

  const { data: rec, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("id, storage_path")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !rec) {
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }

  const now = new Date().toISOString();

  // Soft-delete the row (matches Phase 1 SyncableEntity convention; the
  // mobile sync outbox can later replay this delete without losing the
  // audit trail of the original recording's existence).
  const { error: updateErr } = await supabase
    .from("audio_recordings")
    .update({ deleted_at: now })
    .eq("id", input.recordingId)
    .eq("owner_id", user.id);
  if (updateErr) return { ok: false, reason: updateErr.message };

  // Cascade soft-delete to dependent rows so the panel doesn't render
  // orphaned transcripts / action items / per-pin range chips for a
  // session that no longer exists. All best-effort — on partial failure
  // the recording is still gone from the user's perspective; the orphans
  // become a sweeper concern.
  const { data: transcriptRows } = await supabase
    .from("transcripts")
    .select("id")
    .eq("recording_id", rec.id)
    .eq("owner_id", user.id)
    .is("deleted_at", null);
  const transcriptIds = (transcriptRows ?? []).map(
    (row: { id: string }) => row.id,
  );
  if (transcriptIds.length > 0) {
    await supabase
      .from("action_items")
      .update({ deleted_at: now })
      .in("transcript_id", transcriptIds)
      .eq("owner_id", user.id);
    await supabase
      .from("transcript_cues")
      .update({ deleted_at: now })
      .in("transcript_id", transcriptIds)
      .eq("owner_id", user.id);
    await supabase
      .from("transcripts")
      .update({ deleted_at: now })
      .in("id", transcriptIds)
      .eq("owner_id", user.id);
  }
  await supabase
    .from("audio_ranges")
    .update({ deleted_at: now })
    .eq("recording_id", rec.id)
    .eq("owner_id", user.id);

  // Best-effort storage cleanup. The recording is logically gone even if
  // the bytes linger.
  if (rec.storage_path) {
    const { error: rmErr } = await supabase.storage
      .from("walkthrough-assets")
      .remove([rec.storage_path]);
    if (rmErr) {
      console.warn(
        "[deleteWalkthroughRecordingAction] storage cleanup failed",
        { recordingId: rec.id, reason: rmErr.message },
      );
    }
  }

  return { ok: true };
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

// =============================================================================
// PHASE 5 PLAN 02 — Playback timeline + audio_ranges support actions.
// =============================================================================

export type GetSignedReadUrlForRecordingInput = { recordingId: string };
export type GetSignedReadUrlForRecordingResult =
  | { ok: true; signedReadUrl: string }
  | { ok: false; reason: string };

/**
 * Plan 02: signed-read URL for an `audio_recordings` row's `storage_path`.
 *
 * Recordings live in `audio_recordings`, NOT `media_assets`, so the existing
 * `getSignedReadUrlForMediaAssetAction` cannot be reused — it queries
 * `media_assets` by id. Same 24h TTL pattern.
 *
 * Returns `{ ok: false }` if the recording row exists but has no
 * `storage_path` (Phase 5 mobile owns byte capture, AUD-03 pending — most
 * dev-time recordings have NULL `storage_path` until manually patched).
 */
export async function getSignedReadUrlForRecordingAction(
  input: GetSignedReadUrlForRecordingInput,
): Promise<GetSignedReadUrlForRecordingResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.recordingId) {
    return { ok: false, reason: "Missing recording reference." };
  }

  const { data: row, error: lookupErr } = await supabase
    .from("audio_recordings")
    .select("storage_path")
    .eq("id", input.recordingId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (lookupErr || !row) {
    return { ok: false, reason: lookupErr?.message ?? "Recording not found." };
  }
  if (!row.storage_path) {
    return {
      ok: false,
      reason:
        "Recording has no audio file yet (mobile capture pending — AUD-03).",
    };
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUrl(row.storage_path, 60 * 60 * 24);
  if (signErr || !signed) {
    return {
      ok: false,
      reason: signErr?.message ?? "Could not create read URL.",
    };
  }

  return { ok: true, signedReadUrl: signed.signedUrl };
}

export type DeleteAudioRangeInput = { rangeId: string };
export type DeleteAudioRangeResult =
  | { ok: true }
  | { ok: false; reason: string };

/**
 * Plan 02: soft-delete an `audio_ranges` row. Per-node chip ✕ tap path.
 * Soft-delete matches Phase 1 SyncableEntity convention so the offline
 * outbox path (Phase 5 mobile) can later replay deletes without losing the
 * audit trail.
 */
export async function deleteAudioRangeAction(
  input: DeleteAudioRangeInput,
): Promise<DeleteAudioRangeResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.rangeId) {
    return { ok: false, reason: "Missing range reference." };
  }

  const now = new Date().toISOString();
  const { error } = await supabase
    .from("audio_ranges")
    .update({ deleted_at: now })
    .eq("id", input.rangeId)
    .eq("owner_id", user.id)
    .is("deleted_at", null);
  if (error) {
    return { ok: false, reason: error.message };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// LEGACY HELPER — used only by createWalkthroughAction and addFloorPlanAction
// (form-driven flows). The new dropzone uses the signed-URL flow above and
// does NOT call this. Throws Error instead of redirect() so the outer action
// can convert errors to a single end-of-action redirect.
// ---------------------------------------------------------------------------

export type TranscribeWalkthroughAudioInput = {
  walkthroughId: string;
  recordingId: string;
  mode?: "auto" | "offline" | "cloud";
};
export type TranscribeWalkthroughAudioResult =
  | {
      ok: true;
      rawTranscriptId: string;
      cleanedTranscriptId: string;
      rawText: string;
      cleanedText: string;
      actionItems: Array<{ id: string; title: string; status: "open"; createdAt: string }>;
      actionItemCount: number;
      insight: MeetingIntelligence;
      insightProvider: "offline" | "cloud" | "fallback";
      insightModel: string | null;
      transcriptionProvider: "offline" | "cloud";
      transcriptionModel: string;
    }
  | { ok: false; reason: string };

export async function transcribeWalkthroughAudioAction(
  input: TranscribeWalkthroughAudioInput,
): Promise<TranscribeWalkthroughAudioResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId || !input.recordingId) {
    return { ok: false, reason: "Missing walkthrough or recording reference." };
  }

  const { data: recording, error: recordingErr } = await supabase
    .from("audio_recordings")
    .select("id, walkthrough_id, storage_path, ended_at, duration_ms")
    .eq("id", input.recordingId)
    .eq("walkthrough_id", input.walkthroughId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (recordingErr || !recording) {
    return { ok: false, reason: recordingErr?.message ?? "Recording not found." };
  }
  if (!recording.ended_at) {
    return { ok: false, reason: "Stop recording before transcribing." };
  }

  const requestedMode = input.mode ?? "auto";
  if (requestedMode === "cloud" && !canUseCloudTranscription(user.accountPlan)) {
    return {
      ok: false,
      reason: "Cloud transcription is not available on this account.",
    };
  }
  const estimatedSeconds = Math.max(
    1,
    Math.ceil(Number(recording.duration_ms ?? 0) / 1000),
  );
  let effectiveMode = requestedMode;
  let autoCloudUnavailable: { ok: false; reason: string } | null = null;
  if (requestedMode === "cloud") {
    const usage = await assertCloudTranscriptionUsageAvailable({
      userId: user.id,
      billingPlanId: user.billingPlanId,
      requestedSeconds: estimatedSeconds,
    });
    if (!usage.ok) return usage;
  } else if (requestedMode === "auto") {
    const usage = await assertCloudTranscriptionUsageAvailable({
      userId: user.id,
      billingPlanId: user.billingPlanId,
      requestedSeconds: estimatedSeconds,
    });
    if (!usage.ok) {
      effectiveMode = "offline";
      autoCloudUnavailable = usage;
    }
  }

  const transcription = await transcribeAudioWithLocalAdapter({
    recordingId: recording.id,
    storagePath: recording.storage_path,
    mode: effectiveMode,
  });
  if (!transcription.ok) {
    if (autoCloudUnavailable) return autoCloudUnavailable;
    return transcription;
  }
  const rawText = transcription.text;
  const cleanedText = cleanTranscriptText(rawText);
  const { generateMeetingIntelligence } = await import("@/lib/meeting-intelligence-server");
  const meeting = await generateMeetingIntelligence({
    transcript: cleanedText,
    mode: effectiveMode,
  });

  const now = new Date().toISOString();
  const { data: oldTranscripts } = await supabase
    .from("transcripts")
    .select("id")
    .eq("recording_id", recording.id)
    .eq("owner_id", user.id)
    .is("deleted_at", null);
  const oldTranscriptIds = (oldTranscripts ?? []).map((row: { id: string }) => row.id);
  if (oldTranscriptIds.length > 0) {
    await supabase
      .from("action_items")
      .update({ deleted_at: now })
      .in("transcript_id", oldTranscriptIds)
      .eq("owner_id", user.id);
    await supabase
      .from("transcript_cues")
      .update({ deleted_at: now })
      .in("transcript_id", oldTranscriptIds)
      .eq("owner_id", user.id);
    await supabase
      .from("transcripts")
      .update({ deleted_at: now })
      .in("id", oldTranscriptIds)
      .eq("owner_id", user.id);
  }
  await supabase
    .from("transcript_insights")
    .update({ deleted_at: now })
    .eq("recording_id", recording.id)
    .eq("owner_id", user.id)
    .is("deleted_at", null);

  const rawTranscriptId = randomUUID();
  const cleanedTranscriptId = randomUUID();
  const basePath = `${user.id}/walkthroughs/${input.walkthroughId}/transcripts/${recording.id}`;
  const rawPath = `${basePath}/${rawTranscriptId}-raw.txt`;
  const cleanedPath = `${basePath}/${cleanedTranscriptId}-cleaned.txt`;

  const rawUpload = await supabase.storage
    .from("walkthrough-assets")
    .upload(rawPath, new Blob([rawText], { type: "text/plain;charset=utf-8" }), {
      contentType: "text/plain;charset=utf-8",
      upsert: true,
    });
  if (rawUpload.error) return { ok: false, reason: rawUpload.error.message };

  const cleanedUpload = await supabase.storage
    .from("walkthrough-assets")
    .upload(cleanedPath, new Blob([cleanedText], { type: "text/plain;charset=utf-8" }), {
      contentType: "text/plain;charset=utf-8",
      upsert: true,
    });
  if (cleanedUpload.error) {
    await supabase.storage.from("walkthrough-assets").remove([rawPath]);
    return { ok: false, reason: cleanedUpload.error.message };
  }

  const { error: transcriptErr } = await supabase.from("transcripts").insert([
    {
      id: rawTranscriptId,
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
      recording_id: recording.id,
      kind: "raw",
      storage_path: rawPath,
    },
    {
      id: cleanedTranscriptId,
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
      recording_id: recording.id,
      kind: "cleaned",
      storage_path: cleanedPath,
    },
  ]);
  if (transcriptErr) return { ok: false, reason: transcriptErr.message };

  const rawCues = buildEvenTranscriptCues({
    text: rawText,
    durationMs: recording.duration_ms,
  });
  const cleanedCues = buildEvenTranscriptCues({
    text: cleanedText,
    durationMs: recording.duration_ms,
  });
  const cueRows = [
    ...rawCues.map((cue, index) => ({
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
      recording_id: recording.id,
      transcript_id: rawTranscriptId,
      cue_index: index,
      start_ms: cue.startMs,
      end_ms: cue.endMs,
      text: cue.text,
    })),
    ...cleanedCues.map((cue, index) => ({
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
      recording_id: recording.id,
      transcript_id: cleanedTranscriptId,
      cue_index: index,
      start_ms: cue.startMs,
      end_ms: cue.endMs,
      text: cue.text,
    })),
  ];
  if (cueRows.length > 0) {
    const { error: cueErr } = await supabase.from("transcript_cues").insert(cueRows);
    if (cueErr) return { ok: false, reason: cueErr.message };
  }

  const actionItems = meeting.insight.actionItems.map((item) => ({
    id: randomUUID(),
    title: titleForActionItem(item),
    status: "open" as const,
    createdAt: now,
  }));

  if (actionItems.length > 0) {
    const { error: actionErr } = await supabase.from("action_items").insert(
      actionItems.map((item) => ({
        id: item.id,
        owner_id: user.id,
        walkthrough_id: input.walkthroughId,
        transcript_id: cleanedTranscriptId,
        title: item.title,
        status: item.status,
      })),
    );
    if (actionErr) return { ok: false, reason: actionErr.message };
  }

  const { error: insightErr } = await supabase.from("transcript_insights").insert({
    owner_id: user.id,
    walkthrough_id: input.walkthroughId,
    recording_id: recording.id,
    transcript_id: cleanedTranscriptId,
    provider: meeting.provider,
    model: meeting.model,
    summary: meeting.insight.summary,
    talking_points: meeting.insight.talkingPoints,
    sections: meeting.insight.sections,
    next_steps: meeting.insight.nextSteps,
    document_json: meeting.insight.documentJson,
    raw_output: meeting.rawOutput,
  });
  if (insightErr) return { ok: false, reason: insightErr.message };

  if (transcription.provider === "cloud") {
    await recordBillingUsageEvent({
      userId: user.id,
      feature: "cloud_transcription",
      quantity: estimatedSeconds,
      unit: "seconds",
      sourceId: recording.id,
      sourceTable: "audio_recordings",
      metadata: {
        walkthroughId: input.walkthroughId,
        transcriptionModel: transcription.model,
        insightProvider: meeting.provider,
        insightModel: meeting.model,
      },
    });
  }

  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return {
    ok: true,
    rawTranscriptId,
    cleanedTranscriptId,
    rawText,
    cleanedText,
    actionItems,
    actionItemCount: actionItems.length,
    insight: meeting.insight,
    insightProvider: meeting.provider,
    insightModel: meeting.model,
    transcriptionProvider: transcription.provider,
    transcriptionModel: transcription.model,
  };
}

export type UpdateTranscriptCuesInput = {
  walkthroughId: string;
  transcriptId: string;
  cues: TranscriptCue[];
};
export type UpdateTranscriptCuesResult =
  | { ok: true; text: string; updatedAt: string }
  | { ok: false; reason: string };

export async function updateTranscriptCuesAction(
  input: UpdateTranscriptCuesInput,
): Promise<UpdateTranscriptCuesResult> {
  const user = await requireUser();
  const supabase = await createClient();
  if (!input.walkthroughId || !input.transcriptId) {
    return { ok: false, reason: "Missing transcript reference." };
  }

  const cues = normalizeTranscriptCues(input.cues);
  if (cues.length === 0) return { ok: false, reason: "Transcript cannot be blank." };
  const text = textFromTranscriptCues(cues);
  if (text.length > 200_000) return { ok: false, reason: "Transcript is too long." };

  const { data: transcript, error: transcriptErr } = await supabase
    .from("transcripts")
    .select("id,walkthrough_id,recording_id,storage_path")
    .eq("id", input.transcriptId)
    .eq("walkthrough_id", input.walkthroughId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (transcriptErr || !transcript) {
    return { ok: false, reason: transcriptErr?.message ?? "Transcript not found." };
  }

  const now = new Date().toISOString();
  const upload = await supabase.storage
    .from("walkthrough-assets")
    .upload(transcript.storage_path, new Blob([text], { type: "text/plain;charset=utf-8" }), {
      contentType: "text/plain;charset=utf-8",
      upsert: true,
    });
  if (upload.error) return { ok: false, reason: upload.error.message };

  await supabase
    .from("transcript_cues")
    .update({ deleted_at: now })
    .eq("transcript_id", input.transcriptId)
    .eq("owner_id", user.id)
    .is("deleted_at", null);

  const { error: cueErr } = await supabase.from("transcript_cues").insert(
    cues.map((cue, index) => ({
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
      recording_id: transcript.recording_id,
      transcript_id: input.transcriptId,
      cue_index: index,
      start_ms: cue.startMs,
      end_ms: cue.endMs,
      text: cue.text,
    })),
  );
  if (cueErr) return { ok: false, reason: cueErr.message };

  const { error: touchErr } = await supabase
    .from("transcripts")
    .update({ updated_at: now })
    .eq("id", input.transcriptId)
    .eq("owner_id", user.id);
  if (touchErr) return { ok: false, reason: touchErr.message };

  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return { ok: true, text, updatedAt: now };
}

export type UpdateMeetingNotesDocumentInput = {
  walkthroughId: string;
  insightId: string;
  documentJson: MeetingDocumentJson;
};
export type UpdateMeetingNotesDocumentResult =
  | { ok: true; documentJson: MeetingDocumentJson; updatedAt: string }
  | { ok: false; reason: string };

export async function updateMeetingNotesDocumentAction(
  input: UpdateMeetingNotesDocumentInput,
): Promise<UpdateMeetingNotesDocumentResult> {
  const user = await requireUser();
  const supabase = await createClient();
  if (!input.walkthroughId || !input.insightId) {
    return { ok: false, reason: "Missing meeting notes reference." };
  }
  if (!isMeetingDocumentJson(input.documentJson)) {
    return { ok: false, reason: "Meeting notes document is invalid." };
  }
  const serialized = JSON.stringify(input.documentJson);
  if (serialized.length > 1_000_000) {
    return { ok: false, reason: "Meeting notes document is too large." };
  }

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("transcript_insights")
    .update({ document_json: input.documentJson, updated_at: now })
    .eq("id", input.insightId)
    .eq("walkthrough_id", input.walkthroughId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .select("document_json,updated_at")
    .maybeSingle();
  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Meeting notes not found." };
  }

  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return {
    ok: true,
    documentJson: isMeetingDocumentJson(data.document_json)
      ? data.document_json
      : input.documentJson,
    updatedAt: data.updated_at ?? now,
  };
}

function isMeetingDocumentJson(raw: unknown): raw is MeetingDocumentJson {
  if (!raw || typeof raw !== "object") return false;
  const record = raw as Record<string, unknown>;
  return record.type === "doc" && Array.isArray(record.content);
}

async function assertCloudTranscriptionUsageAvailable(input: {
  userId: string;
  billingPlanId: import("@/lib/account-plan").BillingPlanId;
  requestedSeconds: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const maxPerTranscription = maxCloudTranscriptionSecondsForBillingPlan(
    input.billingPlanId,
  );
  if (
    maxPerTranscription !== null &&
    input.requestedSeconds > maxPerTranscription
  ) {
    return {
      ok: false,
      reason: "This recording is longer than the cloud transcription limit for this plan.",
    };
  }

  const monthlyLimit = cloudTranscriptionLimitSecondsForBillingPlan(
    input.billingPlanId,
  );
  if (monthlyLimit === null) return { ok: true };
  if (monthlyLimit <= 0) {
    return { ok: false, reason: "Cloud transcription is not included on this plan." };
  }

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("billing_usage_events")
    .select("quantity")
    .eq("owner_id", input.userId)
    .eq("feature", "cloud_transcription")
    .gte("created_at", monthStart.toISOString());
  if (error) {
    return { ok: false, reason: error.message };
  }
  const countLimit = includedCloudTranscriptionCountForBillingPlan(
    input.billingPlanId,
  );
  if (countLimit !== null && (data ?? []).length >= countLimit) {
    return {
      ok: false,
      reason: `Free accounts include ${countLimit} cloud transcriptions total.`,
    };
  }
  const usedSeconds = (data ?? []).reduce(
    (sum: number, row: { quantity: number | null }) => sum + Number(row.quantity ?? 0),
    0,
  );
  if (usedSeconds + input.requestedSeconds > monthlyLimit) {
    return {
      ok: false,
      reason: "Monthly cloud transcription limit reached for this plan.",
    };
  }
  return { ok: true };
}

async function recordBillingUsageEvent(input: {
  userId: string;
  feature: string;
  quantity: number;
  unit: string;
  sourceId: string | null;
  sourceTable: string;
  metadata: Record<string, unknown>;
}) {
  const supabase = await createClient();
  const { error } = await supabase.from("billing_usage_events").insert({
    owner_id: input.userId,
    feature: input.feature,
    quantity: input.quantity,
    unit: input.unit,
    source_id: input.sourceId,
    source_table: input.sourceTable,
    metadata: input.metadata,
  });
  if (error) {
    console.warn("[billing_usage_events] insert failed", error.message);
  }
}

async function transcribeAudioWithLocalAdapter(input: {
  recordingId: string;
  storagePath: string | null;
  mode: "auto" | "offline" | "cloud";
}): Promise<
  | { ok: true; text: string; provider: "offline" | "cloud"; model: string }
  | { ok: false; reason: string }
> {
  if (!input.storagePath) {
    return { ok: false, reason: "Recording audio is still uploading." };
  }

  const supabase = await createClient();
  const { data: blob, error } = await supabase.storage
    .from("walkthrough-assets")
    .download(input.storagePath);
  if (error || !blob) {
    return { ok: false, reason: error?.message ?? "Could not read recording audio." };
  }

  const { transcribeAudioBlob } = await import("@/lib/audio-transcription-server");
  return transcribeAudioBlob({
    recordingId: input.recordingId,
    storagePath: input.storagePath,
    blob,
    mode: input.mode,
  });
}

function titleForActionItem(item: { owner: string | null; title: string; due: string | null }): string {
  const owner = item.owner ? `${item.owner}: ` : "";
  const due = item.due ? ` (${item.due})` : "";
  return `${owner}${item.title}${due}`;
}

type UploadFloorPlanInput = {
  userId: string;
  organizationId: string | null;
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
    organization_id: input.organizationId,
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
    organization_id: input.organizationId,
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

// =============================================================================
// VIEW-08 / DRAW-01..03 — Floor-plan canvas pen + highlighter annotations.
// All return discriminated unions; never call redirect(). No revalidatePath —
// matches the optimistic-no-revalidate chassis from Phase 03.5 (Plan 03-09).
// =============================================================================

export type AnnotationStroke = {
  points: Array<{ xPct: number; yPct: number }>;
  color: string;
  opacity: number;
  widthPx: number;
};

export type CreateAnnotationInput = {
  walkthroughId: string;
  floorId: string | null;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: AnnotationStroke;
};
export type CreateAnnotationResult =
  | {
      ok: true;
      annotation: {
        id: string;
        walkthroughId: string;
        floorId: string | null;
        pageIndex: number;
        kind: "pen" | "highlighter";
        stroke: AnnotationStroke;
        updatedAt: string;
      };
    }
  | { ok: false; reason: string };

function validateStroke(stroke: AnnotationStroke): string | null {
  if (!stroke || typeof stroke !== "object") return "Missing stroke payload.";
  if (!Array.isArray(stroke.points)) return "Stroke points must be an array.";
  if (stroke.points.length === 0) return "Stroke has no points.";
  if (stroke.points.length > 10000) return "Stroke too long (max 10000 points).";
  for (const p of stroke.points) {
    if (
      !p ||
      typeof p !== "object" ||
      !Number.isFinite(p.xPct) ||
      !Number.isFinite(p.yPct) ||
      p.xPct < 0 ||
      p.xPct > 1 ||
      p.yPct < 0 ||
      p.yPct > 1
    ) {
      return "Invalid point in stroke.";
    }
  }
  if (typeof stroke.color !== "string" || stroke.color.length === 0)
    return "Invalid stroke color.";
  if (
    !Number.isFinite(stroke.opacity) ||
    stroke.opacity < 0 ||
    stroke.opacity > 1
  )
    return "Invalid stroke opacity.";
  if (!Number.isFinite(stroke.widthPx) || stroke.widthPx <= 0 || stroke.widthPx > 200)
    return "Invalid stroke width.";
  return null;
}

export async function createAnnotationAction(
  input: CreateAnnotationInput,
): Promise<CreateAnnotationResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId) return { ok: false, reason: "Missing walkthrough." };
  if (!Number.isInteger(input.pageIndex) || input.pageIndex < 0)
    return { ok: false, reason: "Invalid page index." };
  if (input.kind !== "pen" && input.kind !== "highlighter")
    return { ok: false, reason: "Invalid annotation kind." };
  const strokeErr = validateStroke(input.stroke);
  if (strokeErr) return { ok: false, reason: strokeErr };

  const { data, error } = await supabase
    .from("annotations")
    .insert({
      owner_id: user.id,
      walkthrough_id: input.walkthroughId,
      floor_id: input.floorId ?? null,
      page_index: input.pageIndex,
      kind: input.kind,
      stroke: input.stroke,
      client_id: randomUUID(),
    })
    .select(
      "id, walkthrough_id, floor_id, page_index, kind, stroke, updated_at",
    )
    .single();

  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Save failed." };
  }

  return {
    ok: true,
    annotation: {
      id: data.id,
      walkthroughId: data.walkthrough_id,
      floorId: data.floor_id,
      pageIndex: data.page_index,
      kind: data.kind as "pen" | "highlighter",
      stroke: data.stroke as AnnotationStroke,
      updatedAt: data.updated_at,
    },
  };
}

export type UpdateAnnotationInput = {
  annotationId: string;
  stroke: AnnotationStroke;
};
export type UpdateAnnotationResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

export async function updateAnnotationAction(
  input: UpdateAnnotationInput,
): Promise<UpdateAnnotationResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.annotationId) return { ok: false, reason: "Missing annotation id." };
  const strokeErr = validateStroke(input.stroke);
  if (strokeErr) return { ok: false, reason: strokeErr };

  const { data, error } = await supabase
    .from("annotations")
    .update({ stroke: input.stroke, updated_at: new Date().toISOString() })
    .eq("id", input.annotationId)
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .select("updated_at")
    .single();

  if (error || !data) return { ok: false, reason: error?.message ?? "Save failed." };
  return { ok: true, updatedAt: data.updated_at };
}

export type DeleteAnnotationResult = { ok: true } | { ok: false; reason: string };

export async function deleteAnnotationAction(input: {
  annotationId: string;
}): Promise<DeleteAnnotationResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.annotationId) return { ok: false, reason: "Missing annotation id." };

  const { error } = await supabase
    .from("annotations")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", input.annotationId)
    .eq("owner_id", user.id)
    .is("deleted_at", null);

  if (error) return { ok: false, reason: error.message };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Settings — display name + account preferences persist to Supabase Auth
// `user_metadata`. Cheaper than adding a profile table, and the fields are
// already shown on shares; reads come back via `getCurrentUserProfile`.
// ---------------------------------------------------------------------------

export type UpdateDisplayNameResult =
  | { ok: true; displayName: string }
  | { ok: false; reason: string };

export async function updateDisplayNameAction(
  rawDisplayName: string,
): Promise<UpdateDisplayNameResult> {
  await requireUser();
  const supabase = await createClient();
  const trimmed = (rawDisplayName ?? "").trim().slice(0, 80);
  const { data, error } = await supabase.auth.updateUser({
    data: { display_name: trimmed },
  });
  if (error) return { ok: false, reason: error.message };
  const meta = (data?.user?.user_metadata ?? {}) as Record<string, unknown>;
  const value =
    typeof meta.display_name === "string" ? meta.display_name : trimmed;
  return { ok: true, displayName: value };
}

export type UpdateAccountSettingsInput = {
  displayName: string;
  preferences: import("@/lib/user-preferences").UserPreferences;
};

export type UpdateAccountSettingsResult =
  | {
      ok: true;
      displayName: string;
      preferences: import("@/lib/user-preferences").UserPreferences;
    }
  | { ok: false; reason: string };

export async function updateAccountSettingsAction(
  input: UpdateAccountSettingsInput,
): Promise<UpdateAccountSettingsResult> {
  const user = await requireUser();
  const { parseUserPreferences } = await import("@/lib/user-preferences");
  const supabase = await createClient();
  const trimmedName = (input.displayName ?? "").trim().slice(0, 80);
  // Re-parse prefs server-side so a tampered client can't write garbage into
  // user_metadata (defensive — RLS doesn't apply to auth.user_metadata).
  const cleanPrefs = parseUserPreferences(input.preferences);
  if (
    cleanPrefs.transcriptionMode === "cloud" &&
    !canUseCloudTranscription(user.accountPlan)
  ) {
    cleanPrefs.transcriptionMode = "auto";
  }
  const { data, error } = await supabase.auth.updateUser({
    data: { display_name: trimmedName, preferences: cleanPrefs },
  });
  if (error) return { ok: false, reason: error.message };
  const meta = (data?.user?.user_metadata ?? {}) as Record<string, unknown>;
  const savedName =
    typeof meta.display_name === "string" ? meta.display_name : trimmedName;
  const savedPrefs = parseUserPreferences(meta.preferences);
  return { ok: true, displayName: savedName, preferences: savedPrefs };
}

export type InviteOrganizationMemberResult =
  | {
      ok: true;
      inviteUrl: string;
      email: string;
      emailSent: boolean;
      emailReason?: string;
    }
  | { ok: false; reason: string };

async function requireOrganizationRole(input: {
  organizationId: string;
  userId: string;
}): Promise<
  | { ok: true; role: OrganizationRole }
  | { ok: false; reason: string; status?: number }
> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("organization_members")
    .select("role,status")
    .eq("organization_id", input.organizationId)
    .eq("user_id", input.userId)
    .eq("status", "active")
    .maybeSingle();
  if (error) return { ok: false, reason: error.message, status: 500 };
  if (!data) return { ok: false, reason: "Workspace not found.", status: 404 };
  return { ok: true, role: normalizeOrganizationRole(data.role) };
}

async function assertOrganizationSeatAvailable(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  organizationId: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const [{ data: organization, error: orgErr }, { count: activeMembers, error: memberErr }, { count: pendingInvites, error: inviteErr }] =
    await Promise.all([
      supabase
        .from("organizations")
        .select("seat_count")
        .eq("id", organizationId)
        .maybeSingle(),
      supabase
        .from("organization_members")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .eq("status", "active"),
      supabase
        .from("organization_invites")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .eq("status", "pending"),
    ]);
  if (orgErr) return { ok: false, reason: orgErr.message };
  if (memberErr) return { ok: false, reason: memberErr.message };
  if (inviteErr) return { ok: false, reason: inviteErr.message };
  const seats = seatAvailability({
    activeMembers: activeMembers ?? 0,
    pendingInvites: pendingInvites ?? 0,
    paidSeats: organization?.seat_count ?? 0,
  });
  if (!seats.hasOpenSeat) {
    return {
      ok: false,
      reason: "No open Enterprise seats. Add seats in billing before inviting another user.",
    };
  }
  return { ok: true };
}

export async function inviteOrganizationMemberAction(input: {
  organizationId: string;
  email: string;
  role: "admin" | "member";
}): Promise<InviteOrganizationMemberResult> {
  const user = await requireUser();
  const actor = await requireOrganizationRole({
    organizationId: input.organizationId,
    userId: user.id,
  });
  if (!actor.ok) return { ok: false, reason: actor.reason };
  if (!canManageWorkspace(actor.role)) {
    return { ok: false, reason: "Only workspace owners and admins can invite users." };
  }

  const email = normalizeInviteEmail(input.email);
  if (!isValidInviteEmail(email)) return { ok: false, reason: "Enter a valid email." };

  const supabase = createSupabaseAdminClient();
  const { data: organization, error: organizationError } = await supabase
    .from("organizations")
    .select("name")
    .eq("id", input.organizationId)
    .maybeSingle();
  if (organizationError) return { ok: false, reason: organizationError.message };
  if (!organization) return { ok: false, reason: "Workspace not found." };

  const seatCheck = await assertOrganizationSeatAvailable(supabase, input.organizationId);
  if (!seatCheck.ok) return seatCheck;

  const token = createInviteToken();
  const { error } = await supabase.from("organization_invites").upsert(
    {
      organization_id: input.organizationId,
      invited_email: email,
      role: input.role === "admin" ? "admin" : "member",
      token,
      status: "pending",
      invited_by: user.id,
      accepted_by: null,
      accepted_at: null,
      expires_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "organization_id,invited_email" },
  );
  if (error) return { ok: false, reason: error.message };
  const invitePath = `/invites/${token}`;
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const emailResult = await sendOrganizationInviteEmail({
    to: email,
    organizationName: organization.name,
    inviteUrl: `${appUrl}${invitePath}`,
  });
  revalidatePath("/");
  return {
    ok: true,
    email,
    inviteUrl: invitePath,
    emailSent: emailResult.sent,
    emailReason: emailResult.sent ? undefined : emailResult.reason,
  };
}

export async function updateOrganizationMemberRoleAction(input: {
  organizationId: string;
  memberId: string;
  role: "admin" | "member";
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const user = await requireUser();
  const actor = await requireOrganizationRole({
    organizationId: input.organizationId,
    userId: user.id,
  });
  if (!actor.ok) return { ok: false, reason: actor.reason };
  if (!canManageWorkspace(actor.role)) {
    return { ok: false, reason: "Only workspace owners and admins can change roles." };
  }
  const supabase = createSupabaseAdminClient();
  const { data: target, error: targetErr } = await supabase
    .from("organization_members")
    .select("role")
    .eq("id", input.memberId)
    .eq("organization_id", input.organizationId)
    .maybeSingle();
  if (targetErr) return { ok: false, reason: targetErr.message };
  if (!target) return { ok: false, reason: "Member not found." };
  if (normalizeOrganizationRole(target.role) === "owner") {
    return { ok: false, reason: "The workspace owner role cannot be changed." };
  }
  const { error } = await supabase
    .from("organization_members")
    .update({ role: input.role, updated_at: new Date().toISOString() })
    .eq("id", input.memberId)
    .eq("organization_id", input.organizationId);
  if (error) return { ok: false, reason: error.message };
  revalidatePath("/");
  return { ok: true };
}

export async function removeOrganizationMemberAction(input: {
  organizationId: string;
  memberId: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const user = await requireUser();
  const actor = await requireOrganizationRole({
    organizationId: input.organizationId,
    userId: user.id,
  });
  if (!actor.ok) return { ok: false, reason: actor.reason };
  const supabase = createSupabaseAdminClient();
  const { data: target, error: targetErr } = await supabase
    .from("organization_members")
    .select("role")
    .eq("id", input.memberId)
    .eq("organization_id", input.organizationId)
    .maybeSingle();
  if (targetErr) return { ok: false, reason: targetErr.message };
  if (!target) return { ok: false, reason: "Member not found." };
  if (!canRemoveMember(actor.role, normalizeOrganizationRole(target.role))) {
    return { ok: false, reason: "This member cannot be removed." };
  }
  const { error } = await supabase
    .from("organization_members")
    .update({
      status: "removed",
      removed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.memberId)
    .eq("organization_id", input.organizationId);
  if (error) return { ok: false, reason: error.message };
  revalidatePath("/");
  return { ok: true };
}

export async function acceptOrganizationInviteAction(
  token: string,
): Promise<{ ok: true; organizationName: string } | { ok: false; reason: string }> {
  const user = await requireUser();
  if (!user.email) return { ok: false, reason: "Your account needs an email address." };
  const supabase = createSupabaseAdminClient();
  const { data: invite, error: inviteErr } = await supabase
    .from("organization_invites")
    .select("id,organization_id,invited_email,role,status,expires_at,organizations(name)")
    .eq("token", token)
    .maybeSingle();
  if (inviteErr) return { ok: false, reason: inviteErr.message };
  if (!invite || invite.status !== "pending") {
    return { ok: false, reason: "This invite is no longer available." };
  }
  if (new Date(invite.expires_at).getTime() < Date.now()) {
    await supabase
      .from("organization_invites")
      .update({ status: "expired", updated_at: new Date().toISOString() })
      .eq("id", invite.id);
    return { ok: false, reason: "This invite has expired." };
  }
  if (normalizeInviteEmail(invite.invited_email) !== normalizeInviteEmail(user.email)) {
    return { ok: false, reason: "This invite was sent to a different email." };
  }

  const seatCheck = await assertOrganizationSeatAvailable(
    supabase,
    invite.organization_id,
  );
  if (!seatCheck.ok) return seatCheck;

  const { error: memberErr } = await supabase.from("organization_members").upsert(
    {
      organization_id: invite.organization_id,
      user_id: user.id,
      email: user.email,
      role: invite.role === "admin" ? "admin" : "member",
      status: "active",
      joined_at: new Date().toISOString(),
      removed_at: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "organization_id,user_id" },
  );
  if (memberErr) return { ok: false, reason: memberErr.message };

  const { error: inviteUpdateErr } = await supabase
    .from("organization_invites")
    .update({
      status: "accepted",
      accepted_by: user.id,
      accepted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", invite.id);
  if (inviteUpdateErr) return { ok: false, reason: inviteUpdateErr.message };
  revalidatePath("/");
  const organization = Array.isArray(invite.organizations)
    ? invite.organizations[0]
    : invite.organizations;
  return { ok: true, organizationName: organization?.name ?? "workspace" };
}
