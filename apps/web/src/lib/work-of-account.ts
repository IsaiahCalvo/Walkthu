import { withStore as withMediaStore } from "@/lib/pending-media";
import { withStore as withRecordingStore } from "@/lib/pending-recordings-store";
import { withTakes } from "@/lib/recording-chunk-store";
import { SET_ASIDE_WALK, setAsideWalkId } from "@/lib/set-aside-walk";
import { workStorage } from "@/lib/work-storage";

// Work that waits on this device belongs to the person who made it. When
// someone else signs in here, it is put aside under its maker's name, and put
// back when that person signs in again. It used to stay where it was: the next
// person's Home sent it as theirs, the server refused it, and it was gone
// (KAL-1048). Comments and "Last opened" carry their maker's id already, and
// so do walks started with no internet.

/** Whose waiting work lies in the ordinary places. */
const OWNER = "walkthru:waiting-work-of";
/** `pending-` so get-app.js counts it as work this browser holds. */
const ASIDE = "walkthru:pending-for:";

const WORK =
  /^walkthru:(?:pending-(?:marks|mark-changes|nodes|node-changes):|pending-walk-renames$|pending-template-edits$|form-values-waiting:|bookmarks-waiting:)|^walkthrough:[^:]+:(?:notes|node:[^:]+:(?:notes|title))(?::|$)/;
const LAYERS = /^walkthru:layers:/;
/** A walk's bookmarks, and the files they came from, kept here until the server has them (bookmarks-store.ts). */
const BOOKMARKS = /^walkthrough:leftRail:bookmarks:([^:]+)(?::files-read)?$/;

/** A change to them waits. Without one they are this browser's, whoever is signed in. */
const isWaitingBookmarks = (key: string) => {
  const walk = BOOKMARKS.exec(key)?.[1];
  return walk !== undefined && workStorage.getItem(`walkthru:bookmarks-waiting:${walk}`) !== null;
};

const asideOf = (userId: string) => `${ASIDE}${userId}:`;

const isWork = (key: string) =>
  WORK.test(key) || isWaitingBookmarks(key) || (LAYERS.test(key) && /"pending":true/.test(workStorage.getItem(key) ?? ""));

/** Moves one value. First out, then in: a full storage has no room for both. */
function move(from: string, to: string) {
  const storage = workStorage;
  const value = storage.getItem(from);
  if (value === null) return;
  storage.removeItem(from);
  storage.setItem(to, value);
}

type Row = { walkthroughId: string };

/** Renames the walk of every file, recording and take that `next` answers for. Answers how many. */
async function moveFiles(next: (walkthroughId: string) => string | null): Promise<number> {
  let moved = 0;
  const change = (store: IDBObjectStore) => {
    const request = store.openCursor();
    request.addEventListener("success", () => {
      const cursor = request.result;
      if (!cursor) return;
      const row = cursor.value as Row;
      const walkthroughId = next(row.walkthroughId);
      if (walkthroughId !== null) {
        cursor.update({ ...row, walkthroughId });
        moved += 1;
      }
      cursor.continue();
    });
    return store.count();
  };
  await Promise.all([
    withMediaStore(undefined, "readwrite", change),
    withRecordingStore(undefined, "readwrite", change),
    withTakes("readwrite", change),
  ].map((pass) => pass.catch(() => {})));
  return moved;
}

async function putAside(owner: string) {
  // Says there is something to bring back, also when this is cut short.
  const mark = asideOf(owner);
  const before = workStorage.getItem(mark) !== null;
  workStorage.setItem(mark, "1");
  const keys = workStorage.keys().filter(isWork);
  for (const key of keys) move(key, mark + key);
  const files = await moveFiles((walk) => (walk.startsWith(SET_ASIDE_WALK) ? null : setAsideWalkId(owner, walk)));
  if (!before && !keys.length && !files) workStorage.removeItem(mark);
}

async function putBack(owner: string) {
  const prefix = asideOf(owner);
  for (const key of workStorage.keys()) {
    if (key.startsWith(prefix) && key !== prefix) move(key, key.slice(prefix.length));
  }
  const files = setAsideWalkId(owner, "");
  await moveFiles((walk) => (walk.startsWith(files) ? walk.slice(files.length) : null));
  workStorage.removeItem(prefix);
}

/**
 * Before the app shows someone's account: only their own waiting work is in
 * place. Answers at once, with nothing to wait for, when they were the last
 * one here.
 */
export function workOfAccount(userId: string): Promise<void> | null {
  try {
    const storage = workStorage;
    const owner = storage.getItem(OWNER);
    const back = storage.getItem(asideOf(userId)) !== null;
    if (owner === userId && !back) return null;
    // The first time on this device there is no name yet: it is theirs.
    if (!owner && !back) {
      storage.setItem(OWNER, userId);
      return null;
    }
    const settle = async () => {
      // Another tab may have done it while this one waited its turn.
      const last = storage.getItem(OWNER);
      if (last && last !== userId) await putAside(last);
      storage.setItem(OWNER, userId);
      if (storage.getItem(asideOf(userId)) !== null) await putBack(userId);
    };
    const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
    return Promise.resolve(locks ? locks.request(OWNER, settle) : settle()).catch((error: unknown) => console.warn("[work-of-account]", error));
  } catch {
    // Nothing is kept for this site.
    return null;
  }
}
