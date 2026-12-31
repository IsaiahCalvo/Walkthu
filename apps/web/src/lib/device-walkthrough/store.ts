// Where a no-account PDF is kept (KAL-666): this browser's own IndexedDB.
// One record per file (name, page order, marks) and its bytes beside it.
// Every change reads the newest record first, inside one transaction, so two
// tabs on the same file never wipe each other's work.

import { removeLiveThumbnail } from "@/lib/device-cache/live-thumbnail-cache";
import { createTabLine } from "@/lib/other-tabs";
import { dropLeftBehindMarks, leftBehindMarks, takeLeftBehindMarks } from "./leaving-marks";
import { applyAnnotationMutation, mendDeviceWalkthrough, type DeviceWalkthrough } from "./model";

export const DEVICE_WALKTHROUGH_DB_NAME = "walkthru-device-files";
const DB_VERSION = 1;
const FILES = "files";
const BYTES = "bytes";
/** A no-account file stays small: the browser's storage is not a drive. */
export const DEVICE_WALKTHROUGH_MAX_BYTES = 150 * 1024 * 1024;
// Chrome turns down plain bytes over 127 MB in one value, but keeps a Blob of
// any size. Smaller files stay plain bytes: older Safari failed to keep a Blob.
const PLAIN_BYTES_MOST = 100 * 1024 * 1024;

/** The id of a file another tab of this browser added, changed or deleted. */
export const deviceFileChanges = createTabLine<string>("walkthru-device-files");

export type DeviceStoreEnv = { indexedDb?: IDBFactory | null };

function factory(env?: DeviceStoreEnv): IDBFactory | null {
  if (env && "indexedDb" in env) return env.indexedDb ?? null;
  try {
    return typeof indexedDB === "undefined" ? null : indexedDB;
  } catch {
    return null;
  }
}

const opened = new WeakMap<IDBFactory, Promise<IDBDatabase | null>>();

function open(env?: DeviceStoreEnv): Promise<IDBDatabase | null> {
  const idb = factory(env);
  if (!idb) return Promise.resolve(null);
  let promise = opened.get(idb);
  if (!promise) {
    promise = new Promise<IDBDatabase | null>((resolve) => {
      let request: IDBOpenDBRequest;
      try {
        request = idb.open(DEVICE_WALKTHROUGH_DB_NAME, DB_VERSION);
      } catch {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES, { keyPath: "id" });
        if (!db.objectStoreNames.contains(BYTES)) db.createObjectStore(BYTES);
      };
      request.onsuccess = () => {
        const db = request.result;
        // Another tab upgrading must not be blocked by this one.
        db.onversionchange = () => {
          db.close();
          opened.delete(idb);
        };
        resolve(db);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
    opened.set(idb, promise);
  }
  return promise;
}

function done(transaction: IDBTransaction): Promise<boolean> {
  return new Promise((resolve) => {
    transaction.oncomplete = () => resolve(true);
    transaction.onerror = () => resolve(false);
    transaction.onabort = () => resolve(false);
  });
}

function result<T>(request: IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(undefined);
  });
}

/** Keep a new file and its bytes. False when the browser refuses. */
export async function addDeviceWalkthrough(
  file: DeviceWalkthrough,
  bytes: ArrayBuffer,
  env?: DeviceStoreEnv,
): Promise<boolean> {
  const db = await open(env);
  if (!db) return false;
  try {
    const transaction = db.transaction([FILES, BYTES], "readwrite");
    transaction.objectStore(FILES).put(file);
    transaction.objectStore(BYTES).put(bytes.byteLength > PLAIN_BYTES_MOST ? new Blob([bytes]) : bytes, file.id);
    const kept = await done(transaction);
    if (kept) deviceFileChanges.tell(file.id);
    return kept;
  } catch {
    return false;
  }
}

/** Files kept on this device, newest change first. */
export async function listDeviceWalkthroughs(env?: DeviceStoreEnv): Promise<DeviceWalkthrough[]> {
  const db = await open(env);
  if (!db) return [];
  try {
    const files = ((await result(db.transaction(FILES, "readonly").objectStore(FILES).getAll())) ?? [])
      .flatMap((row) => mendDeviceWalkthrough(row) ?? []);
    const whole = await Promise.all(files.map(async (file) => (await putInLeftBehindMarks(file.id, env)) ?? file));
    return whole
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export async function readDeviceWalkthrough(
  id: string,
  env?: DeviceStoreEnv,
): Promise<DeviceWalkthrough | null> {
  const db = await open(env);
  if (!db) return null;
  try {
    const whole = await putInLeftBehindMarks(id, env);
    if (whole) return whole;
    const row = await result(db.transaction(FILES, "readonly").objectStore(FILES).get(id));
    return mendDeviceWalkthrough(row);
  } catch {
    return null;
  }
}

export async function readDeviceWalkthroughBytes(
  id: string,
  env?: DeviceStoreEnv,
): Promise<ArrayBuffer | null> {
  const db = await open(env);
  if (!db) return null;
  try {
    const kept = await result(db.transaction(BYTES, "readonly").objectStore(BYTES).get(id));
    const bytes = kept instanceof Blob ? await kept.arrayBuffer() : kept;
    return bytes instanceof ArrayBuffer && bytes.byteLength > 0 ? bytes : null;
  } catch {
    return null;
  }
}

/**
 * Change one file: `change` gets the newest saved record and returns the
 * next one (or the same one to save nothing) with what to hand back. Null
 * when the file is gone or the browser's storage can't be used.
 */
export async function updateDeviceWalkthrough<T>(
  id: string,
  change: (file: DeviceWalkthrough) => { file: DeviceWalkthrough; result: T },
  env?: DeviceStoreEnv,
): Promise<T | null> {
  const db = await open(env);
  if (!db) return null;
  try {
    const transaction = db.transaction(FILES, "readwrite");
    const store = transaction.objectStore(FILES);
    const finished = done(transaction);
    const current = mendDeviceWalkthrough(await result(store.get(id)));
    if (!current) {
      transaction.abort();
      await finished;
      return null;
    }
    const next = change(current);
    if (next.file !== current) store.put(next.file);
    if (!(await finished)) return null;
    if (next.file !== current) deviceFileChanges.tell(id);
    return next.result;
  } catch {
    return null;
  }
}

/** What a closed page did not get into the file (leaving-marks.ts). One already in it is refused and changes nothing. */
async function putInLeftBehindMarks(id: string, env?: DeviceStoreEnv): Promise<DeviceWalkthrough | null> {
  const waiting = leftBehindMarks(id);
  if (!waiting.length) return null;
  let putBack = () => {};
  const whole = await updateDeviceWalkthrough<DeviceWalkthrough>(
    id,
    (file) => {
      putBack = takeLeftBehindMarks(waiting);
      const next = waiting.reduce((now, { mutation }) => applyAnnotationMutation(now, mutation).file, file);
      return { file: next, result: next };
    },
    env,
  );
  if (!whole) putBack();
  return whole;
}

export async function removeDeviceWalkthrough(id: string, env?: DeviceStoreEnv): Promise<boolean> {
  const db = await open(env);
  if (!db) return false;
  try {
    const transaction = db.transaction([FILES, BYTES], "readwrite");
    transaction.objectStore(FILES).delete(id);
    transaction.objectStore(BYTES).delete(id);
    const gone = await done(transaction);
    // Its Home picture goes with it.
    if (gone) {
      dropLeftBehindMarks(id);
      deviceFileChanges.tell(id);
      void removeLiveThumbnail(id, env);
    }
    return gone;
  } catch {
    return false;
  }
}
