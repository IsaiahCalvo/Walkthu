import type { NewWalkthroughIds } from "@/app/actions/walkthrough-upload-actions";
import type { DriveSource } from "@/lib/drive-source";
import type { ReadyPlan } from "@/lib/upload-flow";

// The walks started with no internet, plan and all, until the server has
// them. They have a store of their own, not the kept walks' cache, which is
// emptied at sign-out: a plan that only this computer has must outlive that.
// Plain bytes, as pending-media.ts keeps them. get-app.js names this store.

export type NewWalk = {
  id: string;
  userId: string;
  ids: NewWalkthroughIds;
  startedAt: string;
  fileName: string;
  fileType: string;
  bytes: ArrayBuffer;
  preview: { bytes: ArrayBuffer; width: number; height: number } | null;
  /** To do once the server has the walk. */
  projectId?: string;
  drive?: DriveSource;
  /** Sent at least once: the server may know it, answer or not. */
  tried?: boolean;
  /** The server has it; what is left is to put it in its project. */
  made?: boolean;
  /** Deleted here, and the server may still have to hear of it. */
  deleted?: boolean;
  /** Went up from a browser that keeps no walks: plans-cut-short.ts ends it. */
  inBrowser?: boolean;
  /** A plan for a walk that was there already (`ids.walkthroughId`), not a new walk. */
  added?: { floorName: string; levelIndex: number };
  /** A job file on its way in, not a plan: suite/job-cut-short.ts ends it. */
  job?: { title?: string; plot?: boolean; from?: string; named?: boolean; tries: number };
};

const DB_NAME = "walkthru-new-walks";
const STORE = "walks";
let opening: Promise<IDBDatabase> | null = null;

const settled = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function open(): Promise<IDBDatabase> {
  opening ??= (async () => {
    const request = window.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    return settled(request);
  })();
  opening.catch(() => (opening = null));
  return opening;
}

async function inStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  const change = (await open()).transaction(STORE, mode);
  const done = new Promise<void>((resolve, reject) => {
    change.oncomplete = () => resolve();
    change.onerror = change.onabort = () => reject(change.error);
  });
  const [result] = await Promise.all([work(change.objectStore(STORE)), done]);
  return result;
}

/** Held while a plan or a job file is on its way, so another tab leaves it alone. */
export const lineOf = (id: string) => `new-walk:${id}`;

export const makeNewWalkIds = (): NewWalkthroughIds => ({
  walkthroughId: crypto.randomUUID(),
  floorId: crypto.randomUUID(),
  assetId: crypto.randomUUID(),
  previewAssetId: crypto.randomUUID(),
});

/** The plan as it is kept: whole, as plain bytes. */
export async function newWalkRow(
  { file, preview }: ReadyPlan,
  walk: Omit<NewWalk, "bytes" | "preview" | "fileName" | "fileType">,
): Promise<NewWalk> {
  return {
    ...walk,
    fileName: file.name,
    fileType: file.type,
    bytes: await file.arrayBuffer(),
    preview: preview && { bytes: await preview.blob.arrayBuffer(), width: preview.width, height: preview.height },
  };
}

export const planOfNewWalk = (walk: NewWalk): ReadyPlan => ({
  file: new File([walk.bytes], walk.fileName, { type: walk.fileType }),
  preview: walk.preview && {
    blob: new Blob([walk.preview.bytes], { type: "image/jpeg" }),
    width: walk.preview.width,
    height: walk.preview.height,
  },
});

export const newWalkStore = {
  put: (walk: NewWalk) => inStore("readwrite", (store) => settled(store.put(walk))).then(() => {}),
  get: (id: string): Promise<NewWalk | undefined> => inStore("readonly", (store) => settled(store.get(id))),
  /** Changes a walk that is still here; one read and write, so two changes never undo each other. */
  change: (id: string, fields: Partial<NewWalk>): Promise<NewWalk | undefined> =>
    inStore("readwrite", async (store) => {
      const walk = (await settled(store.get(id))) as NewWalk | undefined;
      if (!walk) return undefined;
      const next = { ...walk, ...fields };
      await settled(store.put(next));
      return next;
    }),
  remove: (id: string) => inStore("readwrite", (store) => settled(store.delete(id))),
  /** This person's own, oldest first. */
  async of(userId: string, inBrowser = false): Promise<NewWalk[]> {
    const all: NewWalk[] = await inStore("readonly", (store) => settled(store.getAll()));
    return all.filter((walk) => walk.userId === userId && Boolean(walk.inBrowser) === inBrowser).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  },
};
export type NewWalkStore = typeof newWalkStore;
