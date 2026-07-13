"use server";

import { randomUUID } from "node:crypto";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { assertWalkthroughStorageAvailable } from "@/lib/storage-quota";
import {
  removeWalkthroughStorageObject,
  validateUploadedWalkthroughObject,
} from "@/lib/uploaded-object-validation";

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
const SIGNED_READ_URL_TTL_SECONDS = 15 * 60;
const ALLOWED_AUDIO_MIME = new Set(["audio/mpeg", "audio/mp4", "audio/wav", "audio/webm", "audio/x-m4a", "audio/aac"]);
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
  if (!input.fileName || input.fileSize <= 0) return { ok: false, reason: "Empty or unnamed file." };
  if (input.fileSize > MAX_PIN_UPLOAD_BYTES) return { ok: false, reason: "File too large (max 100 MB)." };
  const storageQuota = await assertWalkthroughStorageAvailable({
    supabase,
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
    // Keep the tombstone and let the cleanup queue reclaim any partial object.
    // A hard delete would bypass offline sync and is denied after KAL-187 enforce.
    await supabase
      .from("media_assets")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", mediaAssetId)
      .eq("owner_id", user.id);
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
  const storageQuota = await assertWalkthroughStorageAvailable({
    supabase,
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
    await supabase
      .from("media_assets")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", mediaAssetId)
      .eq("owner_id", user.id);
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

async function cleanupRejectedMediaUpload(input: {
  supabase: MediaActionSupabase;
  ownerId: string;
  mediaAssetId: string;
  storagePath: string;
}) {
  await removeWalkthroughStorageObject(input.supabase, input.storagePath);
  await input.supabase
    .from("media_assets")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", input.mediaAssetId)
    .eq("owner_id", input.ownerId);
}

async function validateMediaAssetUpload(input: {
  supabase: MediaActionSupabase;
  ownerId: string;
  accountPlan: Parameters<typeof validateUploadedWalkthroughObject>[0]["plan"];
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
    .eq("owner_id", input.ownerId)
    .is("deleted_at", null);

  if (input.nodeId) {
    query = query.eq("node_id", input.nodeId);
  }

  const { data: row, error } = await query.single();
  if (error || !row) {
    return { ok: false, reason: error?.message ?? "Media asset not found." };
  }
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
    maxBytes: MAX_PIN_UPLOAD_BYTES,
    plan: input.accountPlan,
    rejectSvg: row.kind === "photo",
    allowedMimeTypes,
  });
  if (!validation.ok) {
    await cleanupRejectedMediaUpload({
      supabase: input.supabase,
      ownerId: input.ownerId,
      mediaAssetId: input.mediaAssetId,
      storagePath: row.storage_path,
    });
    return validation;
  }

  return { ok: true, row };
}

export type AttachMediaInput = { nodeId: string; mediaAssetId: string };
export type AttachMediaResult =
  | { ok: true }
  | { ok: false; reason: string };

export type FinalizeWalkthroughMediaInput = { mediaAssetId: string };
export type FinalizeWalkthroughMediaResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function attachMediaAction(input: AttachMediaInput): Promise<AttachMediaResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!input.nodeId || !input.mediaAssetId) return { ok: false, reason: "Missing node or asset reference." };

  const { data: node, error: nodeErr } = await supabase
    .from("nodes").select("walkthrough_id").eq("id", input.nodeId).eq("owner_id", user.id).is("deleted_at", null).single();
  if (nodeErr || !node) return { ok: false, reason: nodeErr?.message ?? "Node not found." };

  const upload = await validateMediaAssetUpload({
    supabase,
    ownerId: user.id,
    accountPlan: user.accountPlan,
    mediaAssetId: input.mediaAssetId,
    nodeId: input.nodeId,
  });
  if (!upload.ok) return upload;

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
    ownerId: user.id,
    accountPlan: user.accountPlan,
    mediaAssetId: input.mediaAssetId,
    requireGlobal: true,
  });
  if (!upload.ok) return upload;

  const { error } = await supabase
    .from("media_assets")
    .update({ captured_at_ms: Date.now() })
    .eq("id", input.mediaAssetId)
    .eq("owner_id", user.id)
    .is("deleted_at", null);
  if (error) return { ok: false, reason: error.message };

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
    .createSignedUrl(row.storage_path, SIGNED_READ_URL_TTL_SECONDS);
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
