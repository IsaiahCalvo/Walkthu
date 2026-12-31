"use server";

import { EMPTY_FILE, TOO_LARGE_FILE, UNSUPPORTED_FILE } from "@/lib/plan-file-words";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deriveWalkthroughName, MAX_UPLOAD_BYTES } from "@walkthrough/shared";
import { requireUser } from "@/lib/auth";
import {
  floorAssetFormatForFile,
  storagePathForFloorUpload,
} from "@/lib/floor-assets";
import { createClient } from "@/utils/supabase/server";
import { planConfigFor, type AccountPlan, type BillingPlanId } from "@/lib/account-plan";
import {
  assertWalkthroughStorageAvailable,
} from "@/lib/storage-quota";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  MAX_PDF_PREVIEW_BYTES,
  MAX_PDF_PREVIEW_EDGE_PX,
  validatePdfPreviewUpload,
} from "@/lib/pdf-preview-upload";
import {
  emitObservabilityEvent,
  OBSERVABILITY_EVENTS,
} from "@/lib/observability";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import {
  validateUploadedWalkthroughObject,
} from "@/lib/uploaded-object-validation";
import { purgeExistingFloorUploadObjects } from "@/lib/floor-asset-object-cleanup";
import { broughtPageClientId, pageCameFrom, type CameFrom } from "@/lib/suite/brought-media";
import { dbErrorReason } from "@/lib/db-error-reason";

// Client-orchestrated upload actions return results instead of redirecting so
// callers can finish or cancel each upload exactly once.

export type CreateSignedUploadUrlInput = {
  fileName: string;
  fileSize: number;
  fileType: string;
  preview?: {
    fileSize: number;
    fileType: string;
    width: number;
    height: number;
  };
  /**
   * The desktop app starts a walk with no internet and sends it later, maybe
   * more than once when an answer gets lost (KAL-997). It names the walk
   * itself, so sending it again goes on with the same walk.
   */
  ids?: NewWalkthroughIds;
};

export type NewWalkthroughIds = {
  walkthroughId: string;
  floorId: string;
  assetId: string;
  previewAssetId: string;
};

export type CreateSignedUploadUrlResult =
  | {
      ok: true;
      walkthroughId: string;
      floorId: string;
      assetId: string;
      /** Empty when the server has this file already (only with `ids`). */
      uploadUrl: string;
      storagePath: string;
      previewPersistence?: "persisted" | "legacy";
      previewUpload?: {
        assetId: string;
        uploadUrl: string;
        storagePath: string;
      };
      /** An earlier send made the whole walk: nothing is left to do. */
      alreadyMade?: boolean;
    }
  | {
      ok: false;
      reason: string;
      /** The walk was made, and deleted since. */
      gone?: boolean;
    };

export type CreateExistingFloorUploadInput = CreateSignedUploadUrlInput & {
  walkthroughId: string;
  floorName: string;
  levelIndex: number;
  /** The page of another app's job this plan is, for the way back. */
  cameFrom?: CameFrom;
};

export type RegisterFloorAssetResult =
  { ok: true } | { ok: false; reason: string };

export type CancelFloorAssetUploadResult =
  { ok: true } | { ok: false; reason: string };

const ALLOWED_FLOOR_ASSET_MIME = new Set([
  "application/pdf",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function isMissingCombinedPdfRpc(error: { code?: string } | null) {
  return error?.code === "PGRST202";
}
// Shown when a check before the upload fails on the database. Never show the
// raw database text: it can be technical, or empty (a HEAD count has no body),
// which left Home with no message and no Retry (Walkthu #929).
const UPLOAD_SAVE_FAILED_REASON = "Couldn\u2019t save this plan. Try again.";

async function assertCanCreateWalkthrough(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  plan: AccountPlan;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const limit = planConfigFor(input.plan ?? "free").activeWalkthroughLimit;
  if (limit === null) return { ok: true };
  const { count, error } = await input.supabase
    .from("walkthroughs")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", input.userId)
    .is("deleted_at", null)
    .is("archived_at", null);
  if (error) {
    console.error("[upload] document count failed", { message: error.message });
    return { ok: false, reason: UPLOAD_SAVE_FAILED_REASON };
  }
  if ((count ?? 0) >= limit) {
    return {
      ok: false,
      reason: `Free accounts are limited to ${limit} active documents. Upgrade to Pro for unlimited documents.`,
    };
  }
  return { ok: true };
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

export async function updateWalkthroughDetailsAction(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const walkthroughId = String(formData.get("walkthroughId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim() || null;

  if (!name) {
    redirect(`/walkthroughs/${walkthroughId}?error=Name%20cannot%20be%20blank`);
  }

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId,
    permission: "write",
  });
  if (!access) {
    redirect(`/walkthroughs/${walkthroughId}?error=Walkthrough%20not%20found`);
  }

  const { error } = await supabase
    .from("walkthroughs")
    .update({ name, address })
    .eq("id", access.walkthroughId);

  if (error) {
    redirect(
      `/walkthroughs/${walkthroughId}?error=${encodeURIComponent(error.message)}`,
    );
  }

  revalidatePath("/");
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

  // Reject empty uploads before creating any metadata.
  if (!Number.isFinite(input.fileSize) || input.fileSize <= 0) {
    return { ok: false, reason: EMPTY_FILE };
  }
  // Keep floor uploads within the same 50 MB server cap used at validation.
  if (input.fileSize > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: TOO_LARGE_FILE };
  }
  // Re-derive format server-side; request MIME data is not trusted for routing.
  const lowerName = input.fileName.toLowerCase();
  if (lowerName.endsWith(".svg") || input.fileType === "image/svg+xml") {
    return {
      ok: false,
      reason: UNSUPPORTED_FILE,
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
        : UNSUPPORTED_FILE;
    return { ok: false, reason };
  }
  const preview = input.preview;
  if (
    format === "pdf" &&
    (!preview ||
      preview.fileType !== "image/jpeg" ||
      !Number.isSafeInteger(preview.fileSize) ||
      preview.fileSize < 4 ||
      preview.fileSize > MAX_PDF_PREVIEW_BYTES ||
      !Number.isSafeInteger(preview.width) ||
      !Number.isSafeInteger(preview.height) ||
      preview.width <= 0 ||
      preview.height <= 0 ||
      Math.max(preview.width, preview.height) > MAX_PDF_PREVIEW_EDGE_PX)
  ) {
    return { ok: false, reason: "A valid PDF first-page preview is required." };
  }
  if (format !== "pdf" && preview) {
    return { ok: false, reason: "Preview metadata is only valid for PDFs." };
  }

  const { ids } = input;
  if (ids) {
    if (!areNewWalkthroughIds(ids)) return { ok: false, reason: UPLOAD_SAVE_FAILED_REASON };
    const started = await resumeNewWalkthroughUpload({ supabase, userId: user.id, ids, preview });
    if (started) return started;
  }

  const walkthroughQuota = await assertCanCreateWalkthrough({
    supabase,
    userId: user.id,
    plan: user.accountPlan,
  });
  if (!walkthroughQuota.ok) return walkthroughQuota;
  const storageQuota = await assertWalkthroughStorageAvailable({
    supabase,
    plan: user.accountPlan,
    billingPlanId: user.billingPlanId,
    additionalBytes: input.fileSize + (preview?.fileSize ?? 0),
  });
  if (!storageQuota.ok) return { ok: false, reason: storageQuota.reason };

  const walkthroughId = ids?.walkthroughId ?? randomUUID();
  const floorId = ids?.floorId ?? randomUUID();
  const assetId = ids?.assetId ?? randomUUID();
  const previewAssetId = preview ? (ids?.previewAssetId ?? randomUUID()) : null;
  // A walk with its own ids is sent again under them, so it stays as it is:
  // rolling it back would use the ids up.
  const undo = async () => {
    if (!ids) await rollbackUnfinishedWalkthroughUpload({ userId: user.id, walkthroughId, floorId, assetId });
  };
  const organizationId = await activeOrganizationIdForUser(supabase, user.id);

  const storagePath = storagePathForFloorUpload({
    ownerId: user.id,
    walkthroughId,
    assetId,
    kind: "source",
    file: { name: input.fileName, type: input.fileType } as File,
  });
  const previewStoragePath = previewAssetId
    ? storagePathForFloorUpload({
        ownerId: user.id,
        walkthroughId,
        assetId: previewAssetId,
        kind: "raster",
        file: { name: "first-page.jpg", type: "image/jpeg" } as File,
      })
    : null;

  const name = deriveWalkthroughName({ fileName: input.fileName });

  // Metadata and its private pending proof are created together. The proof is
  // consumed by either registration or cancellation and cannot be minted by a
  // browser mutating an existing walkthrough into an "unfinished" shape.
  const admin = createSupabaseAdminClient();
  const scaffoldInput = {
    p_walkthrough_id: walkthroughId,
    p_floor_id: floorId,
    p_asset_id: assetId,
    p_actor_id: user.id,
    p_organization_id: organizationId,
    p_walkthrough_client_id: randomUUID(),
    p_floor_client_id: randomUUID(),
    p_asset_client_id: randomUUID(),
    p_name: name,
    p_format: format,
    p_storage_path: storagePath,
    p_original_filename: input.fileName,
  };
  let { data: scaffoldCreated, error: scaffoldErr } =
    preview && previewAssetId && previewStoragePath
      ? await admin.rpc("create_walkthrough_pdf_upload_scaffold", {
          ...scaffoldInput,
          p_preview_asset_id: previewAssetId,
          p_preview_asset_client_id: randomUUID(),
          p_preview_storage_path: previewStoragePath,
          p_preview_width: preview.width,
          p_preview_height: preview.height,
        })
      : await admin.rpc("create_walkthrough_upload_scaffold", scaffoldInput);
  let persistedPreviewStoragePath = previewStoragePath;
  let previewPersistence: "persisted" | "legacy" | undefined = preview
    ? "persisted"
    : undefined;
  if (preview && isMissingCombinedPdfRpc(scaffoldErr)) {
    ({ data: scaffoldCreated, error: scaffoldErr } = await admin.rpc(
      "create_walkthrough_upload_scaffold",
      scaffoldInput,
    ));
    persistedPreviewStoragePath = null;
    previewPersistence = "legacy";
  }
  if (scaffoldErr || scaffoldCreated !== true) {
    console.error("[createSignedUploadUrlAction] scaffold creation failed", {
      reason: scaffoldErr?.message ?? "scaffold was not created",
      fileName: input.fileName,
    });
    // A browser may send a request twice by itself: the other one made it.
    const made = ids && (await resumeNewWalkthroughUpload({ supabase, userId: user.id, ids, preview }));
    return made || { ok: false, reason: UPLOAD_SAVE_FAILED_REASON };
  }

  // The exact reference now exists, so Storage can mint the upload capability.
  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUploadUrl(storagePath);
  const { data: signedPreview, error: previewSignErr } =
    persistedPreviewStoragePath
      ? await supabase.storage
          .from("walkthrough-assets")
          .createSignedUploadUrl(persistedPreviewStoragePath)
      : { data: null, error: null };

  if (
    signErr ||
    !signed ||
    (persistedPreviewStoragePath && (previewSignErr || !signedPreview))
  ) {
    console.error(
      "[createSignedUploadUrlAction] createSignedUploadUrl failed — rolling back all three rows",
      {
        reason:
          signErr?.message ??
          previewSignErr?.message ??
          "no signedUrl returned",
        walkthroughId,
        floorId,
        assetId,
        storagePath,
        fileName: input.fileName,
      },
    );
    await undo();
    return {
      ok: false,
      // The storage error is database text; the cause is logged above.
      reason: UPLOAD_SAVE_FAILED_REASON,
    };
  }

  const signedStoragePath = signed.path || storagePath;
  if (signedStoragePath !== storagePath) {
    const { data: rebound, error: pathErr } = await admin.rpc(
      "rebind_walkthrough_upload_scaffold_path",
      {
        p_walkthrough_id: walkthroughId,
        p_floor_id: floorId,
        p_asset_id: assetId,
        p_actor_id: user.id,
        p_storage_path: signedStoragePath,
      },
    );
    if (pathErr || rebound !== true) {
      console.error(
        "[createSignedUploadUrlAction] canonical storage path update failed — rolling back all three rows",
        {
          reason: pathErr?.message ?? "scaffold path was not rebound",
          walkthroughId,
          floorId,
          assetId,
          storagePath,
          signedStoragePath,
          fileName: input.fileName,
        },
      );
      await undo();
      return { ok: false, reason: UPLOAD_SAVE_FAILED_REASON };
    }
  }

  const signedPreviewStoragePath =
    signedPreview?.path || persistedPreviewStoragePath;
  if (
    previewAssetId &&
    persistedPreviewStoragePath &&
    signedPreviewStoragePath !== persistedPreviewStoragePath
  ) {
    const { data: rebound, error: pathErr } = await admin.rpc(
      "rebind_walkthrough_pdf_preview_path",
      {
        p_walkthrough_id: walkthroughId,
        p_floor_id: floorId,
        p_asset_id: assetId,
        p_preview_asset_id: previewAssetId,
        p_actor_id: user.id,
        p_storage_path: signedPreviewStoragePath,
      },
    );
    if (pathErr || rebound !== true) {
      await undo();
      return { ok: false, reason: UPLOAD_SAVE_FAILED_REASON };
    }
  }

  // Do not expose the walkthrough through revalidation until registration has
  // validated the uploaded bytes and activated the asset.
  return {
    ok: true,
    walkthroughId,
    floorId,
    assetId,
    uploadUrl: signed.signedUrl,
    storagePath: signedStoragePath,
    previewPersistence,
    previewUpload:
      previewAssetId && signedPreview && signedPreviewStoragePath
        ? {
            assetId: previewAssetId,
            uploadUrl: signedPreview.signedUrl,
            storagePath: signedPreviewStoragePath,
          }
        : undefined,
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function areNewWalkthroughIds(ids: NewWalkthroughIds) {
  const all = [ids.walkthroughId, ids.floorId, ids.assetId, ids.previewAssetId];
  return new Set(all).size === all.length && all.every((id) => typeof id === "string" && UUID_RE.test(id));
}

/**
 * Goes on with a walk an earlier send started but got no answer for. Null
 * when the server has never heard of it.
 */
async function resumeNewWalkthroughUpload(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  ids: NewWalkthroughIds;
  preview: CreateSignedUploadUrlInput["preview"];
}): Promise<CreateSignedUploadUrlResult | null> {
  const { supabase, userId, ids } = input;
  const { walkthroughId, floorId, assetId } = ids;
  const failed = (step: string, message: string) => {
    console.error(`[createSignedUploadUrlAction] ${step}`, { walkthroughId, message });
    return { ok: false as const, reason: UPLOAD_SAVE_FAILED_REASON };
  };
  const admin = createSupabaseAdminClient();
  const { data: walk, error: walkError } = await admin
    .from("walkthroughs")
    .select("owner_id,deleted_at")
    .eq("id", walkthroughId)
    .maybeSingle();
  if (walkError) return failed("looking for a started walk failed", walkError.message);
  if (!walk) return null;
  if (walk.owner_id !== userId) return failed("a started walk has another owner", "");
  if (walk.deleted_at) return { ok: false, reason: "This document was deleted.", gone: true };

  const [{ data: floor, error: floorError }, { data: assets, error: assetsError }] = await Promise.all([
    admin.from("floors").select("active_asset_id").eq("id", floorId).maybeSingle(),
    admin.from("floor_assets").select("id,storage_path").eq("walkthrough_id", walkthroughId).in("id", [assetId, ids.previewAssetId]),
  ]);
  if (floorError || assetsError) {
    return failed("reading a started walk failed", (floorError ?? assetsError)!.message);
  }
  const pathOf = (id: string) => (assets ?? []).find((asset) => asset.id === id)?.storage_path as string | undefined;
  const storagePath = pathOf(assetId) ?? "";
  if (!floor || floor.active_asset_id) {
    return { ok: true, walkthroughId, floorId, assetId, uploadUrl: "", storagePath, alreadyMade: true };
  }
  const previewPath = input.preview ? pathOf(ids.previewAssetId) : undefined;
  if (!storagePath) return failed("a started walk has no plan", "");

  const link = async (path: string): Promise<string | null> => {
    const { data, error } = await supabase.storage.from("walkthrough-assets").createSignedUploadUrl(path);
    if (data) return data.signedUrl;
    // Its upload got through, only the answer didn't.
    return /already exists|duplicate/i.test(error?.message ?? "") ? "" : null;
  };
  const [uploadUrl, previewUrl] = await Promise.all([link(storagePath), previewPath ? link(previewPath) : ""]);
  if (uploadUrl === null || previewUrl === null) return failed("signing a started walk's upload failed", "");
  return {
    ok: true,
    walkthroughId,
    floorId,
    assetId,
    uploadUrl,
    storagePath,
    previewPersistence: input.preview ? (previewPath ? "persisted" : "legacy") : undefined,
    previewUpload: previewPath ? { assetId: ids.previewAssetId, uploadUrl: previewUrl, storagePath: previewPath } : undefined,
  };
}

export async function createExistingFloorUploadUrlAction(
  input: CreateExistingFloorUploadInput,
): Promise<CreateSignedUploadUrlResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };
  if (!Number.isFinite(input.fileSize) || input.fileSize <= 0) {
    return { ok: false, reason: EMPTY_FILE };
  }
  if (input.fileSize > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: TOO_LARGE_FILE };
  }
  if (
    input.fileName.toLowerCase().endsWith(".svg") ||
    input.fileType === "image/svg+xml"
  ) {
    return {
      ok: false,
      reason: UNSUPPORTED_FILE,
    };
  }

  let format: ReturnType<typeof floorAssetFormatForFile>;
  try {
    format = floorAssetFormatForFile({
      name: input.fileName,
      type: input.fileType,
    } as File);
  } catch (err) {
    return {
      ok: false,
      reason:
        err instanceof Error
          ? err.message
          : UNSUPPORTED_FILE,
    };
  }
  const preview = input.preview;
  if (
    format === "pdf" &&
    (!preview ||
      preview.fileType !== "image/jpeg" ||
      !Number.isSafeInteger(preview.fileSize) ||
      preview.fileSize < 4 ||
      preview.fileSize > MAX_PDF_PREVIEW_BYTES ||
      !Number.isSafeInteger(preview.width) ||
      !Number.isSafeInteger(preview.height) ||
      preview.width <= 0 ||
      preview.height <= 0 ||
      Math.max(preview.width, preview.height) > MAX_PDF_PREVIEW_EDGE_PX)
  ) {
    return { ok: false, reason: "A valid PDF first-page preview is required." };
  }
  if (format !== "pdf" && preview) {
    return { ok: false, reason: "Preview metadata is only valid for PDFs." };
  }

  const storageQuota = await assertWalkthroughStorageAvailable({
    supabase,
    plan: user.accountPlan,
    billingPlanId: user.billingPlanId,
    additionalBytes: input.fileSize + (preview?.fileSize ?? 0),
  });
  if (!storageQuota.ok) return { ok: false, reason: storageQuota.reason };

  const walkthroughId = access.walkthroughId;
  // Named by the page that sends it, so that an upload cut short can be taken
  // away at the next open. Used once: a second send names new ones.
  const { ids } = input;
  if (ids && !areNewWalkthroughIds(ids)) return { ok: false, reason: UPLOAD_SAVE_FAILED_REASON };
  const floorId = ids?.floorId ?? randomUUID();
  const assetId = ids?.assetId ?? randomUUID();
  const previewAssetId = preview ? (ids?.previewAssetId ?? randomUUID()) : null;
  const storagePath = storagePathForFloorUpload({
    ownerId: user.id,
    walkthroughId,
    assetId,
    kind: "source",
    file: { name: input.fileName, type: input.fileType } as File,
  });
  const previewStoragePath = previewAssetId
    ? storagePathForFloorUpload({
        ownerId: user.id,
        walkthroughId,
        assetId: previewAssetId,
        kind: "raster",
        file: { name: "first-page.jpg", type: "image/jpeg" } as File,
      })
    : null;
  const admin = createSupabaseAdminClient();
  const scaffoldInput = {
    p_walkthrough_id: walkthroughId,
    p_floor_id: floorId,
    p_asset_id: assetId,
    p_actor_id: user.id,
    p_floor_client_id: broughtPageClientId(pageCameFrom(input.cameFrom ?? {})) ?? randomUUID(),
    p_asset_client_id: randomUUID(),
    p_name: input.floorName.trim() || "New floor",
    p_level_index: Number.isSafeInteger(input.levelIndex) ? input.levelIndex : 0,
    p_storage_path: storagePath,
    p_original_filename: input.fileName,
  };
  let { data: scaffoldCreated, error: scaffoldErr } =
    preview && previewAssetId && previewStoragePath
      ? await admin.rpc("create_existing_floor_pdf_upload_scaffold", {
          ...scaffoldInput,
          p_preview_asset_id: previewAssetId,
          p_preview_asset_client_id: randomUUID(),
          p_preview_storage_path: previewStoragePath,
          p_preview_width: preview.width,
          p_preview_height: preview.height,
        })
      : await admin.rpc("create_existing_floor_upload_scaffold", {
          ...scaffoldInput,
          p_format: format,
        });
  let persistedPreviewStoragePath = previewStoragePath;
  let previewPersistence: "persisted" | "legacy" | undefined = preview
    ? "persisted"
    : undefined;
  if (preview && isMissingCombinedPdfRpc(scaffoldErr)) {
    ({ data: scaffoldCreated, error: scaffoldErr } = await admin.rpc(
      "create_existing_floor_upload_scaffold",
      { ...scaffoldInput, p_format: format },
    ));
    persistedPreviewStoragePath = null;
    previewPersistence = "legacy";
  }
  if (scaffoldErr || scaffoldCreated !== true) {
    return { ok: false, reason: UPLOAD_SAVE_FAILED_REASON };
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUploadUrl(storagePath);
  const { data: signedPreview, error: previewSignErr } =
    persistedPreviewStoragePath
      ? await supabase.storage
          .from("walkthrough-assets")
          .createSignedUploadUrl(persistedPreviewStoragePath)
      : { data: null, error: null };
  if (
    signErr ||
    !signed ||
    (persistedPreviewStoragePath && (previewSignErr || !signedPreview))
  ) {
    await rollbackExistingFloorUpload({
      userId: user.id,
      walkthroughId,
      floorId,
      assetId,
    });
    return {
      ok: false,
      // The storage error is database text; the cause is logged above.
      reason: UPLOAD_SAVE_FAILED_REASON,
    };
  }

  const signedStoragePath = signed.path || storagePath;
  if (signedStoragePath !== storagePath) {
    const { data: rebound, error: pathErr } = await admin.rpc(
      "rebind_existing_floor_upload_scaffold_path",
      {
        p_walkthrough_id: walkthroughId,
        p_floor_id: floorId,
        p_asset_id: assetId,
        p_actor_id: user.id,
        p_storage_path: signedStoragePath,
      },
    );
    if (pathErr || rebound !== true) {
      await rollbackExistingFloorUpload({
        userId: user.id,
        walkthroughId,
        floorId,
        assetId,
      });
      return { ok: false, reason: UPLOAD_SAVE_FAILED_REASON };
    }
  }

  const signedPreviewStoragePath =
    signedPreview?.path || persistedPreviewStoragePath;
  if (
    previewAssetId &&
    persistedPreviewStoragePath &&
    signedPreviewStoragePath !== persistedPreviewStoragePath
  ) {
    const { data: rebound, error: pathErr } = await admin.rpc(
      "rebind_existing_floor_pdf_preview_path",
      {
        p_walkthrough_id: walkthroughId,
        p_floor_id: floorId,
        p_asset_id: assetId,
        p_preview_asset_id: previewAssetId,
        p_actor_id: user.id,
        p_storage_path: signedPreviewStoragePath,
      },
    );
    if (pathErr || rebound !== true) {
      await rollbackExistingFloorUpload({
        userId: user.id,
        walkthroughId,
        floorId,
        assetId,
      });
      return { ok: false, reason: UPLOAD_SAVE_FAILED_REASON };
    }
  }

  return {
    ok: true,
    walkthroughId,
    floorId,
    assetId,
    uploadUrl: signed.signedUrl,
    storagePath: signedStoragePath,
    previewPersistence,
    previewUpload:
      previewAssetId && signedPreview && signedPreviewStoragePath
        ? {
            assetId: previewAssetId,
            uploadUrl: signedPreview.signedUrl,
            storagePath: signedPreviewStoragePath,
          }
        : undefined,
  };
}

type RegisterFloorAssetInput = {
  walkthroughId: string;
  floorId: string;
  assetId: string;
};

export async function registerFloorAssetAction(
  input: RegisterFloorAssetInput & {
    /** Sent again after a failure (NewWalkthroughIds), so a failed check must not undo it. */
    keepWhenRefused?: boolean;
  },
): Promise<RegisterFloorAssetResult> {
  const { keepWhenRefused = false } = input;
  const result = await registerUploadedFloorAsset(input, "new-walkthrough", keepWhenRefused);
  if (result.ok || !keepWhenRefused) return result;
  // Refused a second time because the first one worked, and only its answer got lost.
  const supabase = await createClient();
  const { data: floor } = await supabase.from("floors").select("active_asset_id").eq("id", input.floorId).maybeSingle();
  return floor?.active_asset_id === input.assetId ? { ok: true } : result;
}

export async function registerExistingFloorAssetAction(
  input: RegisterFloorAssetInput,
): Promise<RegisterFloorAssetResult> {
  return registerUploadedFloorAsset(input, "existing-walkthrough");
}

async function registerUploadedFloorAsset(
  input: RegisterFloorAssetInput,
  mode: "new-walkthrough" | "existing-walkthrough",
  keepWhenRefused = false,
): Promise<RegisterFloorAssetResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: assetRow, error: assetErr } = await supabase
    .from("floor_assets")
    .select("storage_path,walkthrough_id,floor_id,owner_id,format")
    .eq("id", input.assetId)
    .maybeSingle();

  if (
    assetErr ||
    !assetRow ||
    assetRow.walkthrough_id !== input.walkthroughId ||
    assetRow.floor_id !== input.floorId ||
    assetRow.owner_id !== user.id
  ) {
    console.error("[registerFloorAssetAction] asset row not found", {
      assetId: input.assetId,
      walkthroughId: input.walkthroughId,
      reason: assetErr?.message ?? null,
    });
    return { ok: false, reason: "Asset not found." };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: assetRow.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Asset not found." };
  const rollbackUpload =
    mode === "existing-walkthrough"
      ? rollbackExistingFloorUpload
      : rollbackUnfinishedWalkthroughUpload;
  const rollbackInput = {
    userId: user.id,
    walkthroughId: access.walkthroughId,
    floorId: input.floorId,
    assetId: input.assetId,
  };
  const rollbackAfterFailure = async (
    reason: string,
  ): Promise<RegisterFloorAssetResult> => {
    if (keepWhenRefused) return { ok: false, reason };
    const rollbackResult = await rollbackUpload(rollbackInput);
    return rollbackResult.ok ? { ok: false, reason } : rollbackResult;
  };

  const uploadValidation = await validateFloorAssetUploadWithFallback({
    supabase,
    storagePath: assetRow.storage_path,
    plan: user.accountPlan,
    billingPlanId: user.billingPlanId,
  });
  const { actualUpload, storagePath } = uploadValidation;
  if (!actualUpload.ok) {
    console.error(
      "[registerFloorAssetAction] uploaded object validation failed — rolling back walkthrough/floor/asset",
      {
        storagePath,
        walkthroughId: input.walkthroughId,
        reason: actualUpload.reason,
      },
    );
    return rollbackAfterFailure(actualUpload.reason);
  }

  const previewLookup =
    assetRow.format === "pdf"
      ? await findPdfPreviewAsset({
          supabase,
          sourceAssetId: input.assetId,
        })
      : { ok: true as const, row: null };
  if (!previewLookup.ok) {
    console.error("[registerFloorAssetAction] preview lookup failed", {
      assetId: input.assetId,
      walkthroughId: input.walkthroughId,
      reason: previewLookup.reason,
    });
    return rollbackAfterFailure("Could not verify the PDF preview.");
  }
  const previewRow = previewLookup.row;
  const admin = createSupabaseAdminClient();
  if (assetRow.format === "pdf" && previewRow) {
    const { data: previewVersions, error: previewVersionError } = await admin.rpc(
      "get_pdf_first_page_preview_storage_version_token",
      {
        p_storage_path: previewRow.storage_path,
      },
    );
    const previewVersion = previewVersions?.[0];
    if (
      previewVersionError ||
      !/^[0-9a-f]{64}$/.test(previewVersion?.storage_version_token ?? "")
    ) {
      return rollbackAfterFailure("Could not verify the PDF preview.");
    }
    const previewValidation = await validatePdfPreviewUpload({
      supabase,
      storagePath: previewRow.storage_path,
      expectedWidth: previewRow.width,
      expectedHeight: previewRow.height,
      cacheNonce: previewVersion.storage_version_token,
    });
    if (!previewValidation.ok) {
      return rollbackAfterFailure(previewValidation.reason);
    }
    const { data: attested, error: attestationError } = await admin.rpc(
      "attest_pdf_first_page_preview_version",
      {
        p_preview_asset_id: previewRow.id,
        p_source_asset_id: input.assetId,
        p_storage_path: previewRow.storage_path,
        p_width: previewRow.width,
        p_height: previewRow.height,
        p_byte_size: previewValidation.byteSize,
        p_sha256: previewValidation.sha256,
        p_storage_version_token: previewVersion.storage_version_token,
      },
    );
    if (attestationError || attested !== true) {
      console.error("[registerFloorAssetAction] preview attestation failed", {
        assetId: input.assetId,
        previewAssetId: previewRow.id,
        reason: attestationError?.message ?? "preview was not attested",
      });
      return rollbackAfterFailure("Could not verify the PDF preview.");
    }
  }

  if (storagePath !== assetRow.storage_path) {
    const { data: rebound, error: pathErr } = await admin.rpc(
      mode === "existing-walkthrough"
        ? "rebind_existing_floor_upload_scaffold_path"
        : "rebind_walkthrough_upload_scaffold_path",
      {
        p_walkthrough_id: access.walkthroughId,
        p_floor_id: input.floorId,
        p_asset_id: input.assetId,
        p_actor_id: user.id,
        p_storage_path: storagePath,
      },
    );
    if (pathErr || rebound !== true) {
      console.error(
        "[registerFloorAssetAction] canonical storage path update failed",
        {
          reason: pathErr?.message ?? "scaffold path was not rebound",
          assetId: input.assetId,
          storagePath,
          previousStoragePath: assetRow.storage_path,
          walkthroughId: input.walkthroughId,
        },
      );
      return { ok: false, reason: UPLOAD_SAVE_FAILED_REASON };
    }
  }

  const finalizeInput = {
    p_walkthrough_id: access.walkthroughId,
    p_floor_id: input.floorId,
    p_asset_id: input.assetId,
    p_actor_id: user.id,
    p_storage_path: storagePath,
  };
  let { data: finalized, error: updateErr } = assetRow.format === "pdf"
    ? await admin.rpc(
        mode === "existing-walkthrough"
          ? "finalize_existing_floor_pdf_upload_scaffold"
          : "finalize_walkthrough_pdf_upload_scaffold",
        {
          ...finalizeInput,
          p_preview_asset_id: previewRow?.id ?? null,
          p_preview_storage_path: previewRow?.storage_path ?? null,
        },
      )
    : await admin.rpc(
        mode === "existing-walkthrough"
          ? "finalize_existing_floor_upload_scaffold"
          : "finalize_walkthrough_upload_scaffold",
        finalizeInput,
      );
  if (assetRow.format === "pdf" && isMissingCombinedPdfRpc(updateErr)) {
    ({ data: finalized, error: updateErr } = await admin.rpc(
      mode === "existing-walkthrough"
        ? "finalize_existing_floor_upload_scaffold"
        : "finalize_walkthrough_upload_scaffold",
      finalizeInput,
    ));
  }
  if (updateErr || finalized !== true) {
    console.error("[registerFloorAssetAction] scaffold finalization failed", {
      reason: updateErr?.message ?? "scaffold was not finalized",
      floorId: input.floorId,
      assetId: input.assetId,
      walkthroughId: input.walkthroughId,
    });
    return { ok: false, reason: UPLOAD_SAVE_FAILED_REASON };
  }

  // The validated active asset makes the walkthrough ready for read models.
  revalidatePath("/");
  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return { ok: true };
}

async function findPdfPreviewAsset(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  sourceAssetId: string;
}): Promise<{
  ok: true;
  row: {
    id: string;
    storage_path: string;
    width: number;
    height: number;
  } | null;
} | {
  ok: false;
  reason: string;
}> {
  const { data, error } = await input.supabase
    .from("floor_assets")
    .select("id,storage_path,width,height")
    .eq("source_asset_id", input.sourceAssetId)
    .eq("kind", "raster")
    .eq("format", "jpeg")
    .eq("original_filename", "first-page.jpg")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return { ok: false, reason: dbErrorReason(error, "Could not read this drawing. Try again.") };
  return { ok: true, row: data };
}

async function validateFloorAssetUploadWithFallback(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  storagePath: string;
  plan: AccountPlan;
  billingPlanId?: BillingPlanId;
}): Promise<{
  actualUpload: Awaited<ReturnType<typeof validateUploadedWalkthroughObject>>;
  storagePath: string;
}> {
  const first = await validateUploadedWalkthroughObject({
    supabase: input.supabase,
    storagePath: input.storagePath,
    maxBytes: MAX_UPLOAD_BYTES,
    plan: input.plan,
    billingPlanId: input.billingPlanId,
    rejectSvg: true,
    allowedMimeTypes: ALLOWED_FLOOR_ASSET_MIME,
  });
  if (first.ok) return { actualUpload: first, storagePath: input.storagePath };

  const decodedPath = decodedStoragePathCandidate(input.storagePath);
  if (!decodedPath || !isMissingUploadedObject(first.reason)) {
    return { actualUpload: first, storagePath: input.storagePath };
  }

  const fallback = await validateUploadedWalkthroughObject({
    supabase: input.supabase,
    storagePath: decodedPath,
    maxBytes: MAX_UPLOAD_BYTES,
    plan: input.plan,
    billingPlanId: input.billingPlanId,
    rejectSvg: true,
    allowedMimeTypes: ALLOWED_FLOOR_ASSET_MIME,
  });
  return { actualUpload: fallback, storagePath: decodedPath };
}

function decodedStoragePathCandidate(storagePath: string): string | null {
  if (!storagePath.includes("%")) return null;
  try {
    const decoded = decodeURIComponent(storagePath);
    return decoded === storagePath ? null : decoded;
  } catch {
    return null;
  }
}

function isMissingUploadedObject(reason: string) {
  return /not found|not exist|missing/i.test(reason);
}

async function removeUploadedFloorAssetCandidates(
  supabase: Awaited<ReturnType<typeof createClient>>,
  storagePath: string,
) {
  const paths = [storagePath];
  const decodedPath = decodedStoragePathCandidate(storagePath);
  if (decodedPath) paths.push(decodedPath);
  const { error } = await supabase.storage
    .from("walkthrough-assets")
    .remove(paths);
  if (error) throw new Error(error.message);
}

async function rollbackUnfinishedWalkthroughUpload(input: {
  userId: string;
  walkthroughId: string;
  floorId: string;
  assetId: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const admin = createSupabaseAdminClient();
  const { data: pendingAssets } = await admin
    .from("floor_assets")
    .select("storage_path")
    .eq("walkthrough_id", input.walkthroughId)
    .eq("floor_id", input.floorId)
    .or(`id.eq.${input.assetId},source_asset_id.eq.${input.assetId}`);
  const { data: storagePath, error } = await admin.rpc(
    "rollback_unfinished_walkthrough_upload",
    {
      p_walkthrough_id: input.walkthroughId,
      p_floor_id: input.floorId,
      p_asset_id: input.assetId,
      p_actor_id: input.userId,
    },
  );
  if (error || typeof storagePath !== "string" || !storagePath) {
    console.error("[rollbackUnfinishedWalkthroughUpload] rollback denied", {
      walkthroughId: input.walkthroughId,
      floorId: input.floorId,
      assetId: input.assetId,
      userId: input.userId,
      reason: error?.message ?? "scaffold is not actor-owned and unfinished",
    });
    return { ok: false, reason: "Upload cancellation is not allowed." };
  }

  const storagePaths = new Set(
    (pendingAssets ?? [])
      .map((asset) => asset.storage_path)
      .filter(
        (path): path is string => typeof path === "string" && path.length > 0,
      ),
  );
  storagePaths.add(storagePath);
  try {
    await Promise.all(
      [...storagePaths].map((path) =>
        removeUploadedFloorAssetCandidates(admin, path),
      ),
    );
  } catch (cleanupError) {
    emitObservabilityEvent({
      name: OBSERVABILITY_EVENTS.storageCleanupFailed,
      severity: "warn",
      message:
        "Unfinished floor upload metadata rolled back, but storage cleanup failed.",
      workflowId: input.assetId,
      context: {
        userId: input.userId,
        walkthroughId: input.walkthroughId,
      },
      metadata: {
        floorId: input.floorId,
        cleanupPathCount: storagePaths.size,
      },
      error: cleanupError,
    });
    return { ok: false, reason: "Upload canceled, but storage cleanup failed." };
  }
  return { ok: true };
}

async function rollbackExistingFloorUpload(input: {
  userId: string;
  walkthroughId: string;
  floorId: string;
  assetId: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const admin = createSupabaseAdminClient();
  const { data: storagePaths, error } = await admin.rpc(
    "rollback_existing_floor_upload",
    {
      p_walkthrough_id: input.walkthroughId,
      p_floor_id: input.floorId,
      p_asset_id: input.assetId,
      p_actor_id: input.userId,
    },
  );
  if (error || !Array.isArray(storagePaths)) {
    return { ok: false, reason: "Upload cancellation is not allowed." };
  }
  const cleanup = await purgeExistingFloorUploadObjects(admin);
  if (cleanup.failed > 0) {
    console.error("[existingFloorUploadCleanup] retry pending", cleanup);
  }
  return { ok: true };
}

export async function cancelFloorAssetUploadAction(input: {
  walkthroughId: string;
  floorId: string;
  assetId: string;
}): Promise<CancelFloorAssetUploadResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  return rollbackUnfinishedWalkthroughUpload({
    userId: user.id,
    walkthroughId: access?.walkthroughId ?? input.walkthroughId,
    floorId: input.floorId,
    assetId: input.assetId,
  });
}

export async function cancelExistingFloorAssetUploadAction(input: {
  walkthroughId: string;
  floorId: string;
  assetId: string;
}): Promise<CancelFloorAssetUploadResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) {
    return { ok: false, reason: "Upload cancellation is not allowed." };
  }
  return rollbackExistingFloorUpload({
    userId: user.id,
    walkthroughId: access.walkthroughId,
    floorId: input.floorId,
    assetId: input.assetId,
  });
}
