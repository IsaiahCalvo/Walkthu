import { showToast } from "@/vendor/survey-viewer/src/utils/toast";

/**
 * Where work waits until the server has it: localStorage, also when that is
 * full. The app's own copies, which the server can give again, make room
 * first. What still doesn't fit is held by this page, so it goes up when the
 * connection is back, and the person is told to keep the page open. Before,
 * a Node placed and notes typed with no internet and a full storage were gone
 * without a word (KAL-1048).
 */

/** The app's own copies, the least missed first. */
const COPIES = [
  "walkthru.crashReports.v1",
  "walkthru.home.thumb-aspect.v1",
  "walkthrough.homeStatDeltas.",
  "walkthru:form-values:",
  "walkthru:bookmarks:",
  "walkthru.home.projects.v1:",
  "walkthru.home.data.v1:",
];

export const NO_ROOM_NOTE =
  "Your browser’s storage is full. Keep this page open until your changes are saved.";

const held = new Map<string, string>();
let said = false;

function onBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = "";
}

function hold(key: string, value: string) {
  if (!held.size) {
    window.addEventListener("beforeunload", onBeforeUnload);
    // With internet the work goes up in a moment: once a visit is enough.
    if (!said || !navigator.onLine) showToast(NO_ROOM_NOTE, "warn");
    said = true;
  }
  held.set(key, value);
}

function letGo(key: string) {
  if (held.delete(key) && !held.size) window.removeEventListener("beforeunload", onBeforeUnload);
}

/** Writes, taking the app's own copies away one by one until it fits. */
function write(key: string, value: string): boolean {
  const attempt = () => {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  };
  if (attempt()) return true;
  try {
    const names = Object.keys(window.localStorage);
    for (const copy of COPIES) {
      for (const name of names) {
        if (name === key || !name.startsWith(copy)) continue;
        window.localStorage.removeItem(name);
        if (attempt()) return true;
      }
    }
  } catch {
    /* no storage at all */
  }
  return false;
}

export const workStorage = {
  getItem(key: string): string | null {
    const value = held.get(key);
    if (value !== undefined) return value;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string) {
    if (write(key, value)) letGo(key);
    else hold(key, value);
  },
  removeItem(key: string) {
    letGo(key);
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* nothing is kept */
    }
  },
  keys(): string[] {
    let kept: string[] = [];
    try {
      kept = Object.keys(window.localStorage);
    } catch {
      /* nothing is kept */
    }
    return held.size ? [...new Set([...kept, ...held.keys()])] : kept;
  },
};
