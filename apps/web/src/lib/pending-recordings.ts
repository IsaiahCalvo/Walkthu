"use client";

import {
  endWalkthroughRecordingAction,
  saveOfflineRecordingAction,
} from "@/app/actions/audio-actions";
import { uploadWalkthroughRecording } from "@/lib/walkthrough-audio";
import { announcePendingRecordingUploaded } from "@/lib/pending-recording-events";

/**
 * Walkthrough recordings kept on this device until they upload (KAL-684).
 *
 * Intended UX: pressing Stop with no connection (or while the server is
 * failing) never throws the audio away. The recording waits here, in
 * IndexedDB, and uploads by itself when the app is back online or the
 * walkthrough is opened again. The Audio tab lists what is waiting. A
 * recording the server refuses for good (it was deleted, it is too large)
 * stays here too, with the reason, and can be saved to the device as a file:
 * nothing is ever dropped without the user's say.
 *
 * Order on retry: end the recording's row if Stop could not (with the time
 * Stop was pressed), then upload, then forget the local copy.
 */

export type PendingRecording = {
  recordingId: string;
  walkthroughId: string;
  blob: Blob;
  mimeType: string;
  /** When the recording started, as the viewer saw it. */
  startedAt: string | null;
  /** When Stop was pressed. */
  endedAt: string;
  /** Stop could not end the row on the server; end it before uploading. */
  needsEnd: boolean;
  /**
   * Start could not reach the server, so the take has no row yet (#571).
   * Add it, already ended, before uploading.
   */
  create?: { pausedDurationMs: number } | null;
  /**
   * The paused time the device counted, sent with the end (#571), so a pause
   * the server never heard still counts.
   */
  pausedDurationMs?: number | null;
  /**
   * The take's span on the device, Start to Stop, sent with the end when
   * Start was slow to answer, so the length starts at the press.
   */
  spanMs?: number | null;
  durationMs: number | null;
  savedAt: number;
  /** Set when the server refused it for good; it then waits for the user. */
  refusedReason?: string | null;
};

type StoredRecording = Omit<PendingRecording, "blob"> & { bytes: ArrayBuffer };

export type UploadedPendingRecording = {
  recordingId: string;
  walkthroughId: string;
  storagePath: string;
  startedAt: string | null;
  endedAt: string;
  durationMs: number;
};

export type PendingRecordingsEnv = {
  /** Injected in tests; defaults to the browser's IndexedDB. */
  indexedDb?: IDBFactory | null;
  endRecording?: typeof endWalkthroughRecordingAction;
  createRecording?: typeof saveOfflineRecordingAction;
  upload?: typeof uploadWalkthroughRecording;
};

export const PENDING_RECORDINGS_DB_NAME = "walkthru-pending-recordings";
const DB_VERSION = 1;
const STORE = "recordings";

const dbPromises = new WeakMap<IDBFactory, Promise<IDBDatabase | null>>();

function resolveFactory(env?: PendingRecordingsEnv): IDBFactory | null {
  if (env && "indexedDb" in env) return env.indexedDb ?? null;
  try {
    return typeof indexedDB === "undefined" ? null : indexedDB;
  } catch {
    return null;
  }
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function openDb(env?: PendingRecordingsEnv): Promise<IDBDatabase | null> {
  const factory = resolveFactory(env);
  if (!factory) return Promise.resolve(null);
  const known = dbPromises.get(factory);
  if (known) return known;
  const promise = new Promise<IDBDatabase | null>((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(PENDING_RECORDINGS_DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "recordingId" });
        store.createIndex("walkthroughId", "walkthroughId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  dbPromises.set(factory, promise);
  return promise;
}

async function withStore<T>(
  env: PendingRecordingsEnv | undefined,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb(env);
  if (!db) throw new Error("This device can't keep recordings.");
  const tx = db.transaction(STORE, mode);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  const result = await requestResult(run(tx.objectStore(STORE)));
  await done;
  return result;
}

/** Asks the open viewer to try the kept recordings again now. */
export const PENDING_RECORDINGS_RETRY_EVENT = "walkthrough:retry-pending-recordings";

export function requestPendingRecordingsRetry() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PENDING_RECORDINGS_RETRY_EVENT));
  }
}

// ---- Who is listening (the Audio tab) ----

const listeners = new Set<() => void>();
let version = 0;

function changed() {
  version += 1;
  for (const listener of listeners) listener();
}

export function subscribePendingRecordings(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Changes whenever the kept recordings change, for useSyncExternalStore. */
export function pendingRecordingsVersion(): number {
  return version;
}

// ---- Keeping and reading ----

/** Keeps a recording on this device. Resolves false if the device can't. */
export async function keepPendingRecording(
  record: Omit<PendingRecording, "savedAt"> & { savedAt?: number },
  env?: PendingRecordingsEnv,
): Promise<boolean> {
  try {
    // Stored as plain bytes: every browser's IndexedDB keeps an ArrayBuffer,
    // where some older ones (Safari) failed to keep a Blob.
    const { blob, ...rest } = record;
    const bytes = await blob.arrayBuffer();
    // A take only grows. A shorter copy under the same id is another
    // screen's or an earlier snapshot, and must not replace the longer one
    // (#597): keep what is there.
    const existing = await withStore(env, "readonly", (store) =>
      store.get(record.recordingId) as IDBRequest<StoredRecording | undefined>,
    ).catch(() => undefined);
    if (existing && existing.bytes.byteLength > bytes.byteLength) return true;
    const stored: StoredRecording = {
      refusedReason: null,
      ...rest,
      bytes,
      savedAt: record.savedAt ?? Date.now(),
    };
    await withStore(env, "readwrite", (store) => store.put(stored));
    changed();
    return true;
  } catch {
    return false;
  }
}

export async function listPendingRecordings(
  walkthroughId: string,
  env?: PendingRecordingsEnv,
): Promise<PendingRecording[]> {
  try {
    const rows = await withStore(env, "readonly", (store) =>
      store.index("walkthroughId").getAll(walkthroughId) as IDBRequest<StoredRecording[]>,
    );
    return rows
      .map(({ bytes, ...rest }) => ({ ...rest, blob: new Blob([bytes], { type: rest.mimeType }) }))
      .sort((a, b) => a.savedAt - b.savedAt);
  } catch {
    return [];
  }
}

/** How many recordings wait on this device for one walkthrough (the sync status). */
export async function countPendingRecordings(
  walkthroughId: string,
  env?: PendingRecordingsEnv,
): Promise<number> {
  try {
    return await withStore<number>(env, "readonly", (store) =>
      store.index("walkthroughId").count(walkthroughId),
    );
  } catch {
    return 0;
  }
}

/** Forgets a kept recording (after it uploaded, or once the user saved it as a file). */
export async function dropPendingRecording(
  recordingId: string,
  env?: PendingRecordingsEnv,
): Promise<void> {
  try {
    await withStore(env, "readwrite", (store) => store.delete(recordingId));
    changed();
  } catch {
    // Nothing kept, nothing to forget.
  }
}

/**
 * Puts a refused recording back in line and tries it at once. A refusal
 * stored before a server hiccup counted as retryable (#598) can still go up.
 */
export async function retryRefusedPendingRecording(
  recordingId: string,
  env?: PendingRecordingsEnv,
): Promise<void> {
  try {
    const kept = await withStore(env, "readonly", (store) =>
      store.get(recordingId) as IDBRequest<StoredRecording | undefined>,
    );
    if (!kept) return;
    await withStore(env, "readwrite", (store) => store.put({ ...kept, refusedReason: null }));
    changed();
  } catch {
    return;
  }
  requestPendingRecordingsRetry();
}

// ---- Uploading what waits ----

const flushing = new Map<string, Promise<UploadedPendingRecording[]>>();

/**
 * Tries to upload every recording kept for one walkthrough, oldest first.
 * Stops at the first connection failure (the rest would fail the same way)
 * and leaves everything it could not upload where it is. Resolves with the
 * ones that made it, so the viewer can show them at once.
 */
export function flushPendingRecordings(
  walkthroughId: string,
  env?: PendingRecordingsEnv,
): Promise<UploadedPendingRecording[]> {
  const running = flushing.get(walkthroughId);
  if (running) return running;
  const run = flushOnce(walkthroughId, env).finally(() => {
    flushing.delete(walkthroughId);
  });
  flushing.set(walkthroughId, run);
  return run;
}

async function flushOnce(
  walkthroughId: string,
  env?: PendingRecordingsEnv,
): Promise<UploadedPendingRecording[]> {
  const endRecording = env?.endRecording ?? endWalkthroughRecordingAction;
  const upload = env?.upload ?? uploadWalkthroughRecording;
  const uploaded: UploadedPendingRecording[] = [];
  for (const kept of await listPendingRecordings(walkthroughId, env)) {
    if (kept.refusedReason) continue;
    const record = { ...kept };

    if (record.create) {
      const createRecording = env?.createRecording ?? saveOfflineRecordingAction;
      const created = await createRecording({
        walkthroughId: record.walkthroughId,
        recordingId: record.recordingId,
        startedAt: record.startedAt ?? record.endedAt,
        endedAt: record.endedAt,
        pausedDurationMs: record.create.pausedDurationMs,
      }).catch(() => null);
      if (!created) break;
      if (!created.ok) {
        await keepPendingRecording({ ...record, refusedReason: created.reason }, env);
        continue;
      }
      record.create = null;
      record.needsEnd = false;
      record.durationMs = created.durationMs;
      await keepPendingRecording(record, env);
    }

    if (record.needsEnd) {
      const ended = await endRecording({
        recordingId: record.recordingId,
        endedAt: record.endedAt,
        ...(record.pausedDurationMs ? { pausedDurationMs: record.pausedDurationMs } : {}),
        ...(record.spanMs ? { spanMs: record.spanMs } : {}),
      }).catch(() => null);
      if (!ended) break;
      if (!ended.ok) {
        await keepPendingRecording({ ...record, refusedReason: ended.reason }, env);
        continue;
      }
      record.needsEnd = false;
      record.durationMs = ended.durationMs;
      await keepPendingRecording(record, env);
    }

    const result = await upload({
      recordingId: record.recordingId,
      blob: record.blob,
      mimeType: record.mimeType,
    });
    if (!result.ok) {
      if (result.retryable) break;
      await keepPendingRecording({ ...record, refusedReason: result.reason }, env);
      continue;
    }
    await dropPendingRecording(record.recordingId, env);
    announcePendingRecordingUploaded(record.recordingId);
    uploaded.push({
      recordingId: record.recordingId,
      walkthroughId: record.walkthroughId,
      storagePath: result.storagePath,
      startedAt: record.startedAt,
      endedAt: record.endedAt,
      durationMs: record.durationMs ?? 0,
    });
  }
  return uploaded;
}

/** File name for saving a kept recording to the device. */
export function pendingRecordingFileName(record: Pick<PendingRecording, "endedAt" | "mimeType">): string {
  const ext = record.mimeType.includes("mp4") ? "m4a" : record.mimeType.includes("ogg") ? "ogg" : "webm";
  const stamp = record.endedAt.replace(/[:.]/g, "-").replace(/Z$/, "");
  return `walkthrough-recording-${stamp}.${ext}`;
}

/** Saves a recording to the device as a file (the browser's download). */
export function saveRecordingToDevice(blob: Blob, fileName: string): boolean {
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
  } catch {
    return false;
  }
}
