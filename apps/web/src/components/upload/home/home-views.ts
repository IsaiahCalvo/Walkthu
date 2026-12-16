import type { Walkthrough } from "./home-types";

/**
 * The side menu's Documents fold (KAL-907 round 3, Survey's homeLibrary.js):
 * All files, Shared by me and Shared with me fold under the Documents row,
 * folded by default and remembered per device under the key Survey and Plot
 * use. It opens by itself when a shared view is picked, so the picked row is
 * never folded away; that opening is not remembered (only the chevron writes
 * the key). Walkthru has no labels, so it has no Labels group.
 */
export type HomeView = "all" | "shared-by-me" | "shared-with-me";

export const HOME_VIEWS: readonly HomeView[] = ["all", "shared-by-me", "shared-with-me"];

export const HOME_VIEW_LABEL: Readonly<Record<HomeView, string>> = Object.freeze({
  all: "All files",
  "shared-by-me": "Shared by me",
  "shared-with-me": "Shared with me",
});

export type HomeViewCounts = Record<HomeView, number | null>;

export const DOCS_NAV_OPEN_KEY = "kalvoe.home.docsNavOpen";

type KeyStore = Pick<Storage, "getItem" | "setItem"> | null | undefined;

function localStore(): KeyStore {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function readDocsNavOpen(storage: KeyStore = localStore()): boolean {
  try {
    return storage?.getItem(DOCS_NAV_OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeDocsNavOpen(open: boolean, storage: KeyStore = localStore()): void {
  try {
    storage?.setItem(DOCS_NAV_OPEN_KEY, open ? "1" : "0");
  } catch {
    // Private mode: the fold just isn't remembered.
  }
}

/** Something under Documents is picked: a shared view. */
export function docsNavHasActive(view: HomeView | null | undefined): boolean {
  return view != null && view !== "all";
}

/** The fold's next state: it opens when something under it becomes picked,
 * and otherwise stays as the person left it. */
export function nextDocsNavOpen({ open, wasActive = false, active = false }: {
  open: boolean;
  wasActive?: boolean;
  active?: boolean;
}): boolean {
  if (active && !wasActive) return true;
  return Boolean(open);
}

/** Where the All files count shows: on the Documents row while folded, on
 * All files (and only there) while open. */
export function docsNavCountPlacement(open: boolean): "documents" | "all-files" {
  return open ? "all-files" : "documents";
}

/**
 * Shared with me: a document someone else owns that this person can open
 * (an invite, a guest link, a project they are in, their company's).
 * Shared by me: one of their own that someone else can open (an invite, a
 * live share or guest link, or a project with other members); the server
 * works that out (lib/walkthrough-read-model/home-extras.ts).
 */
export function isSharedWithMe(w: Pick<Walkthrough, "owner_id">, userId: string | null | undefined): boolean {
  return Boolean(userId && w.owner_id && w.owner_id !== userId);
}

export function isSharedByMe(
  w: Pick<Walkthrough, "owner_id" | "shared_by_me">,
  userId: string | null | undefined,
): boolean {
  return Boolean(userId && w.owner_id === userId && w.shared_by_me);
}

export function inHomeView(
  w: Pick<Walkthrough, "owner_id" | "shared_by_me">,
  view: HomeView,
  userId: string | null | undefined,
): boolean {
  if (view === "shared-with-me") return isSharedWithMe(w, userId);
  if (view === "shared-by-me") return isSharedByMe(w, userId);
  return true;
}

export function homeViewCounts(
  rows: readonly Pick<Walkthrough, "owner_id" | "shared_by_me">[],
  userId: string | null | undefined,
): HomeViewCounts {
  const counts: HomeViewCounts = { all: 0, "shared-by-me": 0, "shared-with-me": 0 };
  for (const row of rows) {
    counts.all = (counts.all ?? 0) + 1;
    if (isSharedByMe(row, userId)) counts["shared-by-me"] = (counts["shared-by-me"] ?? 0) + 1;
    if (isSharedWithMe(row, userId)) counts["shared-with-me"] = (counts["shared-with-me"] ?? 0) + 1;
  }
  return counts;
}

/** While Home loads: every count holds its room with a grey bar (#2399). */
export const PENDING_VIEW_COUNTS: Readonly<HomeViewCounts> = Object.freeze({
  all: null,
  "shared-by-me": null,
  "shared-with-me": null,
});

/**
 * KAL-907 6(b): the Preview beside the list, as Survey's (homeLibrary.js
 * PREVIEW_HIDE_BELOW). The card splits 2.2 : 1; the pane needs 190px and
 * the list 284px, so the pane shows from a 608px card content box up.
 * globals.css hides it under that with a container query on Home's main
 * column (the card plus its 8px sides and 1px border: 626px).
 */
export const PREVIEW_PANE_MIN = 190;
export const LEDGER_LIST_MIN = 32 + 54 + 160 + 36 + 2;
const PREVIEW_PARTS = 3.2;
export const PREVIEW_HIDE_BELOW = Math.ceil(Math.max(
  PREVIEW_PANE_MIN * PREVIEW_PARTS,
  (LEDGER_LIST_MIN * PREVIEW_PARTS) / (PREVIEW_PARTS - 1),
));

export function previewPaneFits(cardContentWidth: number): boolean {
  if (!(cardContentWidth > 0)) return true;
  return cardContentWidth >= PREVIEW_HIDE_BELOW;
}
