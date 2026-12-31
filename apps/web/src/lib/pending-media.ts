"use client";

import { indexKeys } from "@/lib/index-keys";
import { isSetAsideWalk } from "@/lib/set-aside-walk";
import { announceLocalRowAdded } from "@/lib/local-rows";
import { createTabLine } from "@/lib/other-tabs";

/**
 * Photos and videos added with no connection: to a Node (KAL-688), or to
 * the whole walkthrough in the right-rail Media tab (KAL-696).
 *
 * Intended UX: a photo picked while offline shows in the Node at once, marked
 * "Waiting to upload", and uploads by itself when the connection is back,
 * even after a reload. The file waits here, in IndexedDB, as plain bytes
 * (some Safari versions failed to keep a Blob). Remove takes it off the
 * device before it is sent. A file the server refuses is dropped from here
 * and shown as failed, with Retry while the page stays open.
 *
 * Audio put on a Node waits here too, recorded or picked (KAL-1017).
 */

export type PendingMedia = {
  localId: string;
  walkthroughId: string;
  /** null: a file for the whole walkthrough (right-rail Media tab, KAL-696). */
  nodeId: string | null;
  kind: "photo" | "video" | "audio";
  file: File;
  savedAt: number;
  /** The server may already have this file: a try got no answer (pin-media.ts). */
  leftAssetId?: string;
  /** Audio only: how long the recording is, and when it was made. */
  durationMs?: number;
  capturedAtMs?: number;
};

type StoredMedia = Omit<PendingMedia, "file"> & {
  bytes: ArrayBuffer;
  fileName: string;
  mimeType: string;
  lastModified: number;
};

export type PendingMediaEnv = { indexedDb?: IDBFactory | null };

const DB_NAME = "walkthru-pending-media";
const DB_VERSION = 1;
const STORE = "media";

const dbPromises = new WeakMap<IDBFactory, Promise<IDBDatabase | null>>();

function resolveFactory(env?: PendingMediaEnv): IDBFactory | null {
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

function openDb(env?: PendingMediaEnv): Promise<IDBDatabase | null> {
  const factory = resolveFactory(env);
  if (!factory) return Promise.resolve(null);
  const known = dbPromises.get(factory);
  if (known) return known;
  const promise = new Promise<IDBDatabase | null>((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "localId" });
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
  env: PendingMediaEnv | undefined,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb(env);
  if (!db) throw new Error("This device can't keep photos.");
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

function toPending(row: StoredMedia): PendingMedia {
  const { bytes, fileName, mimeType, lastModified, ...rest } = row;
  return { ...rest, file: new File([bytes], fileName, { type: mimeType, lastModified }) };
}

const LOCK = "walkthru-media-going-up:";
/** Going up from this page right now. */
const goingUp = new Set<string>();

/** Going up right now, from any tab: nobody else sends or counts these. */
async function goingUpAnywhere(): Promise<ReadonlySet<string>> {
  const ids = new Set(goingUp);
  try {
    for (const { name } of (await navigator.locks.query()).held ?? []) {
      if (name?.startsWith(LOCK)) ids.add(name.slice(LOCK.length));
    }
  } catch {
    /* no locks here: this page's own are known */
  }
  return ids;
}

/** Holds a lock until `letGo`, or until the page ends. */
function holdLock(name: string): { held: Promise<void>; letGo: () => void } {
  let letGo = () => {};
  const over = new Promise<void>((resolve) => (letGo = resolve));
  const held = new Promise<void>((resolve) => {
    const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
    if (typeof locks?.request !== "function") return resolve();
    locks
      .request(name, () => {
        resolve();
        return over;
      })
      .catch(() => resolve());
  });
  return { held, letGo };
}

// A big file takes a moment to write: what is done to one file goes in turn,
// or its row is dropped first and written after.
const turns = new Map<string, Promise<unknown>>();
function inTurn<T>(localId: string, run: () => Promise<T>): Promise<T> {
  const before = turns.get(localId);
  const mine = before ? before.then(run, run) : run();
  turns.set(localId, mine);
  const over = () => {
    if (turns.get(localId) === mine) turns.delete(localId);
  };
  mine.then(over, over);
  return mine;
}

async function putRow({ file, ...rest }: Omit<PendingMedia, "savedAt"> & { savedAt?: number }, env?: PendingMediaEnv) {
  const stored: StoredMedia = {
    ...rest,
    savedAt: rest.savedAt ?? Date.now(),
    bytes: await file.arrayBuffer(),
    fileName: file.name,
    mimeType: file.type,
    lastModified: file.lastModified,
  };
  await withStore(env, "readwrite", (store) => store.put(stored));
}

/** Keeps a picked file on this device. Resolves false if the device can't. */
export async function keepPendingMedia(
  media: Omit<PendingMedia, "savedAt"> & { savedAt?: number },
  env?: PendingMediaEnv,
): Promise<boolean> {
  try {
    await inTurn(media.localId, () => putRow(media, env));
    announceLocalRowAdded();
    return true;
  } catch {
    return false;
  }
}

export async function listPendingMedia(walkthroughId: string, env?: PendingMediaEnv): Promise<PendingMedia[]> {
  try {
    const rows = await withStore<StoredMedia[]>(env, "readonly", (store) =>
      store.index("walkthroughId").getAll(walkthroughId),
    );
    const busy = await goingUpAnywhere();
    return rows
      .filter((row) => !busy.has(row.localId))
      .sort((a, b) => a.savedAt - b.savedAt)
      .map(toPending);
  } catch {
    return [];
  }
}

/** Every walkthrough that has files waiting on this device. */
export async function walksWithPendingMedia(env?: PendingMediaEnv): Promise<string[]> {
  try {
    const db = await openDb(env);
    if (!db) return [];
    const walks = (await indexKeys(db.transaction(STORE, "readonly").objectStore(STORE).index("walkthroughId"))).filter(
      (id) => !isSetAsideWalk(id),
    );
    if ((await goingUpAnywhere()).size === 0) return walks;
    const counts = await Promise.all(walks.map((id) => countPendingMedia(id, env)));
    return walks.filter((_, index) => counts[index]! > 0);
  } catch {
    return [];
  }
}

/** How many files wait on this device for one walkthrough (the sync status). */
export async function countPendingMedia(walkthroughId: string, env?: PendingMediaEnv): Promise<number> {
  try {
    const ids = await withStore<IDBValidKey[]>(env, "readonly", (store) =>
      store.index("walkthroughId").getAllKeys(walkthroughId),
    );
    const busy = ids.length > 0 ? await goingUpAnywhere() : null;
    return ids.filter((id) => !busy?.has(String(id))).length;
  } catch {
    return 0;
  }
}

/** Notes, or clears, that the server may already have a waiting file. */
export async function noteLeftAsset(localId: string, leftAssetId: string | undefined, env?: PendingMediaEnv) {
  try {
    await inTurn(localId, async () => {
      const row = await withStore<StoredMedia | undefined>(env, "readonly", (store) => store.get(localId));
      if (!row || row.leftAssetId === leftAssetId) return;
      await withStore(env, "readwrite", (store) => store.put({ ...row, leftAssetId }));
    });
  } catch {
    /* nothing kept */
  }
}

export async function dropPendingMedia(localId: string, env?: PendingMediaEnv): Promise<void> {
  try {
    await inTurn(localId, () => withStore(env, "readwrite", (store) => store.delete(localId)));
    goneLine.tell(localId);
  } catch {
    /* nothing kept */
  }
}

const goneLine = createTabLine<string>("walkthru-pending-media-gone");

/**
 * Hears the local id of each file another tab sent or removed. This one showed
 * it as "Waiting to upload" until the next reload (KAL-1048). The sent file
 * itself comes in from the server, as anyone else's does.
 */
export const hearMediaGone = (listener: (localId: string) => void) => goneLine.hear(listener);

/** A Node placed offline got its saved id: its waiting files follow it. */
export async function renamePendingMediaNode(
  walkthroughId: string,
  fromNodeId: string,
  toNodeId: string,
  env?: PendingMediaEnv,
): Promise<void> {
  try {
    // In one go: one at a time, a sender in between took the first file and
    // left the rest for its next look (KAL-1017).
    await withStore<StoredMedia[]>(env, "readwrite", (store) => {
      const all = store.index("walkthroughId").getAll(walkthroughId);
      all.addEventListener("success", () => {
        for (const row of all.result as StoredMedia[]) {
          if (row.nodeId === fromNodeId) store.put({ ...row, nodeId: toNodeId });
        }
      });
      return all;
    });
  } catch {
    /* nothing kept */
  }
}

type Settle = (how: "kept" | "done") => void;
const tracked = new Map<string, { write: (media: Omit<PendingMedia, "savedAt">) => void; settle: Settle }>();

/**
 * Files going up for the first time, by local id. Each is kept on this device
 * from the start, not when the page goes: a page that closes gets no time to
 * write a photo, and it was lost (KAL-1054, as Survey's). A lock says that it
 * is on its way. The browser lets go of the lock when the page ends, and then
 * the file counts as waiting, so the next open sends it.
 */
export const uploadsInFlight = {
  /**
   * Call the answer once it is settled: "done", the server has it; "kept", it
   * waits here. A second call for the same id writes the newer file over the
   * first: a recording grows while it is kept (keep-while-recording.ts).
   */
  track(localId: string, media: Omit<PendingMedia, "savedAt">): Settle {
    const known = tracked.get(localId);
    if (known) {
      known.write(media);
      return known.settle;
    }
    goingUp.add(localId);
    const lock = holdLock(LOCK + localId);
    let open = true;
    const write = (newest: Omit<PendingMedia, "savedAt">) =>
      void inTurn(localId, async () => {
        await lock.held;
        if (open) await putRow(newest).catch(() => undefined);
      });
    write(media);
    const free = () => {
      goingUp.delete(localId);
      lock.letGo();
    };
    const settle: Settle = (how) => {
      if (!open) return;
      open = false;
      tracked.delete(localId);
      if (how === "done") void dropPendingMedia(localId).finally(free);
      else free();
    };
    tracked.set(localId, { write, settle });
    return settle;
  },
  /** Lets go of a file that will not go up after all. */
  forget(localId: string) {
    tracked.get(localId)?.settle("done");
  },
};
