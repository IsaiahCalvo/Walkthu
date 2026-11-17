import { useCallback, useSyncExternalStore } from "react";

export type HomeLayout = "list" | "grid";

/** Kept on the device: a person who picks the grid wants it after a reload. */
const STORAGE_KEY = "walkthrough.homeLayout";
const CHANGE_EVENT = "walkthrough-home-layout-change";
/** Used when the browser refuses storage, so the pick lasts this visit. */
let memoryLayout: HomeLayout = "list";

export function readHomeLayout(): HomeLayout {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "grid" || saved === "list") return saved;
  } catch {
    // Fall through to the pick made this visit.
  }
  return memoryLayout;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useHomeLayout(): [HomeLayout, (layout: HomeLayout) => void] {
  const layout = useSyncExternalStore<HomeLayout>(
    subscribe,
    readHomeLayout,
    () => "list",
  );
  const setLayout = useCallback((next: HomeLayout) => {
    memoryLayout = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private windows can refuse storage; memoryLayout covers this visit.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return [layout, setLayout];
}
