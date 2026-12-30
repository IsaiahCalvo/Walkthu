/**
 * Files and page previews kept on this device, so reopening a walkthrough
 * does not download and redraw what has not changed (ported in idea from
 * Survey's pdfByteCache / pageThumbStore).
 *
 * Rules:
 * - Every failure means "nothing cached". A cache must never break a viewer.
 * - Entries belong to one signed-in account. Another account signing in on
 *   this device empties the cache (see device-cache-owner.ts).
 * - Each store has a byte budget, pruned least recently used first.
 * - Sizes and last-use times live in a small `meta` store, so pruning never
 *   has to read file bytes back into memory.
 *
 * Floor asset bytes are write-once (each upload gets a new storage path), so
 * an entry keyed by asset id + storage path can never go stale. Callers only
 * look an entry up after the server has handed out a fresh link for that
 * asset, so cached bytes never get past the server's access check.
 */

export const DEVICE_CACHE_DB_NAME = "walkthru-device-cache";
// v2 added liveThumbnails; upgrades only ever add stores.
const DEVICE_CACHE_DB_VERSION = 2;
const META_STORE = "meta";
const REQUEST_TIMEOUT_MS = 4_000;

export type DeviceCacheStoreName = "pdfBytes" | "pagePreviews" | "liveThumbnails";
const DATA_STORES: DeviceCacheStoreName[] = [
  "pdfBytes",
  "pagePreviews",
  "liveThumbnails",
];

type MetaRecord = {
  key: string;
  store: DeviceCacheStoreName;
  entryKey: string;
  owner: string;
  size: number;
  lastUsedAt: number;
};

export type DeviceCacheEnv = {
  /** Injected in tests; defaults to the browser's IndexedDB. */
  indexedDb?: IDBFactory | null;
  now?: () => number;
};

const dbPromises = new WeakMap<IDBFactory, Promise<IDBDatabase | null>>();

function resolveFactory(env?: DeviceCacheEnv): IDBFactory | null {
  if (env && "indexedDb" in env) return env.indexedDb ?? null;
  try {
    return typeof indexedDB === "undefined" ? null : indexedDB;
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), REQUEST_TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

function openDb(env?: DeviceCacheEnv): Promise<IDBDatabase | null> {
  const factory = resolveFactory(env);
  if (!factory) return Promise.resolve(null);
  const existing = dbPromises.get(factory);
  if (existing) return existing;
  const opened = withTimeout(
    new Promise<IDBDatabase | null>((resolve, reject) => {
      const request = factory.open(DEVICE_CACHE_DB_NAME, DEVICE_CACHE_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(META_STORE)) {
          const meta = db.createObjectStore(META_STORE, { keyPath: "key" });
          meta.createIndex("store", "store");
        }
        for (const name of DATA_STORES) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        // Another tab upgrading the schema must not be blocked by this one.
        db.onversionchange = () => {
          db.close();
          dbPromises.delete(factory);
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => resolve(null);
    }),
    null,
  ).then((db) => {
    if (!db) dbPromises.delete(factory);
    return db;
  });
  dbPromises.set(factory, opened);
  return opened;
}

function metaKey(store: DeviceCacheStoreName, entryKey: string) {
  return `${store}|${entryKey}`;
}

/** Reads asked for in one go (Home's rows ask for one each) share one transaction. */
const readRounds = new WeakMap<IDBDatabase, Map<DeviceCacheStoreName, IDBTransaction>>();

function readTransaction(db: IDBDatabase, store: DeviceCacheStoreName): IDBTransaction {
  let round = readRounds.get(db);
  if (!round) {
    round = new Map();
    readRounds.set(db, round);
    queueMicrotask(() => readRounds.delete(db));
  }
  let tx = round.get(store);
  if (!tx) {
    tx = db.transaction([META_STORE, store], "readonly");
    round.set(store, tx);
  }
  return tx;
}

export async function readDeviceCacheEntry<T>(
  store: DeviceCacheStoreName,
  owner: string,
  entryKey: string,
  env?: DeviceCacheEnv,
): Promise<T | null> {
  const db = await openDb(env);
  if (!db) return null;
  return withTimeout(
    (async () => {
      const tx = readTransaction(db, store);
      const [meta, value] = await Promise.all([
        requestResult(
          tx.objectStore(META_STORE).get(metaKey(store, entryKey)) as IDBRequest<
            MetaRecord | undefined
          >,
        ),
        requestResult(tx.objectStore(store).get(entryKey) as IDBRequest<T | undefined>),
      ]);
      if (!meta || meta.owner !== owner || value === undefined) return null;
      void touchEntry(db, meta, env);
      return value;
    })(),
    null,
  );
}

async function touchEntry(db: IDBDatabase, meta: MetaRecord, env?: DeviceCacheEnv) {
  try {
    const tx = db.transaction(META_STORE, "readwrite");
    tx.objectStore(META_STORE).put({ ...meta, lastUsedAt: (env?.now ?? Date.now)() });
    await transactionDone(tx);
  } catch {
    // Last-use time is a pruning hint only.
  }
}

export async function writeDeviceCacheEntry<T>(
  store: DeviceCacheStoreName,
  owner: string,
  entryKey: string,
  value: T,
  size: number,
  budgetBytes: number,
  env?: DeviceCacheEnv,
): Promise<boolean> {
  if (!(size > 0) || size > budgetBytes) return false;
  const db = await openDb(env);
  if (!db) return false;
  return withTimeout(
    (async () => {
      const tx = db.transaction([META_STORE, store], "readwrite");
      const record: MetaRecord = {
        key: metaKey(store, entryKey),
        store,
        entryKey,
        owner,
        size,
        lastUsedAt: (env?.now ?? Date.now)(),
      };
      tx.objectStore(store).put(value, entryKey);
      tx.objectStore(META_STORE).put(record);
      await transactionDone(tx);
      await pruneStore(db, store, budgetBytes, record.key);
      return true;
    })(),
    false,
  );
}

async function pruneStore(
  db: IDBDatabase,
  store: DeviceCacheStoreName,
  budgetBytes: number,
  keepKey: string,
) {
  const readTx = db.transaction(META_STORE, "readonly");
  const metas = (await requestResult(
    readTx.objectStore(META_STORE).index("store").getAll(store),
  )) as MetaRecord[];
  let total = metas.reduce((sum, meta) => sum + meta.size, 0);
  if (total <= budgetBytes) return;
  const victims: MetaRecord[] = [];
  for (const meta of [...metas].sort((a, b) => a.lastUsedAt - b.lastUsedAt)) {
    if (total <= budgetBytes) break;
    if (meta.key === keepKey) continue;
    victims.push(meta);
    total -= meta.size;
  }
  await deleteMetas(db, victims);
}

async function deleteMetas(db: IDBDatabase, metas: MetaRecord[]) {
  if (metas.length === 0) return;
  const stores = Array.from(new Set(metas.map((meta) => meta.store)));
  const tx = db.transaction([META_STORE, ...stores], "readwrite");
  for (const meta of metas) {
    tx.objectStore(META_STORE).delete(meta.key);
    tx.objectStore(meta.store).delete(meta.entryKey);
  }
  await transactionDone(tx);
}

export async function deleteDeviceCacheEntry(
  store: DeviceCacheStoreName,
  entryKey: string,
  env?: DeviceCacheEnv,
): Promise<void> {
  const db = await openDb(env);
  if (!db) return;
  await withTimeout(
    (async () => {
      const tx = db.transaction([META_STORE, store], "readwrite");
      tx.objectStore(META_STORE).delete(metaKey(store, entryKey));
      tx.objectStore(store).delete(entryKey);
      await transactionDone(tx);
    })(),
    undefined,
  );
}

/** Drops every entry that belongs to another account (or to none). */
export async function retainOnlyDeviceCacheOwner(
  owner: string | null,
  env?: DeviceCacheEnv,
): Promise<void> {
  const db = await openDb(env);
  if (!db) return;
  await withTimeout(
    (async () => {
      const tx = db.transaction(META_STORE, "readonly");
      const metas = (await requestResult(
        tx.objectStore(META_STORE).getAll(),
      )) as MetaRecord[];
      await deleteMetas(
        db,
        metas.filter((meta) => owner === null || meta.owner !== owner),
      );
    })(),
    undefined,
  );
}

export function clearDeviceCache(env?: DeviceCacheEnv): Promise<void> {
  return retainOnlyDeviceCacheOwner(null, env);
}

