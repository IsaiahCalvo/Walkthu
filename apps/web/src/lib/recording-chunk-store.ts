"use client";

import type { RecordingLevelProfile, RecordingPauseSpan } from "@walkthrough/shared";

/**
 * Audio kept on this device during offline or multi-device
 * recording. A battery that dies, a crash
 * or a closed laptop then loses at most the last second or two: the next time
 * the walkthrough opens on this device, the take is put back together and
 * handed to the upload outbox (pending-recordings.ts, KAL-684).
 *
 * MediaRecorder's timeslice chunks join into one valid file, so the take is
 * just its chunks in order. Each take also keeps its pauses and its voice
 * loudness trace, which line it up with the walk's other devices.
 */

export type ChunkTake = {
  recordingId: string;
  walkthroughId: string;
  startedAt: string | null;
  mimeType: string;
  pauseSpans: RecordingPauseSpan[];
  levelProfile: RecordingLevelProfile | null;
  /** Last write, ms since epoch. A live tab writes every second. */
  updatedAt: number;
  /**
   * Start couldn't reach the server, so the take has no row yet (#571).
   * Recovery has the outbox add the row instead of ending one (#627).
   */
  offline?: boolean;
};

type StoredChunk = { recordingId: string; seq: number; bytes: ArrayBuffer; type: string };

export type ChunkStoreEnv = { indexedDb?: IDBFactory | null };

export const RECORDING_CHUNKS_DB_NAME = "walkthru-recording-chunks";
const DB_VERSION = 1;
const TAKES = "takes";
const CHUNKS = "chunks";

/** A take written to this recently may belong to another tab still recording. */
export const LIVE_TAKE_GRACE_MS = 30_000;

const dbPromises = new WeakMap<IDBFactory, Promise<IDBDatabase | null>>();

function resolveFactory(env?: ChunkStoreEnv): IDBFactory | null {
  if (env && "indexedDb" in env) return env.indexedDb ?? null;
  try {
    return typeof indexedDB === "undefined" ? null : indexedDB;
  } catch {
    return null;
  }
}

function openDb(env?: ChunkStoreEnv): Promise<IDBDatabase | null> {
  const factory = resolveFactory(env);
  if (!factory) return Promise.resolve(null);
  const known = dbPromises.get(factory);
  if (known) return known;
  const promise = new Promise<IDBDatabase | null>((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(RECORDING_CHUNKS_DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(TAKES)) {
        const takes = db.createObjectStore(TAKES, { keyPath: "recordingId" });
        takes.createIndex("walkthroughId", "walkthroughId", { unique: false });
      }
      if (!db.objectStoreNames.contains(CHUNKS)) {
        const chunks = db.createObjectStore(CHUNKS, { keyPath: ["recordingId", "seq"] });
        chunks.createIndex("recordingId", "recordingId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  dbPromises.set(factory, promise);
  return promise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transact<T>(
  env: ChunkStoreEnv | undefined,
  stores: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => Promise<T> | T,
): Promise<T> {
  const db = await openDb(env);
  if (!db) throw new Error("This device can't keep audio.");
  const tx = db.transaction(stores, mode);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  const result = await run(tx);
  await done;
  return result;
}

/** One pass over the takes' details, without their audio. */
export async function withTakes<T>(
  mode: IDBTransactionMode,
  run: (takes: IDBObjectStore) => IDBRequest<T>,
  env?: ChunkStoreEnv,
): Promise<T> {
  return transact(env, [TAKES], mode, (tx) => requestResult(run(tx.objectStore(TAKES))));
}

/** Starts (or updates) a take's details. */
export async function saveChunkTake(take: ChunkTake, env?: ChunkStoreEnv): Promise<boolean> {
  try {
    await transact(env, [TAKES], "readwrite", (tx) => {
      tx.objectStore(TAKES).put(take);
    });
    return true;
  } catch {
    return false;
  }
}

/** Adds one chunk of audio and marks the take as just written. */
export async function appendTakeChunk(
  input: { recordingId: string; seq: number; blob: Blob },
  env?: ChunkStoreEnv,
): Promise<boolean> {
  try {
    // Read the bytes before the transaction: IndexedDB transactions close
    // when they wait on anything that isn't an IndexedDB request.
    const bytes = await input.blob.arrayBuffer();
    await transact(env, [TAKES, CHUNKS], "readwrite", async (tx) => {
      const chunk: StoredChunk = {
        recordingId: input.recordingId,
        seq: input.seq,
        bytes,
        type: input.blob.type,
      };
      tx.objectStore(CHUNKS).put(chunk);
      const takes = tx.objectStore(TAKES);
      const take = (await requestResult(takes.get(input.recordingId))) as ChunkTake | undefined;
      if (take) takes.put({ ...take, updatedAt: Date.now() });
    });
    return true;
  } catch {
    return false;
  }
}

/** Takes on this device for a walkthrough. */
export async function listChunkTakes(
  walkthroughId: string,
  env?: ChunkStoreEnv,
): Promise<ChunkTake[]> {
  try {
    return await transact(env, [TAKES], "readonly", (tx) =>
      requestResult(
        tx.objectStore(TAKES).index("walkthroughId").getAll(walkthroughId),
      ) as Promise<ChunkTake[]>,
    );
  } catch {
    return [];
  }
}

/** The take's audio so far, chunks joined in order. Null when it has none. */
export async function readTakeAudio(
  recordingId: string,
  env?: ChunkStoreEnv,
): Promise<Blob | null> {
  try {
    const chunks = await transact(env, [CHUNKS], "readonly", (tx) =>
      requestResult(
        tx.objectStore(CHUNKS).index("recordingId").getAll(recordingId),
      ) as Promise<StoredChunk[]>,
    );
    if (chunks.length === 0) return null;
    chunks.sort((a, b) => a.seq - b.seq);
    const type = chunks[0].type.split(";")[0] || "audio/webm";
    return new Blob(
      chunks.map((chunk) => chunk.bytes),
      { type },
    );
  } catch {
    return null;
  }
}

/** Forgets a take: its audio uploaded, or moved to the upload outbox. */
export async function dropChunkTake(recordingId: string, env?: ChunkStoreEnv): Promise<void> {
  try {
    await transact(env, [TAKES, CHUNKS], "readwrite", async (tx) => {
      tx.objectStore(TAKES).delete(recordingId);
      const index = tx.objectStore(CHUNKS).index("recordingId");
      const keys = await requestResult(index.getAllKeys(recordingId));
      for (const key of keys) tx.objectStore(CHUNKS).delete(key);
    });
  } catch {
    // Left for the next open; recovering a take twice is harmless.
  }
}

/**
 * Takes left behind by a tab that died: not the one this tab is recording,
 * and not written to in the last half minute (another tab of this browser
 * could still be recording it).
 */
export function abandonedTakes(
  takes: readonly ChunkTake[],
  input: { liveRecordingId: string | null; now: number },
): ChunkTake[] {
  return takes.filter(
    (take) =>
      take.recordingId !== input.liveRecordingId &&
      input.now - take.updatedAt > LIVE_TAKE_GRACE_MS,
  );
}
