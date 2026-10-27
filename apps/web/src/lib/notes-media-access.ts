import "server-only";

import { MAX_NOTES_MODEL_COUNT, NOTES_MEDIA_MAX_REFERENCES } from "@walkthrough/shared";
import type { createClient } from "@/utils/supabase/server";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { validateUploadedWalkthroughObjectRange } from "@/lib/uploaded-object-validation";

export type NotesMediaScope = { walkthroughId: string; nodeId?: string | null };
export type NotesMediaKind = "photo" | "video" | "audio";
export type NotesMediaReference = {
  ref: string;
  kind: NotesMediaKind;
  retainedOnly?: boolean;
};
export type NotesMediaAccessResult = { ok: true } | { ok: false; reason: string };
export type NotesMediaSupabase = Awaited<ReturnType<typeof createClient>>;

export const MAX_NOTES_MEDIA_BYTES = 100 * 1024 * 1024;
const MAX_NOTES_MEDIA_REFERENCES = NOTES_MEDIA_MAX_REFERENCES;
const VALIDATION_CONCURRENCY = 4;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MEDIA_REFERENCE = /^walkthru-media:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const DENIED = "Notes media was not found or is unavailable in this note.";

const MIME_EXTENSIONS: Readonly<Record<NotesMediaKind, Readonly<Record<string, string>>>> = {
  photo: {
    "image/avif": "avif", "image/gif": "gif", "image/heic": "heic",
    "image/heif": "heif", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
  },
  video: { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/x-m4v": "m4v" },
  audio: {
    "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/wav": "wav",
    "audio/webm": "webm", "audio/x-m4a": "m4a", "audio/aac": "aac",
  },
};
const MIME_TYPES: Readonly<Record<NotesMediaKind, ReadonlySet<string>>> = {
  photo: new Set(Object.keys(MIME_EXTENSIONS.photo)),
  video: new Set(Object.keys(MIME_EXTENSIONS.video)),
  audio: new Set(Object.keys(MIME_EXTENSIONS.audio)),
};
const PATH_EXTENSIONS = {
  photo: new Set(["avif", "gif", "heic", "heif", "jpg", "jpeg", "png", "webp"]),
  video: new Set(["mp4", "mov", "quicktime", "webm", "m4v", "x-m4v"]),
  audio: new Set(["mp3", "mpeg", "mp4", "m4a", "wav", "webm", "aac"]),
};

export type NotesMediaAsset = {
  id: string;
  owner_id: string;
  walkthrough_id: string;
  node_id: string | null;
  kind: NotesMediaKind;
  storage_path: string;
  deleted_at: string | null;
};

function denied(): { ok: false; reason: string } { return { ok: false, reason: DENIED }; }

export function notesMediaIdFromRef(ref: unknown): string | null {
  return typeof ref === "string" ? MEDIA_REFERENCE.exec(ref)?.[1] ?? null : null;
}

export function notesMediaRef(mediaAssetId: string): string {
  if (!UUID.test(mediaAssetId)) throw new Error("Invalid Notes media reference.");
  return `walkthru-media:${mediaAssetId}`;
}

export function isNotesMediaKind(kind: unknown): kind is NotesMediaKind {
  return kind === "photo" || kind === "video" || kind === "audio";
}

export function notesMediaUploadType(kind: unknown, fileType: unknown): { mimeType: string; extension: string } | null {
  if (!isNotesMediaKind(kind) || typeof fileType !== "string" || fileType.length > 128 || /[\u0000-\u001f\u007f]/.test(fileType)) return null;
  const mimeType = fileType.split(";")[0].trim().toLowerCase();
  const extension = MIME_EXTENSIONS[kind][mimeType];
  return extension ? { mimeType, extension } : null;
}

export async function authorizeNotesMediaScope(input: {
  supabase: NotesMediaSupabase;
  userId: string;
  scope: NotesMediaScope;
  permission: "read" | "write";
}): Promise<{ ok: true; scope: { walkthroughId: string; nodeId: string | null } } | { ok: false; reason: string }> {
  const { scope } = input;
  if (!input.userId || !scope || typeof scope !== "object" || Array.isArray(scope) ||
      typeof scope.walkthroughId !== "string" || !UUID.test(scope.walkthroughId) ||
      scope.nodeId != null && (typeof scope.nodeId !== "string" || !UUID.test(scope.nodeId))) return denied();
  const access = await authorizeWalkthroughAction({
    supabase: input.supabase, userId: input.userId, walkthroughId: scope.walkthroughId, permission: input.permission,
  });
  if (!access || access.walkthroughId !== scope.walkthroughId) return denied();
  if (scope.nodeId != null) {
    const { data: node, error } = await input.supabase.from("nodes")
      .select("id,walkthrough_id,deleted_at").eq("id", scope.nodeId)
      .eq("walkthrough_id", scope.walkthroughId).is("deleted_at", null).single();
    if (error || !node || node.id !== scope.nodeId || node.walkthrough_id !== scope.walkthroughId || node.deleted_at != null) return denied();
  }
  return { ok: true, scope: { walkthroughId: scope.walkthroughId, nodeId: scope.nodeId ?? null } };
}

function assetMatchesScope(row: NotesMediaAsset, scope: { walkthroughId: string; nodeId: string | null }): boolean {
  if (!row || !UUID.test(row.id) || !UUID.test(row.owner_id) || row.walkthrough_id !== scope.walkthroughId ||
      row.node_id !== scope.nodeId || !isNotesMediaKind(row.kind) || typeof row.storage_path !== "string") return false;
  const folder = scope.nodeId === null ? "global-media" : `nodes/${scope.nodeId}/${row.kind === "audio" ? "audio" : "media"}`;
  const prefix = `${row.owner_id}/walkthroughs/${scope.walkthroughId}/${folder}/${row.id}.`;
  return row.storage_path.startsWith(prefix) && PATH_EXTENSIONS[row.kind].has(row.storage_path.slice(prefix.length));
}

export async function findNotesMediaAsset(input: {
  supabase: NotesMediaSupabase;
  userId: string;
  scope: NotesMediaScope;
  mediaAssetId: string;
  kind?: NotesMediaKind;
  permission: "read" | "write";
}): Promise<{ ok: true; asset: NotesMediaAsset } | { ok: false; reason: string }> {
  if (typeof input.mediaAssetId !== "string" || !UUID.test(input.mediaAssetId) ||
      input.kind !== undefined && !isNotesMediaKind(input.kind)) return denied();
  const access = await authorizeNotesMediaScope(input);
  if (!access.ok) return access;
  let query = input.supabase.from("media_assets")
    .select("id,owner_id,walkthrough_id,node_id,kind,storage_path,deleted_at")
    .eq("id", input.mediaAssetId).eq("walkthrough_id", access.scope.walkthroughId).is("deleted_at", null);
  query = access.scope.nodeId === null ? query.is("node_id", null) : query.eq("node_id", access.scope.nodeId);
  const { data, error } = await query.single();
  const asset = data as NotesMediaAsset | null;
  if (error || !asset || asset.id !== input.mediaAssetId || asset.deleted_at != null ||
      !assetMatchesScope(asset, access.scope) || input.kind !== undefined && asset.kind !== input.kind) return denied();
  return { ok: true, asset };
}

export async function validateNotesMediaObject(input: {
  supabase: NotesMediaSupabase;
  asset: NotesMediaAsset;
}): Promise<NotesMediaAccessResult> {
  try {
    const result = await validateUploadedWalkthroughObjectRange({
      supabase: input.supabase, storagePath: input.asset.storage_path,
      maxBytes: MAX_NOTES_MEDIA_BYTES, allowedMimeTypes: MIME_TYPES[input.asset.kind],
    });
    return result.ok ? { ok: true } : denied();
  } catch { return denied(); }
}

/** Call after Notes write authorization and structural validation, before its RPC. */
export async function assertNotesMediaAccess(input: {
  supabase: NotesMediaSupabase;
  userId: string;
  scope: NotesMediaScope;
  references: readonly NotesMediaReference[];
}): Promise<NotesMediaAccessResult> {
  if (!Array.isArray(input.references) || input.references.length > MAX_NOTES_MODEL_COUNT) return denied();
  if (input.references.length === 0) return { ok: true };
  const references = new Map<string, { kind: NotesMediaKind; retainedOnly: boolean }>();
  for (const reference of input.references) {
    const id = notesMediaIdFromRef(reference?.ref);
    if (!id || !isNotesMediaKind(reference.kind) || reference.retainedOnly !== undefined && typeof reference.retainedOnly !== "boolean") return denied();
    const existing = references.get(id);
    if (existing && existing.kind !== reference.kind) return denied();
    references.set(id, { kind: reference.kind, retainedOnly: reference.retainedOnly === true && (!existing || existing.retainedOnly) });
    if (references.size > MAX_NOTES_MEDIA_REFERENCES) return denied();
  }
  const access = await authorizeNotesMediaScope({ ...input, permission: "write" });
  if (!access.ok) return access;
  let query = input.supabase.from("media_assets")
    .select("id,owner_id,walkthrough_id,node_id,kind,storage_path,deleted_at")
    .in("id", [...references.keys()]).eq("walkthrough_id", access.scope.walkthroughId);
  query = access.scope.nodeId === null ? query.is("node_id", null) : query.eq("node_id", access.scope.nodeId);
  const { data, error } = await query;
  if (error || !Array.isArray(data) || data.length !== references.size) return denied();
  const current: NotesMediaAsset[] = [];
  const seen = new Set<string>();
  for (const row of data as NotesMediaAsset[]) {
    const reference = references.get(row.id);
    if (!reference || seen.has(row.id) || !assetMatchesScope(row, access.scope) || row.kind !== reference.kind ||
        !reference.retainedOnly && row.deleted_at != null) return denied();
    seen.add(row.id);
    // Undo history retains scoped IDs after deliberate deletion; it must not
    // require removed storage objects or stop unrelated Notes edits.
    if (!reference.retainedOnly) current.push(row);
  }
  for (let start = 0; start < current.length; start += VALIDATION_CONCURRENCY) {
    const results = await Promise.all(current.slice(start, start + VALIDATION_CONCURRENCY)
      .map(asset => validateNotesMediaObject({ supabase: input.supabase, asset })));
    if (results.some(result => !result.ok)) return denied();
  }
  return { ok: true };
}
