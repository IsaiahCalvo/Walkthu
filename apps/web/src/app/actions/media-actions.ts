"use server";

import { MAX_UPLOAD_BYTES } from "@walkthrough/shared";
import { randomUUID } from "node:crypto";
import { findActiveWalkthroughRecording } from "@/lib/active-recording";
import { requireUser } from "@/lib/auth";
import { broughtClientId } from "@/lib/suite/brought-media";
import { dbErrorReason, missingRowReason } from "@/lib/db-error-reason";
import { resolveR2ReadUrl } from "@/lib/r2/r2-reads";
import { createClient } from "@/utils/supabase/server";
import { assertWalkthroughStorageAvailable } from "@/lib/storage-quota";
import { isServerTrouble, throwOnServerTrouble } from "@/lib/server-trouble";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import {
  removeWalkthroughStorageObject,
  validateUploadedWalkthroughObject,
} from "@/lib/uploaded-object-validation";

export type CreateSignedUploadUrlForPinMediaInput = {
  nodeId: string;
  kind: "photo" | "video" | "audio";
  fileName: string;
  fileSize: number;
  fileType: string;
  /** Audio only: the clip's length, so the walk's Audio total counts it. */
  durationMs?: number;
  /** The id this file had in the job file it came with, so the app that sent it knows it again. */
  fromMediaId?: string;
};
export type CreateSignedUploadUrlForPinMediaResult =
  | {
      ok: true;
      uploadUrl: string;
      mediaAssetId: string;
      storagePath: string;
      walkthroughId?: string;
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

const SIGNED_READ_URL_TTL_SECONDS = 15 * 60;
const ALLOWED_AUDIO_MIME = new Set([
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/webm",
  "audio/x-m4a",
  "audio/aac",
]);
const ALLOWED_PHOTO_MIME = new Set([
  "image/avif",
  "image/gif",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const ALLOWED_VIDEO_MIME = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
]);

type MediaActionSupabase = Awaited<ReturnType<typeof createClient>>;

export async function createSignedUploadUrlForPinMediaAction(
  input: CreateSignedUploadUrlForPinMediaInput,
): Promise<CreateSignedUploadUrlForPinMediaResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // 1. Validate file type / kind alignment.
  if (!input.fileName || input.fileSize <= 0)
    return { ok: false, reason: "Empty or unnamed file." };
  if (input.fileSize > MAX_UPLOAD_BYTES)
    return { ok: false, reason: "File too large (the most is 50 MB)." };
  const storageQuota = await assertWalkthroughStorageAvailable({
    supabase,
    plan: user.accountPlan,
    billingPlanId: user.billingPlanId,
    additionalBytes: input.fileSize,
  });
  if (!storageQuota.ok) {
    throwOnServerTrouble(storageQuota.error);
    return { ok: false, reason: storageQuota.reason };
  }
  if (input.kind === "photo") {
    if (!input.fileType.startsWith("image/"))
      return { ok: false, reason: "Photo must be an image file." };
  } else if (input.kind === "video") {
    if (!input.fileType.startsWith("video/"))
      return { ok: false, reason: "Video must be a video file." };
  } else if (input.kind === "audio") {
    // Defensively strip any `;codecs=...` parameter — MediaRecorder emits e.g.
    // "audio/webm;codecs=opus" and clients may forward it without normalizing.
    const bareType = (input.fileType ?? "").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_AUDIO_MIME.has(bareType)) {
      return { ok: false, reason: "Audio must be an MP3, M4A, MP4, WAV or WebM file." };
    }
  } else {
    return { ok: false, reason: "Unsupported media kind." };
  }

  // 2. Resolve the node's walkthrough, then authorize against the workspace.
  const { data: node, error: nodeErr } = await supabase
    .from("nodes")
    .select("id, walkthrough_id, floor_id")
    .eq("id", input.nodeId)
    .is("deleted_at", null)
    .single();
  // A photo waiting on the device is dropped on a refusal, so a database that
  // didn't answer must fail instead (server-trouble.ts).
  throwOnServerTrouble(nodeErr);
  if (nodeErr || !node) return { ok: false, reason: "Node not found." };
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: node.walkthrough_id,
    permission: "write",
    failOnTrouble: true,
  });
  if (!access) return { ok: false, reason: "Node not found." };

  // Derive the extension from the file name, falling back to the MIME type.
  const ext =
    (input.fileName.split(".").pop() ?? "").toLowerCase() ||
    mimeToExt(input.fileType);
  if (!ext) return { ok: false, reason: "Could not determine file extension." };
  const mediaAssetId = randomUUID();
  const folder = input.kind === "audio" ? "audio" : "media";
  // Preserve the uploader prefix for audit attribution. Storage authorization
  // additionally requires this exact path to be referenced by the walkthrough.
  const storagePath = `${user.id}/walkthroughs/${node.walkthrough_id}/nodes/${node.id}/${folder}/${mediaAssetId}.${ext}`;

  // Pre-insert the row so Storage can authorize the exact referenced path.
  const activeRecording = await findActiveWalkthroughRecording(
    supabase,
    node.walkthrough_id,
  );
  const { error: insertErr } = await supabase.from("media_assets").insert({
    id: mediaAssetId,
    owner_id: user.id,
    organization_id: access.organizationId,
    walkthrough_id: node.walkthrough_id,
    floor_id: node.floor_id,
    node_id: node.id,
    kind: input.kind,
    storage_path: storagePath,
    client_id: broughtClientId(input.fromMediaId) ?? randomUUID(),
    captured_at_ms: Date.now(),
    created_during_recording_id: activeRecording?.id ?? null,
    ...(input.kind === "audio" && audioDurationMs(input.durationMs) !== null
      ? { duration_ms: audioDurationMs(input.durationMs) }
      : {}),
  });
  if (insertErr) {
    throwOnServerTrouble(insertErr);
    return { ok: false, reason: dbErrorReason(insertErr, "Couldn’t save the file. Try again.") };
  }

  // Generate the signed upload URL.
  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUploadUrl(storagePath);
  if (signErr || !signed) {
    // Roll back the row when signing fails; no upload capability was returned.
    await supabase
      .from("media_assets")
      .delete()
      .eq("id", mediaAssetId)
      .eq("walkthrough_id", access.walkthroughId);
    throwOnServerTrouble(signErr);
    return {
      ok: false,
      reason: dbErrorReason(signErr, "Couldn’t save the file. Try again."),
    };
  }

  return {
    ok: true,
    uploadUrl: signed.signedUrl,
    mediaAssetId,
    storagePath,
    walkthroughId: node.walkthrough_id,
    createdDuringRecordingId: activeRecording?.id ?? null,
    createdDuringRecordingStartedAt: activeRecording?.started_at ?? null,
  };
}

export async function createSignedUploadUrlForWalkthroughMediaAction(
  input: CreateSignedUploadUrlForWalkthroughMediaInput,
): Promise<CreateSignedUploadUrlForWalkthroughMediaResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.walkthroughId)
    return { ok: false, reason: "Missing walkthrough." };
  if (!input.fileName || input.fileSize <= 0)
    return { ok: false, reason: "Empty or unnamed file." };
  if (input.fileSize > MAX_UPLOAD_BYTES)
    return { ok: false, reason: "File too large (the most is 50 MB)." };
  const storageQuota = await assertWalkthroughStorageAvailable({
    supabase,
    plan: user.accountPlan,
    billingPlanId: user.billingPlanId,
    additionalBytes: input.fileSize,
  });
  if (!storageQuota.ok) {
    throwOnServerTrouble(storageQuota.error);
    return { ok: false, reason: storageQuota.reason };
  }
  if (input.kind === "photo") {
    if (!input.fileType.startsWith("image/"))
      return { ok: false, reason: "Photo must be an image file." };
  } else if (input.kind === "video") {
    if (!input.fileType.startsWith("video/"))
      return { ok: false, reason: "Video must be a video file." };
  } else {
    return { ok: false, reason: "Unsupported media kind." };
  }

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
    failOnTrouble: true,
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };

  const ext =
    (input.fileName.split(".").pop() ?? "").toLowerCase() ||
    mimeToExt(input.fileType);
  if (!ext) return { ok: false, reason: "Could not determine file extension." };
  const mediaAssetId = randomUUID();
  const storagePath = `${user.id}/walkthroughs/${access.walkthroughId}/global-media/${mediaAssetId}.${ext}`;
  const activeRecording = await findActiveWalkthroughRecording(
    supabase,
    access.walkthroughId,
  );

  const { error: insertErr } = await supabase.from("media_assets").insert({
    id: mediaAssetId,
    owner_id: user.id,
    organization_id: access.organizationId,
    walkthrough_id: access.walkthroughId,
    floor_id: null,
    node_id: null,
    kind: input.kind,
    storage_path: storagePath,
    client_id: randomUUID(),
    captured_at_ms: Date.now(),
    created_during_recording_id: activeRecording?.id ?? null,
  });
  if (insertErr) {
    throwOnServerTrouble(insertErr);
    return { ok: false, reason: dbErrorReason(insertErr, "Couldn’t save the file. Try again.") };
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUploadUrl(storagePath);
  if (signErr || !signed) {
    await supabase
      .from("media_assets")
      .delete()
      .eq("id", mediaAssetId)
      .eq("walkthrough_id", access.walkthroughId);
    throwOnServerTrouble(signErr);
    return {
      ok: false,
      reason: dbErrorReason(signErr, "Couldn’t save the file. Try again."),
    };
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
  if (mime === "audio/mp4" || mime === "audio/x-m4a" || mime === "audio/aac")
    return "m4a";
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

async function cleanupRejectedMediaUpload(input: {
  supabase: MediaActionSupabase;
  walkthroughId: string;
  mediaAssetId: string;
  storagePath: string;
}) {
  await removeWalkthroughStorageObject(input.supabase, input.storagePath);
  await input.supabase
    .from("media_assets")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", input.mediaAssetId)
    .eq("walkthrough_id", input.walkthroughId);
}

async function validateMediaAssetUpload(input: {
  supabase: MediaActionSupabase;
  userId: string;
  accountPlan: Parameters<typeof validateUploadedWalkthroughObject>[0]["plan"];
  billingPlanId?: Parameters<typeof validateUploadedWalkthroughObject>[0]["billingPlanId"];
  mediaAssetId: string;
  nodeId?: string | null;
  requireGlobal?: boolean;
}): Promise<
  | {
      ok: true;
      row: {
        id: string;
        kind: "photo" | "video" | "audio";
        node_id: string | null;
        storage_path: string;
        walkthrough_id: string;
      };
    }
  | { ok: false; reason: string }
> {
  let query = input.supabase
    .from("media_assets")
    .select("id, kind, node_id, storage_path, walkthrough_id")
    .eq("id", input.mediaAssetId)
    .is("deleted_at", null);

  if (input.nodeId) {
    query = query.eq("node_id", input.nodeId);
  }

  const { data: row, error } = await query.single();
  throwOnServerTrouble(error);
  if (error || !row) {
    return { ok: false, reason: "Media asset not found." };
  }
  const access = await authorizeWalkthroughAction({
    supabase: input.supabase,
    userId: input.userId,
    walkthroughId: row.walkthrough_id,
    permission: "write",
    failOnTrouble: true,
  });
  if (!access) return { ok: false, reason: "Media asset not found." };
  if (input.requireGlobal && row.node_id !== null) {
    return { ok: false, reason: "Media asset is not global media." };
  }

  const allowedMimeTypes =
    row.kind === "photo"
      ? ALLOWED_PHOTO_MIME
      : row.kind === "video"
        ? ALLOWED_VIDEO_MIME
        : ALLOWED_AUDIO_MIME;
  const validation = await validateUploadedWalkthroughObject({
    supabase: input.supabase,
    storagePath: row.storage_path,
    maxBytes: MAX_UPLOAD_BYTES,
    plan: input.accountPlan,
    billingPlanId: input.billingPlanId,
    rejectSvg: row.kind === "photo",
    allowedMimeTypes,
  });
  if (!validation.ok) {
    // Storage didn't answer, so nothing is wrong with the file: keep it.
    if (isServerTrouble({ message: validation.reason })) {
      throw new Error("The server is busy. Try again in a moment.");
    }
    await cleanupRejectedMediaUpload({
      supabase: input.supabase,
      walkthroughId: access.walkthroughId,
      mediaAssetId: input.mediaAssetId,
      storagePath: row.storage_path,
    });
    return validation;
  }

  return { ok: true, row };
}

export type AttachMediaInput = { nodeId: string; mediaAssetId: string };
export type AttachMediaResult = { ok: true; capturedAtMs: number } | { ok: false; reason: string };

export type FinalizeWalkthroughMediaInput = { mediaAssetId: string };
export type FinalizeWalkthroughMediaResult =
  { ok: true } | { ok: false; reason: string };

export async function attachMediaAction(
  input: AttachMediaInput,
): Promise<AttachMediaResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.nodeId || !input.mediaAssetId)
    return { ok: false, reason: "Missing node or asset reference." };

  const { data: node, error: nodeErr } = await supabase
    .from("nodes")
    .select("walkthrough_id")
    .eq("id", input.nodeId)
    .is("deleted_at", null)
    .single();
  // A photo waiting on the device is dropped on a refusal, so a database that
  // didn't answer must fail instead (server-trouble.ts).
  throwOnServerTrouble(nodeErr);
  if (nodeErr || !node) return { ok: false, reason: "Node not found." };

  const upload = await validateMediaAssetUpload({
    supabase,
    userId: user.id,
    accountPlan: user.accountPlan,
    billingPlanId: user.billingPlanId,
    mediaAssetId: input.mediaAssetId,
    nodeId: input.nodeId,
  });
  if (!upload.ok) return upload;
  if (upload.row.walkthrough_id !== node.walkthrough_id) {
    return { ok: false, reason: "Media asset not found." };
  }

  const capturedAtMs = Date.now();
  const { error } = await supabase
    .from("media_assets")
    .update({ captured_at_ms: capturedAtMs })
    .eq("id", input.mediaAssetId)
    .eq("node_id", input.nodeId)
    .eq("walkthrough_id", node.walkthrough_id);
  throwOnServerTrouble(error);
  if (error) return { ok: false, reason: dbErrorReason(error, "Couldn’t save the file. Try again.") };

  // Client state adds the confirmed media without remounting the viewer.
  return { ok: true, capturedAtMs };
}

export async function finalizeWalkthroughMediaAction(
  input: FinalizeWalkthroughMediaInput,
): Promise<FinalizeWalkthroughMediaResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.mediaAssetId) {
    return { ok: false, reason: "Missing media reference." };
  }

  const upload = await validateMediaAssetUpload({
    supabase,
    userId: user.id,
    accountPlan: user.accountPlan,
    billingPlanId: user.billingPlanId,
    mediaAssetId: input.mediaAssetId,
    requireGlobal: true,
  });
  if (!upload.ok) return upload;

  const { error } = await supabase
    .from("media_assets")
    .update({ captured_at_ms: Date.now() })
    .eq("id", input.mediaAssetId)
    .eq("walkthrough_id", upload.row.walkthrough_id)
    .is("deleted_at", null);
  throwOnServerTrouble(error);
  if (error) return { ok: false, reason: dbErrorReason(error, "Couldn’t save the file. Try again.") };

  return { ok: true };
}

// TipTap uploads start with an optimistic blob URL. Return a short-lived URL
// for the persisted asset without remounting the editor.

export type GetSignedReadUrlForMediaAssetInput = { mediaAssetId: string };
export type GetSignedReadUrlForMediaAssetResult =
  { ok: true; signedReadUrl: string } | { ok: false; reason: string };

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
    .select("storage_path,walkthrough_id")
    .eq("id", input.mediaAssetId)
    .is("deleted_at", null)
    .single();
  if (lookupErr || !row) {
    return { ok: false, reason: "Media asset not found." };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: row.walkthrough_id,
    permission: "read",
  });
  if (!access) return { ok: false, reason: "Media asset not found." };

  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUrl(row.storage_path, SIGNED_READ_URL_TTL_SECONDS);
  if (signErr || !signed) {
    return {
      ok: false,
      reason: dbErrorReason(signErr, "Couldn’t open the file. Try again."),
    };
  }

  // The user's own client signed the path above (the access check), so the
  // Cloudflare R2 copy may stand in for it; with none, Supabase as before.
  const r2Url = await resolveR2ReadUrl(
    row.storage_path,
    SIGNED_READ_URL_TTL_SECONDS,
  ).catch(() => null);
  return { ok: true, signedReadUrl: r2Url ?? signed.signedUrl };
}

export type DeleteMediaInput = { mediaAssetId: string };
export type DeleteMediaResult = { ok: true } | { ok: false; reason: string };

export async function deleteMediaAction(
  input: DeleteMediaInput,
): Promise<DeleteMediaResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.mediaAssetId)
    return { ok: false, reason: "Missing media reference." };

  // Resolve the canonical parent before mutating the row or Storage object.
  const { data: row, error: lookupErr } = await supabase
    .from("media_assets")
    .select("id, storage_path, walkthrough_id")
    .eq("id", input.mediaAssetId)
    .is("deleted_at", null)
    .single();
  if (lookupErr || !row) return { ok: false, reason: "Media not found." };
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: row.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Media not found." };

  // Preserve the row as an offline-replay tombstone.
  const now = new Date().toISOString();
  const { error: updateErr } = await supabase
    .from("media_assets")
    .update({ deleted_at: now })
    .eq("id", input.mediaAssetId)
    .eq("walkthrough_id", access.walkthroughId);
  if (updateErr) return { ok: false, reason: dbErrorReason(updateErr, "Couldn’t delete the file. Try again.") };

  // The file stays in Storage while the row is tombstoned so undo can bring
  // it back (restoreMediaAction).

  // Client state applies the tombstone without remounting the viewer.
  return { ok: true };
}

export type RestoreMediaResult = { ok: true } | { ok: false; reason: string };

/** Undo for deleteMediaAction / deleteAudioAction. */
export async function restoreMediaAction(input: {
  mediaAssetId: string;
}): Promise<RestoreMediaResult> {
  const user = await requireUser();
  const supabase = await createClient();
  if (!input.mediaAssetId)
    return { ok: false, reason: "Missing media reference." };

  const { data: row, error: lookupErr } = await supabase
    .from("media_assets")
    .select("id, walkthrough_id, node_id, deleted_at")
    .eq("id", input.mediaAssetId)
    .maybeSingle();
  if (lookupErr || !row) return { ok: false, reason: "Media not found." };
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: row.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Media not found." };
  if (!row.deleted_at) return { ok: true };

  if (row.node_id) {
    const { data: node, error: nodeError } = await supabase
      .from("nodes")
      .select("id")
      .eq("id", row.node_id)
      .eq("walkthrough_id", access.walkthroughId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!node) return { ok: false, reason: missingRowReason(nodeError, "The node was deleted.", "Couldn’t bring it back. Try again.") };
  }

  const { error } = await supabase
    .from("media_assets")
    .update({ deleted_at: null })
    .eq("id", input.mediaAssetId)
    .eq("walkthrough_id", access.walkthroughId);
  if (error) return { ok: false, reason: dbErrorReason(error, "Couldn’t bring the file back. Try again.") };
  return { ok: true };
}

export type AttachAudioInput = { nodeId: string; mediaAssetId: string };
export type AttachAudioResult = { ok: true } | { ok: false; reason: string };

export async function attachAudioAction(
  input: AttachAudioInput,
): Promise<AttachAudioResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.nodeId || !input.mediaAssetId)
    return { ok: false, reason: "Missing node or asset reference." };

  // Audio-specific guard: confirm the row's kind is 'audio' before attaching.
  const { data: row, error: lookupErr } = await supabase
    .from("media_assets")
    .select("id, kind, walkthrough_id")
    .eq("id", input.mediaAssetId)
    .eq("node_id", input.nodeId)
    .is("deleted_at", null)
    .single();
  if (lookupErr || !row) return { ok: false, reason: "Audio asset not found." };
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: row.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Audio asset not found." };
  if (row.kind !== "audio")
    return { ok: false, reason: "Asset is not an audio recording." };

  // Delegate to attachMediaAction for the actual update + revalidate.
  return attachMediaAction({
    nodeId: input.nodeId,
    mediaAssetId: input.mediaAssetId,
  });
}

export type DeleteAudioInput = { audioId: string };
export type DeleteAudioResult = { ok: true } | { ok: false; reason: string };

export async function deleteAudioAction(
  input: DeleteAudioInput,
): Promise<DeleteAudioResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.audioId) return { ok: false, reason: "Missing audio reference." };

  // Audio-specific guard: confirm the row's kind is 'audio' before delegating.
  const { data: row, error: lookupErr } = await supabase
    .from("media_assets")
    .select("id, kind, walkthrough_id")
    .eq("id", input.audioId)
    .is("deleted_at", null)
    .single();
  if (lookupErr || !row) return { ok: false, reason: "Audio not found." };
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: row.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Audio not found." };
  if (row.kind !== "audio")
    return { ok: false, reason: "Asset is not an audio recording." };

  // Delegate to deleteMediaAction for the soft-delete + storage remove + revalidate.
  return deleteMediaAction({ mediaAssetId: input.audioId });
}

/** A clip length the row can hold: whole ms, more than 0, at most 24 hours. */
function audioDurationMs(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const ms = Math.round(value);
  return ms > 0 && ms <= 24 * 60 * 60 * 1000 ? ms : null;
}
