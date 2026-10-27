"use client";

import type { NotesMediaScope, NotesMediaTransport } from "../notes/notes-media-context";
import {
  normalizeNotesMediaFile, notesMediaSourceId, validateNotesMediaBlob,
  type NotesMediaUpload,
} from "../notes/notes-media-client";

const DATABASE = "walkthru-notes-workspace-media-fixture-v1";
const STORE = "assets";
const WALKTHROUGHS = new Set(["notes-workspace-fixture-a", "notes-workspace-fixture-b"]);
export const NOTES_MEDIA_FIXTURE_BEHAVIOR_KEY = "walkthru-notes-workspace-media-behavior-v1";
type Behavior = "success" | "failure" | "hold" | "load-failure";
type FixtureScope = { walkthroughId: string; nodeId: string | null };
type StoredAsset = FixtureScope & { sourceId: string; blob: Blob; reference: NotesMediaUpload["reference"] };
type HeldUpload = { walkthroughId: string; release: () => void };
const heldUploads = new Set<HeldUpload>();
let database: Promise<IDBDatabase> | undefined;

/** Synthetic scopes are an explicit development override, never UUID authority. */
export function isDevelopmentNotesMediaScope(scope?: NotesMediaScope, walkthroughId?: string): scope is NotesMediaScope {
  if (process.env.NODE_ENV === "production" || !scope || !WALKTHROUGHS.has(scope.walkthroughId) || walkthroughId !== undefined && scope.walkthroughId !== walkthroughId) return false;
  return scope.nodeId == null || scope.nodeId === `${scope.walkthroughId}-pin-1` || scope.nodeId === `${scope.walkthroughId}-pin-2`;
}

function abortError() { return new DOMException("Upload cancelled.", "AbortError"); }
function checkSignal(signal: AbortSignal) { if (signal.aborted) throw abortError(); }
function behavior(): Behavior {
  try {
    const value = localStorage.getItem(NOTES_MEDIA_FIXTURE_BEHAVIOR_KEY);
    return value === "failure" || value === "hold" || value === "load-failure" ? value : "success";
  } catch { return "success"; }
}

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("Local media storage is unavailable.")); return; }
    const request = indexedDB.open(DATABASE, 1);
    let settled = false;
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "sourceId" });
    };
    request.onerror = () => { settled = true; reject(request.error ?? new Error("Could not open local media storage.")); };
    request.onblocked = () => { settled = true; reject(new Error("Local media storage is busy. Close the other fixture tab and try again.")); };
    request.onsuccess = () => {
      const db = request.result;
      if (settled) { db.close(); return; }
      db.onversionchange = () => { db.close(); database = undefined; };
      resolve(db);
    };
  }).catch(error => { database = undefined; throw error; });
  return database;
}

async function inStore<T>(mode: IDBTransactionMode, signal: AbortSignal | undefined, operation: (store: IDBObjectStore, result: (value: T) => void) => void): Promise<T> {
  if (signal) checkSignal(signal);
  const db = await openDatabase();
  if (signal) checkSignal(signal);
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    let value: T, hasValue = false, settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true; signal?.removeEventListener("abort", cancel);
      if (error) reject(error);
      else if (signal?.aborted) reject(abortError());
      else if (hasValue) resolve(value);
      else reject(new Error("Local media storage did not complete."));
    };
    const cancel = () => { try { transaction.abort(); } catch { /* The transaction may already have committed. */ } finish(abortError()); };
    transaction.oncomplete = () => finish();
    transaction.onabort = transaction.onerror = () => finish(transaction.error ?? new Error("Could not access local media storage."));
    signal?.addEventListener("abort", cancel, { once: true });
    try { operation(transaction.objectStore(STORE), result => { value = result; hasValue = true; }); }
    catch (error) { try { transaction.abort(); } catch { /* Already ended. */ } finish(error instanceof Error ? error : new Error("Could not access local media storage.")); }
    if (signal?.aborted) cancel();
  });
}

function exactScope(record: StoredAsset | undefined, scope: FixtureScope): record is StoredAsset {
  return !!record && record.walkthroughId === scope.walkthroughId && record.nodeId === scope.nodeId;
}

async function discardAsset(scope: FixtureScope, sourceId: string) {
  await inStore<void>("readwrite", undefined, (store, result) => {
    const request = store.get(sourceId);
    request.onsuccess = () => { if (exactScope(request.result, scope)) store.delete(sourceId); result(undefined); };
  });
}

function waitForRelease(walkthroughId: string, signal: AbortSignal) {
  checkSignal(signal);
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true; heldUploads.delete(held); signal.removeEventListener("abort", cancel);
      if (error) reject(error); else resolve();
    };
    const cancel = () => finish(abortError());
    const held = { walkthroughId, release: () => finish() };
    heldUploads.add(held); signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
  });
}

/** Set the behavior key to hold, then call this to complete only fixture uploads. */
export function releaseDevelopmentNotesMediaUploads(walkthroughId?: string): number {
  if (process.env.NODE_ENV === "production" || walkthroughId !== undefined && !WALKTHROUGHS.has(walkthroughId)) return 0;
  const matching = [...heldUploads].filter(held => walkthroughId === undefined || held.walkthroughId === walkthroughId);
  matching.forEach(held => held.release());
  return matching.length;
}

// Mirror the upload server's first-64-byte signatures without importing its
// server-only storage/quota dependencies into the local development harness.
function matchesMime(type: string, bytes: Uint8Array): boolean {
  const starts = (prefix: number[]) => prefix.every((value, index) => bytes[index] === value);
  const ascii = (offset: number, value: string) => [...value].every((character, index) => bytes[offset + index] === character.charCodeAt(0));
  const iso = (brands: string[]) => ascii(4, "ftyp") && brands.some(brand => new TextDecoder("ascii").decode(bytes.slice(8, 64)).includes(brand));
  if (type === "image/png") return starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (type === "image/jpeg") return starts([0xff, 0xd8, 0xff]);
  if (type === "image/gif") return ascii(0, "GIF87a") || ascii(0, "GIF89a");
  if (type === "image/webp") return ascii(0, "RIFF") && ascii(8, "WEBP");
  if (type === "image/avif") return iso(["avif", "avis"]);
  if (type === "audio/mpeg") return ascii(0, "ID3") || bytes[0] === 0xff && (bytes[1] ?? 0) >= 0xe0;
  if (type === "audio/aac") return bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xf6) === 0xf0;
  if (type === "audio/wav") return ascii(0, "RIFF") && ascii(8, "WAVE");
  if (type === "audio/webm" || type === "video/webm") return starts([0x1a, 0x45, 0xdf, 0xa3]);
  if (["audio/mp4", "audio/x-m4a", "video/mp4", "video/quicktime", "video/x-m4v"].includes(type)) return iso(["mp41", "mp42", "isom", "iso2", "M4A ", "M4V ", "qt  "]);
  return false;
}

async function verifiedBlob(blob: Blob, signal: AbortSignal): Promise<Blob> {
  checkSignal(signal);
  const validated = validateNotesMediaBlob(blob);
  const bytes = new Uint8Array(await validated.slice(0, 64).arrayBuffer());
  checkSignal(signal);
  if (!matchesMime(validated.type, bytes)) throw new Error("Uploaded file content does not match its type.");
  return validated;
}

function imageDimensions(file: File, signal: AbortSignal): Promise<{ width: number; height: number }> {
  checkSignal(signal);
  return new Promise((resolve, reject) => {
    const image = new Image(), url = URL.createObjectURL(file);
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true; signal.removeEventListener("abort", cancel);
      image.onload = image.onerror = null; URL.revokeObjectURL(url);
      if (error) { image.src = ""; reject(error); }
      else resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    const cancel = () => finish(abortError());
    signal.addEventListener("abort", cancel, { once: true });
    image.onload = () => {
      if (signal.aborted) return cancel();
      finish([image.naturalWidth, image.naturalHeight].every(value => Number.isFinite(value) && value > 0 && value <= 100_000) ? undefined : new Error("This image could not be opened. Choose another image."));
    };
    image.onerror = () => finish(new Error("This image could not be opened. Choose another image."));
    image.src = url;
    if (signal.aborted) cancel();
  });
}

/** The returned transport is bound to one synthetic walkthrough, including its two pins. */
export function createDevelopmentNotesMediaTransport(walkthroughId: string): NotesMediaTransport | undefined {
  if (!isDevelopmentNotesMediaScope({ walkthroughId })) return undefined;
  return {
    async uploadMedia(candidate, original, signal, onProgress) {
      if (!isDevelopmentNotesMediaScope(candidate, walkthroughId)) throw new Error("Open an editable fixture note before attaching media.");
      const scope = { walkthroughId, nodeId: candidate.nodeId ?? null };
      checkSignal(signal);
      const { file, kind } = normalizeNotesMediaFile(original);
      onProgress?.(0); await verifiedBlob(file, signal);
      const dimensions = kind === "photo" ? await imageDimensions(file, signal) : {};
      onProgress?.(25);
      const selectedBehavior = behavior();
      if (selectedBehavior === "failure") throw new Error("Local fixture upload failed. Try again.");
      if (selectedBehavior === "hold") await waitForRelease(walkthroughId, signal);
      checkSignal(signal);
      const sourceId = `walkthru-media:${crypto.randomUUID()}`;
      const reference = { sourceId, name: file.name, type: file.type, size: file.size, ...dimensions };
      let discarded = false;
      const discard = async () => { if (!discarded) { await discardAsset(scope, sourceId); discarded = true; } };
      try {
        await inStore<void>("readwrite", signal, (store, result) => { const request = store.add({ ...scope, sourceId, reference, blob: file } satisfies StoredAsset); request.onsuccess = () => result(undefined); });
        checkSignal(signal); onProgress?.(100); checkSignal(signal);
        return { reference, file, discard };
      } catch (error) { await discard().catch(() => undefined); throw error; }
    },
    async loadMedia(candidate, sourceId, signal) {
      if (!isDevelopmentNotesMediaScope(candidate, walkthroughId) || !notesMediaSourceId(sourceId) || signal.aborted) return null;
      if (behavior() === "load-failure") throw new Error("Local fixture media could not be loaded. Try again.");
      const scope = { walkthroughId, nodeId: candidate.nodeId ?? null };
      const record = await inStore<StoredAsset | undefined>("readonly", signal, (store, result) => { const request = store.get(sourceId); request.onsuccess = () => result(request.result); });
      if (signal.aborted || !exactScope(record, scope) || record.sourceId !== sourceId || !(record.blob instanceof Blob)) return null;
      return verifiedBlob(record.blob, signal);
    },
  };
}

/** Removes only assets owned by the named synthetic walkthrough in this fixture database. */
export async function clearDevelopmentNotesMedia(walkthroughId: string): Promise<number> {
  if (!isDevelopmentNotesMediaScope({ walkthroughId })) return 0;
  return inStore<number>("readwrite", undefined, (store, result) => {
    let removed = 0;
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) { result(removed); return; }
      const record = cursor.value as StoredAsset;
      if (record.walkthroughId === walkthroughId && isDevelopmentNotesMediaScope(record, walkthroughId)) { cursor.delete(); removed++; }
      cursor.continue();
    };
  });
}
