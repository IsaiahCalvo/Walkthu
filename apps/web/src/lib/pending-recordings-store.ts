"use client";

import { indexKeys } from "@/lib/index-keys";
import { isSetAsideWalk } from "@/lib/set-aside-walk";

/**
 * The IndexedDB store behind the recordings outbox (pending-recordings.ts),
 * and the hold a Stop in this tab puts on its own take while it saves (#623).
 * Kept apart so the recording toggle can hold and drop its take without
 * reaching through the outbox module.
 */

export type PendingRecordingsStoreEnv = {
  /** Injected in tests; defaults to the browser's IndexedDB. */
  indexedDb?: IDBFactory | null;
};

export type StoredRecordingBytes = {
  recordingId: string;
  walkthroughId: string;
  bytes: ArrayBuffer;
};

export const PENDING_RECORDINGS_DB_NAME = "walkthru-pending-recordings";
const DB_VERSION = 1;
const STORE = "recordings";

const dbPromises = new WeakMap<IDBFactory, Promise<IDBDatabase | null>>();

function resolveFactory(env?: PendingRecordingsStoreEnv): IDBFactory | null {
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

function openDb(env?: PendingRecordingsStoreEnv): Promise<IDBDatabase | null> {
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

export async function withStore<T>(
  env: PendingRecordingsStoreEnv | undefined,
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

/** Every walkthrough that has recordings waiting on this device. */
export async function walksWithPendingRecordings(env?: PendingRecordingsStoreEnv): Promise<string[]> {
  try {
    const db = await openDb(env);
    return db ? (await indexKeys(db.transaction(STORE, "readonly").objectStore(STORE).index("walkthroughId"))).filter((id) => !isSetAsideWalk(id)) : [];
  } catch {
    return [];
  }
}

// ---- Who is listening (the Audio tab) ----

const listeners = new Set<() => void>();
let version = 0;

export function changed() {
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

// ---- A Stop that is still saving ----

// Stop keeps its take in the outbox before it talks to the server, so a
// reload during "Saving" can't lose it. While that Stop is still saving, the
// outbox in this tab leaves the take alone instead of sending it twice.
const heldByStop = new Set<string>();

/** Holds a kept take back from the outbox; call the result to let it go. */
export function holdPendingRecording(recordingId: string): () => void {
  heldByStop.add(recordingId);
  return () => {
    heldByStop.delete(recordingId);
  };
}

export function isHeldByStop(recordingId: string): boolean {
  return heldByStop.has(recordingId);
}

/**
 * Forgets a kept recording. With `ifByteLength`, only a copy of that size
 * goes, so a longer copy another screen kept under the same id stays (#597).
 */
export async function dropPendingRecordingCopy(
  recordingId: string,
  env?: PendingRecordingsStoreEnv,
  options?: { ifByteLength?: number },
): Promise<void> {
  try {
    if (options?.ifByteLength === undefined) {
      await withStore(env, "readwrite", (store) => store.delete(recordingId));
      changed();
      return;
    }
    let dropped = false;
    await withStore(env, "readwrite", (store) => {
      const request = store.get(recordingId) as IDBRequest<StoredRecordingBytes | undefined>;
      request.addEventListener("success", () => {
        if (request.result?.bytes.byteLength === options.ifByteLength) {
          store.delete(recordingId);
          dropped = true;
        }
      });
      return request;
    });
    if (dropped) changed();
  } catch {
    // Nothing kept, nothing to forget.
  }
}
