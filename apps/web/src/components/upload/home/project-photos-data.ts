"use client";

import { inIdChunks } from "@/lib/in-id-chunks";
import { useCallback, useEffect, useRef, useState } from "react";
import { drawablePhoto, openPicture } from "@/lib/heic-photo";
import { useReadAgainOnReturn } from "@/lib/read-again-on-return";
import { createClient } from "@/utils/supabase/client";
import {
  PHOTO_MAX_BYTES, PROJECT_PHOTOS_BUCKET, photoMimeAllowed, photoPath, shownPath, type ProjectPhoto,
} from "@/vendor/survey-home/projectPhotos/projectPhotos.js";

const COLUMNS = "id, project_id, path, marked_path, width, height, bytes, caption, uploaded_by, created_at, marked_by, marked_at";
const SIGNED_SECONDS = 3600;
const MAX_EDGE = 2560;
const JPEG_QUALITY = 0.85;

const db = () => createClient().schema("public");
const bucket = () => createClient().storage.from(PROJECT_PHOTOS_BUCKET);

const signed = new Map<string, { url: string; until: number }>();

export async function signPaths(paths: readonly (string | null)[]): Promise<void> {
  const now = Date.now();
  const need = [...new Set(paths)].filter((path): path is string => Boolean(path) && (signed.get(path!)?.until ?? 0) < now);
  for (let at = 0; at < need.length; at += 100) {
    const { data } = await bucket().createSignedUrls(need.slice(at, at + 100), SIGNED_SECONDS);
    for (const row of data ?? []) {
      if (row.signedUrl && row.path) signed.set(row.path, { url: row.signedUrl, until: now + (SIGNED_SECONDS - 300) * 1000 });
    }
  }
}

export const signedUrl = (path: string | null | undefined): string | null => signed.get(path ?? "")?.url ?? null;
export const photoUrl = (photo: ProjectPhoto): string | null => signedUrl(shownPath(photo));

/** A photo ready to send, drawn again as a JPEG at Survey's size, which also
 * leaves the place it was taken behind. */
export async function preparePhoto(file: File): Promise<{ blob: Blob; mime: string; width: number; height: number }> {
  const bitmap = await openPicture(await drawablePhoto(file));
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", JPEG_QUALITY));
    if (!blob?.size) throw new Error("empty photo");
    return { blob, mime: "image/jpeg", width, height };
  } finally {
    bitmap.close();
  }
}

export async function downloadPhoto(photo: ProjectPhoto): Promise<Blob> {
  const { data, error } = await bucket().download(shownPath(photo) ?? "");
  if (error || !data) throw error ?? new Error("no photo");
  return data;
}

type PhotoRead = { id: string; photos: ProjectPhoto[]; links: { photo_id: string; item_id: string }[] };
/** The last read of each project, by account: the tab opens on it and reads
 * again, so going to Files and back doesn't empty the page. */
const lastRead = new Map<string, PhotoRead>();

/** One project's photos and their links, from Survey's own tables and bucket
 * (projectPhotosData.js). */
export function useProjectPhotos(projectId: string, userId: string | null) {
  const keep = `${userId ?? ""}:${projectId}`;
  const [read, setRead] = useState<PhotoRead | null>(() => lastRead.get(keep) ?? null);
  useEffect(() => { if (read?.id === projectId) lastRead.set(keep, read); }, [keep, projectId, read]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [, setUrlsVersion] = useState(0);
  const live = useRef(projectId);

  useEffect(() => {
    live.current = projectId;
    const abort = new AbortController();
    void (async () => {
      try {
        const [photos, links] = await Promise.all([
          db().from("project_photos").select(COLUMNS).eq("project_id", projectId)
            .order("created_at", { ascending: false }).limit(5000).abortSignal(abort.signal),
          db().from("project_photo_links").select("photo_id, item_id").eq("project_id", projectId).limit(20000).abortSignal(abort.signal),
        ]);
        if (abort.signal.aborted) return;
        if (photos.error) throw photos.error;
        const rows = (photos.data ?? []) as ProjectPhoto[];
        setRead({ id: projectId, photos: rows, links: links.error ? [] : links.data ?? [] });
        setFailed(false);
        await signPaths(rows.map(shownPath));
        if (!abort.signal.aborted) setUrlsVersion((value) => value + 1);
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    })();
    return () => abort.abort();
  }, [projectId, attempt]);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  useReadAgainOnReturn(reload);

  /** Null when the photo is in, else the words for why it is not. */
  const add = useCallback(async (file: File): Promise<string | null> => {
    const unreadable = `“${file.name || "This photo"}” could not be read on this device. Try a JPEG or PNG.`;
    let ready: Awaited<ReturnType<typeof preparePhoto>>;
    try {
      ready = await preparePhoto(file);
    } catch {
      return unreadable;
    }
    if (!photoMimeAllowed(ready.mime)) return unreadable;
    if (ready.blob.size > PHOTO_MAX_BYTES) return `“${file.name || "This photo"}” is over 10 MB.`;
    const id = crypto.randomUUID();
    const path = photoPath(projectId, id, ready.mime);
    if (!path) return unreadable;
    const sent = await bucket().upload(path, ready.blob, { contentType: ready.mime, upsert: false });
    if (sent.error) throw sent.error;
    const { data, error } = await db().from("project_photos")
      .insert({ id, project_id: projectId, path, width: ready.width, height: ready.height, bytes: ready.blob.size })
      .select(COLUMNS).single();
    if (error) {
      await bucket().remove([path]).catch(() => {});
      throw error;
    }
    signed.set(path, { url: URL.createObjectURL(ready.blob), until: Date.now() + (SIGNED_SECONDS - 300) * 1000 });
    if (live.current === projectId) {
      setRead((now) => now && { ...now, photos: [data as ProjectPhoto, ...now.photos.filter((photo) => photo.id !== id)] });
    }
    return null;
  }, [projectId]);

  const remove = useCallback(async (photos: readonly ProjectPhoto[]) => {
    const ids = photos.map(({ id }) => id);
    const { data, error } = await inIdChunks<{ id: string }>(ids, (some) =>
      db().from("project_photos").delete().in("id", some).select("id"));
    if (error) throw error;
    const gone = new Set((data ?? []).map(({ id }) => id));
    setRead((now) => now && { ...now, photos: now.photos.filter(({ id }) => !gone.has(id)) });
    const files = photos.filter(({ id }) => gone.has(id)).flatMap(({ path, marked_path: marked }) => marked ? [path, marked] : [path]);
    if (files.length) await bucket().remove(files).catch(() => {});
    return gone.size;
  }, []);

  const mine = read?.id === projectId ? read : null;
  return { photos: mine?.photos ?? null, links: mine?.links ?? [], failed, reload, add, remove };
}
