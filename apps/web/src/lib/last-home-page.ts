/**
 * Home opens on the page you left (Documents, Projects, Templates, Library or
 * Archive), as Survey's does (SurveyHub.jsx TAB_KEY). Kept on this device.
 */
const KEY = "walkthrough.home.page";
const PAGES = ["projects", "templates", "library", "archive"] as const;

type Store = Pick<Storage, "getItem" | "setItem">;

function store(): Store | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // The browser blocks storage.
  }
}

/** Settings is a dialog over a page, so it is never the page that is kept. */
export function keepHomePage(page: string, storage: Store | null = store()): void {
  if (page === "settings") return;
  try {
    storage?.setItem(KEY, page);
  } catch {
    // Storage is full or blocked: Home opens on Documents.
  }
}

/** Home's own address with the page you left in it: "/" is Documents. */
export function lastHomeAddress(storage: Store | null = store()): string {
  let kept: string | null = null;
  try {
    kept = storage?.getItem(KEY) ?? null;
  } catch {
    // As above.
  }
  const page = PAGES.find((each) => each === kept);
  return page ? `/?section=${page}` : "/";
}

/**
 * On a fresh start at plain "/", go to the page you left before the first
 * render. An address that asks for something (a link, a sign-in on its way
 * back) is left alone; the phone app's own `nativeShell` mark stays in it.
 */
export function restoreHomePage(win: Pick<Window, "location" | "history">, storage: Store | null = store()): void {
  const { pathname, search, hash } = win.location;
  if (pathname !== "/" || hash) return;
  const params = new URLSearchParams(search);
  if ([...params.keys()].some((key) => key !== "nativeShell")) return;
  const page = new URLSearchParams(lastHomeAddress(storage).slice(2)).get("section");
  if (!page) return;
  params.set("section", page);
  win.history.replaceState(win.history.state, "", `/?${params}`);
}
