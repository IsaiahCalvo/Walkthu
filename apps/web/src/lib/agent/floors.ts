import "server-only";

import { PDFDocument } from "pdf-lib";
import { floorAssetFormatForFile, storagePathForFloorUpload } from "@/lib/floor-assets";
import { downloadStorageBlobViaR2 } from "@/lib/r2/r2-reads";
import { assertWalkthroughStorageAvailable } from "@/lib/storage-quota";
import { purgeExistingFloorUploadObjects } from "@/lib/floor-asset-object-cleanup";
import { isOwnedPackageStoragePath } from "@/lib/suite/walk-package-load";
import { jpegDimensions } from "@/lib/pdf-preview-validation";
import { MAX_PDF_PREVIEW_EDGE_PX, validatePdfPreviewUpload } from "@/lib/pdf-preview-upload";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { FILE_HEAD_BYTES, mimeMatchesBytes } from "@/lib/uploaded-object-validation";
import { AgentError, type AgentActor } from "./auth";
import { checkDatabaseError, data, writableWalk, type FloorRow } from "./data";
import { MAX_AGENT_PLAN_BYTES, MAX_AGENT_PREVIEW_BYTES, type ToolInput } from "./tools";

const bucketName = "walkthrough-assets";
const planTypes = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);

async function pdfPageCount(file: Blob) {
  const pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  return pdf.getPageCount();
}

export async function loadFloorPageCounts(actor: AgentActor, walkthroughId: string, floors: FloorRow[]) {
  const activeIds = floors.flatMap(({ active_asset_id }) => active_asset_id ? [active_asset_id] : []);
  const counts = new Map<string, number>();
  if (!activeIds.length) return counts;
  const assetsQuery = actor.db.from("floor_assets")
    .select("id,floor_id,format,storage_path").in("id", activeIds)
    .eq("walkthrough_id", walkthroughId).is("deleted_at", null);
  const ownerId = actor.credential === "shared" ? actor.userId : undefined;
  if (ownerId) assetsQuery.eq("owner_id", ownerId);
  const assets = data(await assetsQuery) ?? [];
  const activeAssetByFloor = new Map(floors.map((entry) => [entry.id, entry.active_asset_id]));
  for (const asset of assets) {
    if (activeAssetByFloor.get(asset.floor_id) !== asset.id) continue;
    if (asset.format !== "pdf") {
      counts.set(asset.floor_id, 1);
      continue;
    }
    if (ownerId && !isOwnedPackageStoragePath(asset.storage_path, ownerId, walkthroughId)) continue;
    const { data: blob } = await downloadStorageBlobViaR2({
      bucket: actor.db.storage.from(bucketName),
      storagePath: asset.storage_path,
    });
    if (!blob) throw new AgentError(503, "A floor plan could not be read.");
    const count = await pdfPageCount(blob).catch(() => null);
    if (count === null) throw new AgentError(422, "A floor plan PDF could not be opened.");
    counts.set(asset.floor_id, count);
  }
  return counts;
}

export function decodeFile(base64: string, maxBytes: number, fileName: string, mimeType: string) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) {
    throw new AgentError(400, "Provide standard padded base64 without a data URL prefix.");
  }
  const size = base64.length / 4 * 3 - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
  if (size > maxBytes) throw new AgentError(413, `This file can be at most ${maxBytes / 1024} KiB.`);
  return new File([Buffer.from(base64, "base64")], fileName, { type: mimeType });
}

export async function addFloorFromBase64(actor: AgentActor, input: ToolInput<"walkthru_add_floor">) {
  const { fileName, mimeType, base64, previewBase64, ...metadata } = input;
  const file = decodeFile(base64, MAX_AGENT_PLAN_BYTES, fileName, mimeType);
  const preview = previewBase64
    ? decodeFile(previewBase64, MAX_AGENT_PREVIEW_BYTES, "first-page.jpg", "image/jpeg")
    : undefined;
  return addFloor(actor, metadata, file, preview);
}

async function previewDimensions(file: File | undefined, format: string) {
  if (!file) return null;
  if (format !== "pdf" || file.type !== "image/jpeg") {
    throw new AgentError(400, "A first-page JPEG preview can only be sent with a PDF.");
  }
  if (file.size > MAX_AGENT_PREVIEW_BYTES) throw new AgentError(413, "The JPEG preview can be at most 300 KiB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const dimensions = jpegDimensions(bytes);
  if (!dimensions || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9 ||
      Math.max(dimensions.width, dimensions.height) > MAX_PDF_PREVIEW_EDGE_PX) {
    throw new AgentError(400, "Provide a valid first-page JPEG preview up to 1280 pixels on its longest side.");
  }
  return dimensions;
}

async function attestPreview(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  input: { assetId: string; previewId: string; path: string; width: number; height: number },
) {
  const versions = await admin.rpc("get_pdf_first_page_preview_storage_version_token", { p_storage_path: input.path });
  const token = versions.data?.[0]?.storage_version_token;
  if (versions.error || !/^[a-f0-9]{64}$/.test(token ?? "")) {
    throw new AgentError(503, "The floor plan preview could not be verified.");
  }
  const validation = await validatePdfPreviewUpload({
    supabase: admin, storagePath: input.path,
    expectedWidth: input.width, expectedHeight: input.height, cacheNonce: token,
  });
  if (!validation.ok) throw new AgentError(400, validation.reason);
  const result = await admin.rpc("attest_pdf_first_page_preview_version", {
    p_preview_asset_id: input.previewId, p_source_asset_id: input.assetId, p_storage_path: input.path,
    p_width: input.width, p_height: input.height, p_byte_size: validation.byteSize,
    p_sha256: validation.sha256, p_storage_version_token: token,
  });
  checkDatabaseError(result.error);
  if (result.data !== true) throw new AgentError(503, "The floor plan preview could not be verified.");
}

export async function addFloor(
  actor: AgentActor,
  input: Pick<ToolInput<"walkthru_add_floor">, "walkthroughId" | "name" | "levelIndex">,
  file: File,
  preview?: File,
) {
  if (!actor.canWrite) throw new AgentError(403, "This token has read access only.");
  const walk = await writableWalk(actor, input.walkthroughId);
  if (!file.name.trim() || file.name.length > 255) throw new AgentError(400, "Provide a file name of up to 255 characters.");
  if (!file.size) throw new AgentError(400, "The floor plan is empty.");
  if (file.size > MAX_AGENT_PLAN_BYTES) throw new AgentError(413, "Floor plans can be at most 10 MiB.");
  const mimeType = file.type.toLowerCase();
  if (!planTypes.has(mimeType)) throw new AgentError(415, "Upload a PDF, PNG, JPEG or WebP floor plan.");
  if (!mimeMatchesBytes(mimeType, new Uint8Array(await file.slice(0, FILE_HEAD_BYTES).arrayBuffer()))) {
    throw new AgentError(400, "The floor plan content does not match its file type.");
  }
  // Format follows the validated MIME type. The original name remains display metadata.
  const format = floorAssetFormatForFile(new File([], "plan", { type: mimeType }));
  const pageCount = format === "pdf" ? await pdfPageCount(file).catch(() => 0) : 1;
  if (pageCount < 1) throw new AgentError(400, "The floor plan PDF must open and contain at least one page.");

  const dimensions = await previewDimensions(preview, format);
  const admin = createSupabaseAdminClient();
  const quota = await assertWalkthroughStorageAvailable({
    supabase: actor.credential === "shared"
      ? { rpc: () => admin.rpc("agent_storage_usage_bytes", { p_actor_id: actor.userId }) }
      : actor.db,
    plan: actor.accountPlan,
    billingPlanId: actor.billingPlanId,
    additionalBytes: file.size + (preview?.size ?? 0),
  });
  if (!quota.ok) throw new AgentError(409, quota.reason);

  const floorId = crypto.randomUUID();
  const assetId = crypto.randomUUID();
  const storagePath = storagePathForFloorUpload({
    ownerId: actor.userId, walkthroughId: walk.id, assetId, kind: "source",
    file: new File([], `plan.${format}`, { type: mimeType }),
  });
  const previewId = dimensions ? crypto.randomUUID() : null;
  const previewPath = previewId ? storagePathForFloorUpload({
    ownerId: actor.userId, walkthroughId: walk.id, assetId: previewId, kind: "raster",
    file: new File([], "first-page.jpg", { type: "image/jpeg" }),
  }) : null;
  const ids = {
    p_walkthrough_id: walk.id, p_floor_id: floorId, p_asset_id: assetId, p_actor_id: actor.userId,
  };
  const scaffoldInput = {
    ...ids, p_floor_client_id: crypto.randomUUID(), p_asset_client_id: crypto.randomUUID(),
    p_name: input.name, p_level_index: input.levelIndex, p_storage_path: storagePath,
    p_original_filename: file.name,
  };
  const scaffold = dimensions
    ? await admin.rpc("create_existing_floor_pdf_upload_scaffold", {
      ...scaffoldInput, p_preview_asset_id: previewId, p_preview_storage_path: previewPath,
      p_preview_asset_client_id: crypto.randomUUID(), p_preview_width: dimensions.width, p_preview_height: dimensions.height,
    })
    : await admin.rpc("create_existing_floor_upload_scaffold", { ...scaffoldInput, p_format: format });
  if (format === "pdf" && !dimensions && scaffold.error?.code === "22023" &&
      scaffold.error.message.includes("first-page preview")) {
    throw new AgentError(400, "This Walkthru deployment requires a first-page JPEG preview for PDFs.");
  }
  checkDatabaseError(scaffold.error);
  if (scaffold.data !== true) throw new AgentError(503, "The floor upload could not be prepared.");

  try {
    const bucket = admin.storage.from(bucketName);
    const { error } = await bucket.upload(storagePath, file, { contentType: mimeType });
    if (error) throw new AgentError(503, "The floor plan could not be stored.");
    if (preview && previewPath && previewId && dimensions) {
      const result = await bucket.upload(previewPath, preview, { contentType: "image/jpeg" });
      if (result.error) throw new AgentError(503, "The floor plan preview could not be stored.");
      await attestPreview(admin, { assetId, previewId, path: previewPath, ...dimensions });
    }
    const finalizeInput = { ...ids, p_storage_path: storagePath };
    const finalized = dimensions
      ? await admin.rpc("finalize_existing_floor_pdf_upload_scaffold", {
        ...finalizeInput, p_preview_asset_id: previewId, p_preview_storage_path: previewPath,
      })
      : await admin.rpc("finalize_existing_floor_upload_scaffold", finalizeInput);
    checkDatabaseError(finalized.error);
    if (finalized.data !== true) throw new AgentError(503, "The floor plan could not be finalized.");
  } catch (error) {
    try {
      const rollback = await admin.rpc("rollback_existing_floor_upload", ids);
      if (rollback.error || !Array.isArray(rollback.data)) {
        console.error("[agent-floor-upload] rollback unavailable", { floorId, code: rollback.error?.code });
      } else {
        const cleanup = await purgeExistingFloorUploadObjects(admin);
        if (cleanup.failed) console.error("[agent-floor-upload] cleanup pending", { floorId, ...cleanup });
      }
    } catch (cleanupError) {
      console.error("[agent-floor-upload] cleanup failed", { floorId, cleanupError });
    }
    throw error;
  }
  return { floorId, pageCount };
}
