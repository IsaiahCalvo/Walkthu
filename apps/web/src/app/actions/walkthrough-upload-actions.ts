"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deriveWalkthroughName } from "@walkthrough/shared";
import { requireUser } from "@/lib/auth";
import {
  floorAssetFormatForFile,
  storagePathForFloorUpload,
} from "@/lib/floor-assets";
import { createClient } from "@/utils/supabase/server";
import { planConfigFor, type AccountPlan } from "@/lib/account-plan";
import { assertWalkthroughStorageAvailable } from "@/lib/storage-quota";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { jpegDimensions } from "@/lib/pdf-preview-validation";
import {
  emitObservabilityEvent,
  OBSERVABILITY_EVENTS,
} from "@/lib/observability";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import {
  validateUploadedWalkthroughObject,
} from "@/lib/uploaded-object-validation";
import { purgeExistingFloorUploadObjects } from "@/lib/floor-asset-object-cleanup";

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
};

export type CreateSignedUploadUrlResult =
  | {
      ok: true;
      walkthroughId: string;
      floorId: string;
      assetId: string;
      uploadUrl: string;
      storagePath: string;
      previewPersistence?: "persisted" | "legacy";
      previewUpload?: {
        assetId: string;
        uploadUrl: string;
        storagePath: string;
      };
    }
  | { ok: false; reason: string };

export type CreateExistingFloorUploadInput = CreateSignedUploadUrlInput & {
  walkthroughId: string;
  floorName: string;
  levelIndex: number;
};

export type RegisterFloorAssetResult =
  { ok: true } | { ok: false; reason: string };

export type CancelFloorAssetUploadResult =
  { ok: true } | { ok: false; reason: string };

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const MAX_PDF_PREVIEW_BYTES = 300 * 1024;
const MAX_PDF_PREVIEW_EDGE_PX = 1_280;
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
    return { ok: false, reason: "Empty file" };
  }
  // Keep floor uploads within the same 100 MB server cap used at validation.
  if (input.fileSize > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: "File too large — 100 MB max." };
  }
  // Re-derive format server-side; request MIME data is not trusted for routing.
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

  const walkthroughQuota = await assertCanCreateWalkthrough({
    supabase,
    userId: user.id,
    plan: user.accountPlan,
  });
  if (!walkthroughQuota.ok) return walkthroughQuota;
  const storageQuota = await assertWalkthroughStorageAvailable({
    supabase,
    plan: user.accountPlan,
    additionalBytes: input.fileSize + (preview?.fileSize ?? 0),
  });
  if (!storageQuota.ok) return storageQuota;

  const walkthroughId = randomUUID();
  const floorId = randomUUID();
  const assetId = randomUUID();
  const previewAssetId = preview ? randomUUID() : null;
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
    return { ok: false, reason: "Could not prepare this upload." };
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
    await rollbackUnfinishedWalkthroughUpload({
      userId: user.id,
      walkthroughId,
      floorId,
      assetId,
    });
    return {
      ok: false,
      reason:
        signErr?.message ??
        previewSignErr?.message ??
        "Failed to create signed upload URL",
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
      await rollbackUnfinishedWalkthroughUpload({
        userId: user.id,
        walkthroughId,
        floorId,
        assetId,
      });
      return { ok: false, reason: "Could not prepare this upload." };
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
      await rollbackUnfinishedWalkthroughUpload({
        userId: user.id,
        walkthroughId,
        floorId,
        assetId,
      });
      return { ok: false, reason: "Could not prepare this upload." };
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
    return { ok: false, reason: "Empty file" };
  }
  if (input.fileSize > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: "File too large — 100 MB max." };
  }
  if (
    input.fileName.toLowerCase().endsWith(".svg") ||
    input.fileType === "image/svg+xml"
  ) {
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
    return {
      ok: false,
      reason:
        err instanceof Error
          ? err.message
          : "Unsupported format — try PDF, PNG, JPG, or HEIC.",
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
    additionalBytes: input.fileSize + (preview?.fileSize ?? 0),
  });
  if (!storageQuota.ok) return storageQuota;

  const walkthroughId = access.walkthroughId;
  const floorId = randomUUID();
  const assetId = randomUUID();
  const previewAssetId = preview ? randomUUID() : null;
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
    p_floor_client_id: randomUUID(),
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
    return { ok: false, reason: "Could not prepare this upload." };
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
      reason:
        signErr?.message ??
        previewSignErr?.message ??
        "Failed to create signed upload URL",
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
      return { ok: false, reason: "Could not prepare this upload." };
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
      return { ok: false, reason: "Could not prepare this upload." };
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
  input: RegisterFloorAssetInput,
): Promise<RegisterFloorAssetResult> {
  return registerUploadedFloorAsset(input, "new-walkthrough");
}

export async function registerExistingFloorAssetAction(
  input: RegisterFloorAssetInput,
): Promise<RegisterFloorAssetResult> {
  return registerUploadedFloorAsset(input, "existing-walkthrough");
}

async function registerUploadedFloorAsset(
  input: RegisterFloorAssetInput,
  mode: "new-walkthrough" | "existing-walkthrough",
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
    const rollbackResult = await rollbackUpload(rollbackInput);
    return rollbackResult.ok ? { ok: false, reason } : rollbackResult;
  };

  const uploadValidation = await validateFloorAssetUploadWithFallback({
    supabase,
    storagePath: assetRow.storage_path,
    plan: user.accountPlan,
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
      "get_pdf_first_page_preview_storage_version",
      {
        p_storage_path: previewRow.storage_path,
      },
    );
    const previewVersion = previewVersions?.[0];
    if (
      previewVersionError ||
      !previewVersion?.storage_object_id ||
      !previewVersion.storage_updated_at
    ) {
      return rollbackAfterFailure("Could not verify the PDF preview.");
    }
    const previewValidation = await validatePdfPreviewUpload({
      supabase,
      storagePath: previewRow.storage_path,
      expectedWidth: previewRow.width,
      expectedHeight: previewRow.height,
      cacheNonce: `${previewVersion.storage_object_id}:${previewVersion.storage_updated_at}`,
    });
    if (!previewValidation.ok) {
      return rollbackAfterFailure(previewValidation.reason);
    }
    const { data: attested, error: attestationError } = await admin.rpc(
      "attest_pdf_first_page_preview",
      {
        p_preview_asset_id: previewRow.id,
        p_source_asset_id: input.assetId,
        p_storage_path: previewRow.storage_path,
        p_width: previewRow.width,
        p_height: previewRow.height,
        p_byte_size: previewValidation.byteSize,
        p_sha256: previewValidation.sha256,
        p_storage_object_id: previewVersion.storage_object_id,
        p_storage_updated_at: previewVersion.storage_updated_at,
        p_storage_metadata: previewVersion.storage_metadata,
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
      return { ok: false, reason: "Could not finalize this upload." };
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
    return { ok: false, reason: "Could not finalize this upload." };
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
  if (error) return { ok: false, reason: error.message };
  return { ok: true, row: data };
}

async function validatePdfPreviewUpload(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  storagePath: string;
  expectedWidth: number;
  expectedHeight: number;
  cacheNonce: string;
}): Promise<
  | { ok: true; byteSize: number; sha256: string }
  | { ok: false; reason: string }
> {
  // Trust boundary: the Vercel Node runtime does not include a deterministic
  // PDF rasterizer, so this server can prove JPEG shape/size and actor-scoped
  // linkage, but not pixel provenance. The normal UI derives these bytes from
  // page 1 before upload; the residual authenticated-client risk is documented
  // in docs/pdf-first-page-preview-trust-boundary.md.
  const { data: blob, error } = await input.supabase.storage
    .from("walkthrough-assets")
    .download(
      input.storagePath,
      { cacheNonce: input.cacheNonce },
      { cache: "no-store" },
    );
  if (error || !blob) {
    return { ok: false, reason: "PDF preview was not found." };
  }
  const mimeType = blob.type.split(";")[0].trim().toLowerCase();
  if (
    mimeType !== "image/jpeg" ||
    blob.size < 4 ||
    blob.size > MAX_PDF_PREVIEW_BYTES
  ) {
    return { ok: false, reason: "PDF preview is invalid." };
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes.at(-2) !== 0xff ||
    bytes.at(-1) !== 0xd9
  ) {
    return { ok: false, reason: "PDF preview is invalid." };
  }
  const dimensions = jpegDimensions(bytes);
  if (
    !dimensions ||
    dimensions.width !== input.expectedWidth ||
    dimensions.height !== input.expectedHeight ||
    Math.max(dimensions.width, dimensions.height) > MAX_PDF_PREVIEW_EDGE_PX
  ) {
    return { ok: false, reason: "PDF preview dimensions do not match." };
  }
  return {
    ok: true,
    byteSize: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

async function validateFloorAssetUploadWithFallback(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  storagePath: string;
  plan: AccountPlan;
}): Promise<{
  actualUpload: Awaited<ReturnType<typeof validateUploadedWalkthroughObject>>;
  storagePath: string;
}> {
  const first = await validateUploadedWalkthroughObject({
    supabase: input.supabase,
    storagePath: input.storagePath,
    maxBytes: MAX_UPLOAD_BYTES,
    plan: input.plan,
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
