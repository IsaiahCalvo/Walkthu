"use client";

import { startTransition } from "react";
import type { NotesMediaReference } from "@walkthrough/notes-engine";
import {
  createNotesMediaUploadAction, finalizeNotesMediaUploadAction, getNotesMediaReadUrlAction,
} from "@/app/actions/notes-media-actions";
import { deleteMediaAction } from "@/app/actions/media-actions";
import type { NotesMediaKind, NotesMediaScope } from "@/lib/notes-media-access";

export type { NotesMediaScope } from "@/lib/notes-media-access";
export type NotesMediaUpload = {
  reference: NotesMediaReference;
  file: File;
  /** Discards only the asset created by this upload, before canvas insertion. */
  discard?: () => Promise<void>;
};
export type NotesMediaUploader = (file: File, signal: AbortSignal, onProgress?: (percent: number) => void) => Promise<NotesMediaUpload>;
export type NotesMediaLoader = (sourceId: string, signal: AbortSignal) => Promise<Blob | null>;
export type NotesMediaTransport = {
  loadMedia: (scope: NotesMediaScope, sourceId: string, signal: AbortSignal, readOnly: boolean) => Promise<Blob | null>;
  uploadMedia?: (scope: NotesMediaScope, file: File, signal: AbortSignal, onProgress?: (percent: number) => void) => Promise<NotesMediaUpload>;
};

export const NOTES_MEDIA_MAX_BYTES = 100 * 1024 * 1024;
export const NOTES_MEDIA_ACCEPT = "image/png,image/jpeg,image/gif,image/webp,image/avif,video/mp4,video/quicktime,video/webm,video/x-m4v,audio/mpeg,audio/mp4,audio/wav,audio/webm,audio/aac,.png,.jpg,.jpeg,.gif,.webp,.avif,.mp4,.mov,.webm,.m4v,.mp3,.m4a,.wav,.aac";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SOURCE_ID = /^walkthru-media:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif",
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", m4v: "video/x-m4v",
  mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", aac: "audio/aac", heic: "image/heic", heif: "image/heif",
};
const MIME_ALIASES: Readonly<Record<string, string>> = {
  "image/jpg": "image/jpeg", "image/pjpeg": "image/jpeg", "audio/mp3": "audio/mpeg", "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav", "audio/vnd.wave": "audio/wav", "audio/x-m4a": "audio/mp4", "video/mov": "video/quicktime",
};
const PERMITTED_MIME = new Set([...Object.values(MIME_BY_EXTENSION), "audio/webm", "audio/x-m4a"]);

export function notesMediaSourceId(sourceId: string): string | null { return SOURCE_ID.exec(sourceId)?.[1] ?? null; }
export function validNotesMediaScope(scope?: NotesMediaScope): scope is NotesMediaScope {
  return !!scope && UUID.test(scope.walkthroughId) && (scope.nodeId == null || UUID.test(scope.nodeId));
}

function normalizedMime(type: string): string {
  const mime = type.split(";")[0].trim().toLowerCase();
  return MIME_ALIASES[mime] ?? mime;
}

export function validateNotesMediaBlob(blob: Blob): Blob {
  const mime = normalizedMime(blob.type);
  if (!Number.isSafeInteger(blob.size) || blob.size <= 0 || blob.size > NOTES_MEDIA_MAX_BYTES || !PERMITTED_MIME.has(mime)) {
    throw new Error("Stored Notes media has an unsupported type or size.");
  }
  return blob.type === mime ? blob : new Blob([blob], { type: mime });
}

export function normalizeNotesMediaFile(file: File): { file: File; kind: NotesMediaKind } {
  if (!Number.isSafeInteger(file.size) || file.size <= 0) throw new Error("Choose a nonempty media file.");
  if (file.size > NOTES_MEDIA_MAX_BYTES) throw new Error("File too large (max 100 MB).");
  const extension = file.name.toLowerCase().match(/\.([^.]+)$/)?.[1] ?? "";
  const browserType = normalizedMime(file.type);
  const type = !browserType || browserType === "application/octet-stream" ? MIME_BY_EXTENSION[extension] ?? "" : browserType;
  if (type === "image/heic" || type === "image/heif" || extension === "heic" || extension === "heif") {
    throw new Error("Convert HEIC or HEIF images to JPEG or PNG before attaching them.");
  }
  if (!PERMITTED_MIME.has(type) || extension === "svg") throw new Error("Choose a supported image, video, or audio file.");
  const name = file.name.replace(/[\u0000-\u001f\u007f\\/<>]/g, "").trim().slice(0, 255);
  const safeName = !name || name === "." || name === ".." ? "attachment" : name;
  return {
    file: type === file.type && safeName === file.name ? file : new File([file], safeName, { type, lastModified: file.lastModified }),
    kind: type.startsWith("image/") ? "photo" : type.startsWith("video/") ? "video" : "audio",
  };
}

function aborted(signal: AbortSignal): void { if (signal.aborted) throw new DOMException("Upload cancelled.", "AbortError"); }
function action<T>(operation: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => { startTransition(() => { operation().then(resolve, reject); }); });
}

async function imageDimensions(file: File, signal: AbortSignal): Promise<{ width: number; height: number }> {
  aborted(signal);
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    const finish = (error?: Error) => {
      signal.removeEventListener("abort", cancel);
      image.onload = image.onerror = null;
      URL.revokeObjectURL(url);
      if (error) { image.src = ""; reject(error); }
      else resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    const cancel = () => finish(new DOMException("Upload cancelled.", "AbortError"));
    signal.addEventListener("abort", cancel, { once: true });
    image.onload = () => {
      if (signal.aborted) return cancel();
      if (![image.naturalWidth, image.naturalHeight].every(value => Number.isFinite(value) && value > 0 && value <= 100_000)) {
        finish(new Error("This image could not be opened. Choose another image."));
      } else finish();
    };
    image.onerror = () => finish(new Error("This image could not be opened. Choose another image."));
    image.src = url;
    if (signal.aborted) cancel();
  });
}

class UploadHttpError extends Error {
  constructor(readonly status: number) { super("Upload failed. Check your connection and try again."); }
}

function putMedia(url: string, file: File, signal: AbortSignal, onProgress?: (percent: number) => void): Promise<void> {
  aborted(signal);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", cancel);
      xhr.onload = xhr.onerror = xhr.ontimeout = xhr.onabort = null;
      xhr.upload.onprogress = null;
      if (error) reject(error); else resolve();
    };
    const cancel = () => { xhr.abort(); finish(new DOMException("Upload cancelled.", "AbortError")); };
    xhr.open("PUT", url, true);
    xhr.timeout = 5 * 60 * 1000;
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = event => {
      if (event.lengthComputable && !signal.aborted) onProgress?.(Math.min(99, Math.round(event.loaded / event.total * 100)));
    };
    xhr.onload = () => finish(xhr.status >= 200 && xhr.status < 300 ? undefined : new UploadHttpError(xhr.status));
    xhr.onerror = () => finish(new Error("Upload failed. Check your connection and try again."));
    xhr.ontimeout = () => finish(new Error("Upload timed out. Try again."));
    xhr.onabort = () => finish(new DOMException("Upload cancelled.", "AbortError"));
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
    else {
      try { xhr.send(file); } catch { finish(new Error("Upload failed. Check your connection and try again.")); }
    }
  });
}

export async function uploadNotesMedia(scope: NotesMediaScope, originalFile: File, signal: AbortSignal, onProgress?: (percent: number) => void): Promise<NotesMediaUpload> {
  if (!validNotesMediaScope(scope)) throw new Error("Open an editable note before attaching media.");
  const { file, kind } = normalizeNotesMediaFile(originalFile);
  aborted(signal);
  const dimensions = kind === "photo" ? await imageDimensions(file, signal) : {};
  for (let attempt = 0; attempt < 2; attempt++) {
    aborted(signal);
    const prepared = await action(() => createNotesMediaUploadAction({ scope, kind, fileName: file.name, fileSize: file.size, fileType: file.type }));
    if (!prepared.ok) throw new Error(prepared.reason);
    if (!UUID.test(prepared.mediaAssetId) || prepared.ref !== `walkthru-media:${prepared.mediaAssetId}`) throw new Error("Could not prepare Notes media.");
    let discarded = false;
    const discard = async () => {
      if (discarded) return;
      discarded = true;
      await action(() => deleteMediaAction({ mediaAssetId: prepared.mediaAssetId })).catch(() => undefined);
    };
    try {
      aborted(signal);
      await putMedia(prepared.uploadUrl, file, signal, onProgress);
      aborted(signal);
      const finalized = await action(() => finalizeNotesMediaUploadAction({ scope, mediaAssetId: prepared.mediaAssetId, kind }));
      aborted(signal);
      if (!finalized.ok) throw new Error(finalized.reason);
      if (finalized.mediaAssetId !== prepared.mediaAssetId || finalized.ref !== prepared.ref) throw new Error("Could not verify the uploaded Notes media.");
      onProgress?.(100);
      return { reference: { sourceId: finalized.ref, name: file.name, type: file.type, size: file.size, ...dimensions }, file, discard };
    } catch (error) {
      await discard();
      if (!signal.aborted && attempt === 0 && error instanceof UploadHttpError && error.status === 403) continue;
      throw error;
    }
  }
  throw new Error("Upload failed. Try again.");
}

export async function fetchNotesMedia(url: string, signal: AbortSignal): Promise<{ blob: Blob | null; forbidden: boolean }> {
  if (signal.aborted) return { blob: null, forbidden: false };
  if (!/^https?:\/\//i.test(url)) return { blob: null, forbidden: false };
  const response = await fetch(url, { signal, credentials: "omit", redirect: "error" });
  if (response.status === 403) return { blob: null, forbidden: true };
  if (!response.ok) throw new Error("Could not load Notes media. Try again.");
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > NOTES_MEDIA_MAX_BYTES) throw new Error("Stored Notes media is too large.");
  const blob = validateNotesMediaBlob(await response.blob());
  return { blob: signal.aborted ? null : blob, forbidden: false };
}

export async function loadPrivateNotesMedia(scope: NotesMediaScope, sourceId: string, signal: AbortSignal): Promise<Blob | null> {
  if (!validNotesMediaScope(scope) || !notesMediaSourceId(sourceId) || signal.aborted) return null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await action(() => getNotesMediaReadUrlAction({ scope, ref: sourceId }));
    if (signal.aborted || !result.ok) return null;
    const loaded = await fetchNotesMedia(result.signedReadUrl, signal);
    if (loaded.blob || !loaded.forbidden) return loaded.blob;
  }
  return null;
}
