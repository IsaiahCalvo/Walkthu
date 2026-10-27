"use server";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import {
  authorizeNotesMediaScope, findNotesMediaAsset, isNotesMediaKind,
  MAX_NOTES_MEDIA_BYTES, notesMediaIdFromRef, notesMediaRef,
  notesMediaUploadType, validateNotesMediaObject,
  type NotesMediaKind, type NotesMediaScope,
} from "@/lib/notes-media-access";
import {
  attachMediaAction, createSignedUploadUrlForPinMediaAction,
  createSignedUploadUrlForWalkthroughMediaAction, finalizeWalkthroughMediaAction,
} from "@/app/actions/media-actions";

export type CreateNotesMediaUploadInput = {
  scope: NotesMediaScope;
  kind: NotesMediaKind;
  fileName: string;
  fileSize: number;
  fileType: string;
};
export type CreateNotesMediaUploadResult =
  | { ok: true; mediaAssetId: string; ref: string; uploadUrl: string }
  | { ok: false; reason: string };
export type FinalizeNotesMediaUploadInput = { scope: NotesMediaScope; mediaAssetId: string; kind: NotesMediaKind };
export type FinalizeNotesMediaUploadResult =
  | { ok: true; mediaAssetId: string; ref: string }
  | { ok: false; reason: string };
export type GetNotesMediaReadUrlInput = { scope: NotesMediaScope; ref: string; kind?: NotesMediaKind };
export type GetNotesMediaReadUrlResult = { ok: true; signedReadUrl: string } | { ok: false; reason: string };

function failed(reason: string): { ok: false; reason: string } { return { ok: false, reason }; }
function uploadFailure(reason: string) {
  return failed(/^This upload would exceed the [\d.]+ GB storage limit for your plan\.$/.test(reason)
    ? reason : "Could not prepare Notes media.");
}

function notesUploadName(fileName: string, extension: string): string | null {
  const cleaned = fileName.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!cleaned || [".", ".."].includes(cleaned)) return null;
  const separator = cleaned.lastIndexOf(".");
  const readableBase = separator > 0 ? cleaned.slice(0, separator) : cleaned;
  const base = readableBase.slice(0, 255 - extension.length - 1).trim().replace(/[.\s]+$/u, "");
  return base ? `${base}.${extension}` : null;
}

export async function createNotesMediaUploadAction(input: CreateNotesMediaUploadInput): Promise<CreateNotesMediaUploadResult> {
  const user = await requireUser();
  if (!input || typeof input.fileName !== "string" || !input.fileName.trim() || input.fileName.length > 255 ||
      /[\\/<>]/.test(input.fileName)) return failed("Choose a safely named media file.");
  if (!Number.isSafeInteger(input.fileSize) || input.fileSize <= 0) return failed("Choose a nonempty media file.");
  if (input.fileSize > MAX_NOTES_MEDIA_BYTES) return failed("File too large (max 100 MB).");
  const type = notesMediaUploadType(input.kind, input.fileType);
  if (!type) return failed("Choose a supported image, video, or audio file.");
  const uploadName = notesUploadName(input.fileName, type.extension);
  if (!uploadName) return failed("Choose a safely named media file.");
  const supabase = await createClient();
  const access = await authorizeNotesMediaScope({ supabase, userId: user.id, scope: input.scope, permission: "write" });
  if (!access.ok) return access;
  // Public share serving infers MIME from the stored extension, so replace
  // arbitrary or missing suffixes with the canonical allowed MIME suffix.
  const uploadInput = { kind: input.kind, fileName: uploadName, fileSize: input.fileSize, fileType: type.mimeType };
  const upload = access.scope.nodeId === null
    ? await createSignedUploadUrlForWalkthroughMediaAction({ walkthroughId: access.scope.walkthroughId, ...uploadInput })
    : await createSignedUploadUrlForPinMediaAction({ nodeId: access.scope.nodeId, ...uploadInput });
  if (!upload.ok) return uploadFailure(upload.reason);
  if (!notesMediaIdFromRef(`walkthru-media:${upload.mediaAssetId}`)) return failed("Could not prepare Notes media.");
  return { ok: true, mediaAssetId: upload.mediaAssetId, ref: notesMediaRef(upload.mediaAssetId), uploadUrl: upload.uploadUrl };
}

export async function finalizeNotesMediaUploadAction(input: FinalizeNotesMediaUploadInput): Promise<FinalizeNotesMediaUploadResult> {
  const user = await requireUser();
  if (!input || !isNotesMediaKind(input.kind)) return failed("Choose a supported image, video, or audio file.");
  const supabase = await createClient();
  const found = await findNotesMediaAsset({ ...input, supabase, userId: user.id, permission: "write" });
  if (!found.ok) return found;
  const finalized = found.asset.node_id === null
    ? await finalizeWalkthroughMediaAction({ mediaAssetId: found.asset.id })
    : await attachMediaAction({ nodeId: found.asset.node_id, mediaAssetId: found.asset.id });
  if (!finalized.ok) return failed("Could not verify the uploaded Notes media.");
  return { ok: true, mediaAssetId: found.asset.id, ref: notesMediaRef(found.asset.id) };
}

export async function getNotesMediaReadUrlAction(input: GetNotesMediaReadUrlInput): Promise<GetNotesMediaReadUrlResult> {
  const user = await requireUser();
  const mediaAssetId = notesMediaIdFromRef(input?.ref);
  if (!mediaAssetId) return failed("Invalid Notes media reference.");
  const supabase = await createClient();
  const found = await findNotesMediaAsset({ ...input, mediaAssetId, supabase, userId: user.id, permission: "read" });
  if (!found.ok) return found;
  const validated = await validateNotesMediaObject({ supabase, asset: found.asset });
  if (!validated.ok) return validated;
  const { data, error } = await supabase.storage.from("walkthrough-assets").createSignedUrl(found.asset.storage_path, 15 * 60);
  if (error || !data?.signedUrl) return failed("Could not load Notes media.");
  return { ok: true, signedReadUrl: data.signedUrl };
}
