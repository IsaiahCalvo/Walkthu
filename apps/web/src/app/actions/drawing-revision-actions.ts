"use server";

import { EMPTY_FILE, TOO_LARGE_FILE } from "@/lib/plan-file-words";
import { MAX_UPLOAD_BYTES } from "@walkthrough/shared";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { missingRowReason } from "@/lib/db-error-reason";
import { floorAssetFormatForFile, storagePathForFloorUpload } from "@/lib/floor-assets";
import {
  MAX_PDF_PREVIEW_BYTES,
  MAX_PDF_PREVIEW_EDGE_PX,
  validatePdfPreviewUpload,
} from "@/lib/pdf-preview-upload";
import { assertWalkthroughStorageAvailable } from "@/lib/storage-quota";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { validateUploadedWalkthroughObject } from "@/lib/uploaded-object-validation";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import {
  drawingVersionsFromAssets,
  pagesInUseMessage,
  type DrawingVersion,
} from "@/lib/drawing-revisions";
import { resolveR2ReadUrl } from "@/lib/r2/r2-reads";
import { createClient } from "@/utils/supabase/server";
import { isRevisionConflictCode } from "@/lib/postgres-conflict";

// Drawing revisions (KAL-600), after Survey's "Upload as new version": a new
// file for a drawing the walkthrough already has. The old file stays and can
// still be opened. Nodes and annotations stay on their page numbers.

const BUCKET = "walkthrough-assets";
const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const FAILED = "Couldn’t upload the new version. Try again.";

export type StartDrawingRevisionInput = {
  walkthroughId: string;
  floorId: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  preview?: { fileSize: number; fileType: string; width: number; height: number };
};

export type StartDrawingRevisionResult =
  | {
      ok: true;
      assetId: string;
      uploadUrl: string;
      previewUpload?: { uploadUrl: string };
    }
  | { ok: false; reason: string };

export type DrawingRevisionStepResult =
  | { ok: true; version: number }
  | { ok: false; reason: string };

type RevisionRef = { walkthroughId: string; floorId: string; assetId: string };

/** Safe file name for the storage path; the real name is kept on the row. */
function storageFileName(format: string) {
  return format === "pdf" ? "drawing.pdf" : format === "jpeg" ? "drawing.jpg" : `drawing.${format}`;
}

export async function startDrawingRevisionAction(
  input: StartDrawingRevisionInput,
): Promise<StartDrawingRevisionResult> {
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

  let format: string;
  try {
    format = floorAssetFormatForFile({ name: input.fileName, type: input.fileType } as File);
  } catch {
    return { ok: false, reason: "That file type isn’t supported. Use a PDF, PNG or JPG." };
  }
  if (format === "heic") {
    return { ok: false, reason: "HEIC can’t be a new version. Use a PDF, PNG or JPG." };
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

  const { data: floor, error: floorError } = await supabase
    .from("floors")
    .select("id,active_asset_id")
    .eq("id", input.floorId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!floor?.active_asset_id) return { ok: false, reason: missingRowReason(floorError, "Drawing not found.", "Couldn’t check the drawing. Try again.") };

  const quota = await assertWalkthroughStorageAvailable({
    supabase,
    plan: user.accountPlan,
    billingPlanId: user.billingPlanId,
    additionalBytes: input.fileSize + (preview?.fileSize ?? 0),
  });
  if (!quota.ok) return { ok: false, reason: quota.reason };

  // The version in the path is only a label; the database numbers the row.
  const { data: latest } = await supabase
    .from("floor_assets")
    .select("version")
    .eq("floor_id", input.floorId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  const version = Math.max(1, Number(latest?.version ?? 0) + 1);
  const assetId = randomUUID();
  const previewAssetId = preview ? randomUUID() : null;
  const storagePath = storagePathForFloorUpload({
    ownerId: user.id,
    walkthroughId: access.walkthroughId,
    assetId,
    kind: "source",
    version,
    file: { name: storageFileName(format), type: input.fileType } as File,
  });
  const previewStoragePath = previewAssetId
    ? storagePathForFloorUpload({
        ownerId: user.id,
        walkthroughId: access.walkthroughId,
        assetId: previewAssetId,
        kind: "raster",
        version,
        file: { name: "first-page.jpg", type: "image/jpeg" } as File,
      })
    : null;

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return { ok: false, reason: FAILED };
  }
  const { data: created, error: createError } = await admin.rpc(
    "create_drawing_revision_upload",
    {
      p_walkthrough_id: access.walkthroughId,
      p_floor_id: input.floorId,
      p_asset_id: assetId,
      p_actor_id: user.id,
      p_format: format,
      p_storage_path: storagePath,
      p_original_filename: input.fileName.slice(0, 255) || storageFileName(format),
      p_preview_asset_id: previewAssetId,
      p_preview_storage_path: previewStoragePath,
      p_preview_width: preview?.width ?? null,
      p_preview_height: preview?.height ?? null,
    },
  );
  if (createError || !created) {
    return {
      ok: false,
      reason:
        createError?.code === "55000"
          ? "Another new version of this drawing is still uploading. Try again in a minute."
          : FAILED,
    };
  }
  const removed = (created as { removed?: unknown }).removed;
  if (Array.isArray(removed) && removed.length) {
    await admin.storage.from(BUCKET).remove(removed as string[]).catch(() => undefined);
  }

  const ref = { walkthroughId: access.walkthroughId, floorId: input.floorId, assetId };
  const bucket = supabase.storage.from(BUCKET);
  const signed = await bucket.createSignedUploadUrl(storagePath);
  const signedPreview = previewStoragePath
    ? await bucket.createSignedUploadUrl(previewStoragePath)
    : null;
  if (
    signed.error ||
    !signed.data ||
    (signed.data.path && signed.data.path !== storagePath) ||
    (previewStoragePath &&
      (!signedPreview?.data ||
        signedPreview.error ||
        (signedPreview.data.path && signedPreview.data.path !== previewStoragePath)))
  ) {
    await cancelRevision(admin, user.id, ref);
    return { ok: false, reason: FAILED };
  }

  return {
    ok: true,
    assetId,
    uploadUrl: signed.data.signedUrl,
    previewUpload: signedPreview?.data ? { uploadUrl: signedPreview.data.signedUrl } : undefined,
  };
}

async function cancelRevision(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  userId: string,
  ref: RevisionRef,
) {
  const { data: paths } = await admin.rpc("cancel_drawing_revision_upload", {
    p_walkthrough_id: ref.walkthroughId,
    p_floor_id: ref.floorId,
    p_asset_id: ref.assetId,
    p_actor_id: userId,
  });
  if (Array.isArray(paths) && paths.length) {
    await admin.storage.from(BUCKET).remove(paths as string[]).catch(() => undefined);
  }
}

export async function finishDrawingRevisionAction(
  input: RevisionRef & { pageCount: number },
): Promise<DrawingRevisionStepResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };
  if (!Number.isSafeInteger(input.pageCount) || input.pageCount < 1 || input.pageCount > 1_000_000) {
    return { ok: false, reason: "Couldn’t read the new file’s pages." };
  }
  const ref = { walkthroughId: access.walkthroughId, floorId: input.floorId, assetId: input.assetId };
  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try {
    admin = createSupabaseAdminClient();
  } catch {
    return { ok: false, reason: FAILED };
  }
  const fail = async (reason: string): Promise<DrawingRevisionStepResult> => {
    await cancelRevision(admin, user.id, ref);
    return { ok: false, reason };
  };

  const { data: source, error: sourceError } = await supabase
    .from("floor_assets")
    .select("id,storage_path,format,owner_id")
    .eq("id", input.assetId)
    .eq("floor_id", input.floorId)
    .eq("walkthrough_id", access.walkthroughId)
    .eq("kind", "source")
    .is("deleted_at", null)
    .maybeSingle();
  if (!source || source.owner_id !== user.id) return { ok: false, reason: missingRowReason(sourceError, "Upload not found.", "Couldn’t check the upload. Try again.") };

  const upload = await validateUploadedWalkthroughObject({
    supabase,
    storagePath: source.storage_path as string,
    maxBytes: MAX_UPLOAD_BYTES,
    plan: user.accountPlan,
    billingPlanId: user.billingPlanId,
    rejectSvg: true,
    allowedMimeTypes: ALLOWED_MIME,
  });
  if (!upload.ok) return fail(upload.reason);
  if (source.format !== "pdf" && input.pageCount !== 1) {
    return fail("Couldn’t read the new file’s pages.");
  }

  if (source.format === "pdf") {
    const { data: preview } = await supabase
      .from("floor_assets")
      .select("id,storage_path,width,height")
      .eq("source_asset_id", input.assetId)
      .eq("kind", "raster")
      .eq("format", "jpeg")
      .eq("original_filename", "first-page.jpg")
      .is("deleted_at", null)
      .maybeSingle();
    if (!preview) return fail("Could not verify the PDF preview.");
    const { data: versions, error: versionError } = await admin.rpc(
      "get_pdf_first_page_preview_storage_version_token",
      { p_storage_path: preview.storage_path },
    );
    const token = (versions as Array<{ storage_version_token?: string }> | null)?.[0]
      ?.storage_version_token;
    if (versionError || !token || !/^[0-9a-f]{64}$/.test(token)) {
      return fail("Could not verify the PDF preview.");
    }
    const checked = await validatePdfPreviewUpload({
      supabase,
      storagePath: preview.storage_path as string,
      expectedWidth: preview.width as number,
      expectedHeight: preview.height as number,
      cacheNonce: token,
    });
    if (!checked.ok) return fail(checked.reason);
    const { data: attested, error: attestError } = await admin.rpc(
      "attest_pdf_first_page_preview_version",
      {
        p_preview_asset_id: preview.id,
        p_source_asset_id: input.assetId,
        p_storage_path: preview.storage_path,
        p_width: preview.width,
        p_height: preview.height,
        p_byte_size: checked.byteSize,
        p_sha256: checked.sha256,
        p_storage_version_token: token,
      },
    );
    if (attestError || attested !== true) return fail("Could not verify the PDF preview.");
  }

  const { data, error } = await admin.rpc("finalize_drawing_revision", {
    p_walkthrough_id: access.walkthroughId,
    p_floor_id: input.floorId,
    p_asset_id: input.assetId,
    p_actor_id: user.id,
    p_page_count: input.pageCount,
  });
  if (error || !data) {
    return fail(
      isRevisionConflictCode(error?.code)
        ? "Someone changed this drawing while you uploaded. Try again."
        : FAILED,
    );
  }
  const result = data as { status?: string; version?: number; pages?: number[] };
  if (result.status === "pages_in_use") {
    return fail(pagesInUseMessage(input.pageCount, result.pages ?? []));
  }
  if (result.status !== "finalized") return fail(FAILED);

  revalidatePath("/");
  revalidatePath(`/walkthroughs/${access.walkthroughId}`);
  return { ok: true, version: Number(result.version) || 1 };
}

export async function cancelDrawingRevisionAction(
  input: RevisionRef,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };
  try {
    await cancelRevision(createSupabaseAdminClient(), user.id, {
      walkthroughId: access.walkthroughId,
      floorId: input.floorId,
      assetId: input.assetId,
    });
  } catch {
    return { ok: false, reason: FAILED };
  }
  return { ok: true };
}

export async function listDrawingVersionsAction(input: {
  walkthroughId: string;
  floorId: string;
}): Promise<{ ok: true; versions: DrawingVersion[] } | { ok: false; reason: string }> {
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "read",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };
  const { data: floor, error: floorError } = await supabase
    .from("floors")
    .select("active_asset_id")
    .eq("id", input.floorId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!floor?.active_asset_id) return { ok: false, reason: missingRowReason(floorError, "Drawing not found.", "Couldn’t check the drawing. Try again.") };
  const { data: assets, error } = await supabase
    .from("floor_assets")
    .select("id,version,format,original_filename,created_at")
    .eq("floor_id", input.floorId)
    .eq("walkthrough_id", access.walkthroughId)
    .eq("kind", "source")
    .is("deleted_at", null);
  if (error) return { ok: false, reason: "Couldn’t load the versions." };
  return {
    ok: true,
    versions: drawingVersionsFromAssets(
      (assets ?? []) as Parameters<typeof drawingVersionsFromAssets>[0],
      floor.active_asset_id as string,
    ),
  };
}

/** A short-lived link to one version's file, opened read-only in a new tab. */
export async function openDrawingVersionAction(input: {
  walkthroughId: string;
  floorId: string;
  assetId: string;
}): Promise<{ ok: true; url: string } | { ok: false; reason: string }> {
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "read",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };
  const { data: asset, error: assetError } = await supabase
    .from("floor_assets")
    .select("storage_path,original_filename")
    .eq("id", input.assetId)
    .eq("floor_id", input.floorId)
    .eq("walkthrough_id", access.walkthroughId)
    .eq("kind", "source")
    .is("deleted_at", null)
    .maybeSingle();
  if (!asset) return { ok: false, reason: missingRowReason(assetError, "Version not found.", "Couldn’t open this version. Try again.") };
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(asset.storage_path as string, 600);
  if (error || !data?.signedUrl) return { ok: false, reason: "Couldn’t open this version." };
  const r2Url = await resolveR2ReadUrl(asset.storage_path as string, 600).catch(
    () => null,
  );
  return { ok: true, url: r2Url ?? data.signedUrl };
}
