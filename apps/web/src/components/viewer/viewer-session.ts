import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { ToolId } from "./viewer-toolbar";
import type { ZoomMode } from "./zoom-controls";
import { clamp, type ViewerTransform } from "./viewer-transform";

export type { ViewerTransform } from "./viewer-transform";

export type ViewerSessionSnapshot = {
  activeTool?: ToolId;
  zoomMode?: ZoomMode;
  activePageKey?: string | null;
  transform?: ViewerTransform;
  updatedAt?: number;
};

const VIEWER_SESSION_STORAGE_PREFIX = "walkthrough.viewerSession.v1:";

function storageKey(walkthroughId: string): string {
  return `${VIEWER_SESSION_STORAGE_PREFIX}${walkthroughId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isToolId(value: unknown): value is ToolId {
  return (
    value === "select" ||
    value === "pan" ||
    value === "place-node" ||
    value === "pen" ||
    value === "highlighter" ||
    value === "eraser" ||
    value === "shape-rect" ||
    value === "shape-ellipse" ||
    value === "shape-line" ||
    value === "shape-arrow" ||
    value === "shape-polyline" ||
    value === "shape-polygon" ||
    value === "shape-cloud" ||
    value === "measure-length" ||
    value === "measure-area" ||
    value === "measure-perimeter" ||
    value === "measure-polylength" ||
    value === "measure-wall-area" ||
    value === "measure-volume" ||
    value === "measure-angle" ||
    value === "counter" ||
    value === "hyperlink" ||
    value === "snapshot" ||
    value === "area-redact"
  );
}

export function isZoomMode(value: unknown): value is ZoomMode {
  return (
    value === "fit-page" ||
    value === "fit-width" ||
    value === "fit-height" ||
    value === "custom"
  );
}

export function readViewerSession(
  walkthroughId: string,
  scaleBounds: { min: number; max: number },
): ViewerSessionSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey(walkthroughId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return null;
    const snapshot: ViewerSessionSnapshot = {};
    if (isToolId(parsed.activeTool)) snapshot.activeTool = parsed.activeTool;
    if (isZoomMode(parsed.zoomMode)) snapshot.zoomMode = parsed.zoomMode;
    if (typeof parsed.activePageKey === "string" || parsed.activePageKey === null) {
      snapshot.activePageKey = parsed.activePageKey;
    }
    if (isRecord(parsed.transform)) {
      const { tx, ty, scale } = parsed.transform;
      if (isFiniteNumber(tx) && isFiniteNumber(ty) && isFiniteNumber(scale)) {
        snapshot.transform = {
          tx,
          ty,
          scale: clamp(scale, scaleBounds.min, scaleBounds.max),
        };
      }
    }
    if (isFiniteNumber(parsed.updatedAt)) snapshot.updatedAt = parsed.updatedAt;
    return Object.keys(snapshot).length ? snapshot : null;
  } catch {
    return null;
  }
}

/**
 * The saved view a walk opens with. On a phone a walk always opens fitted
 * to the room between the header and the bottom dock, as Survey's phone
 * does (#1098): a view saved in this tab keeps its tool and page but drops
 * its zoom and place. A view saved at a desk's size, or before the dock and
 * the one-row header took their bands, opened at 100% with the plan cut off
 * on the right and at the foot, and kept that zoom from then on.
 */
export function openingViewerSession(
  snapshot: ViewerSessionSnapshot | null,
  phone: boolean,
): ViewerSessionSnapshot | null {
  if (!snapshot || !phone || !snapshot.transform) return snapshot;
  const { transform: _transform, ...rest } = snapshot;
  void _transform;
  return { ...rest, zoomMode: "fit-page" };
}

export function writeViewerSession(
  walkthroughId: string,
  snapshot: ViewerSessionSnapshot,
) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      storageKey(walkthroughId),
      JSON.stringify({ ...snapshot, updatedAt: Date.now() }),
    );
  } catch {
    // Session cache is an optimization; private mode / quota should not break viewing.
  }
}

/**
 * Drops the saved zoom and position but keeps the tool and page. A new
 * drawing version can change the page's size, and a saved view keeps its
 * zoom and only clamps its left edge, so it would open off centre at the
 * old zoom. Without one the viewer opens fitted, as on a first visit.
 */
export function forgetViewerTransform(walkthroughId: string) {
  if (typeof window === "undefined") return;
  try {
    const key = storageKey(walkthroughId);
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) {
      window.sessionStorage.removeItem(key);
      return;
    }
    const { transform: _transform, ...rest } = parsed;
    void _transform;
    window.sessionStorage.setItem(key, JSON.stringify({ ...rest, zoomMode: "fit-page", updatedAt: Date.now() }));
  } catch {
    // Same as writeViewerSession: the cache must not block the reload.
  }
}

/**
 * Reloads the walkthrough so it opens fitted, as after a new drawing version.
 * An upload can end after its walk was left: Home and other walks are not
 * loaded again under a person's hands, so it waits until the walk is back.
 */
export function reloadViewerFitted(walkthroughId: string) {
  const reload = () => {
    forgetViewerTransform(walkthroughId);
    window.location.reload();
  };
  const { pathname } = window.location;
  const shown = /^\/walkthroughs\/([^/]+)/.exec(pathname)?.[1];
  if (pathname !== "/" && (!shown || shown === walkthroughId)) return reload();
  addWalkthroughEventListener("walkthrough.tab.activated", ({ detail }) => {
    if (detail.kind === "walkthrough" && detail.walkthroughId === walkthroughId) reload();
  });
}

// A plan file added or a new drawing version reloads the page (Walkthu #358).
// The rail tab that started it opens again after the reload, once.
const REOPEN_RAIL_PREFIX = "walkthrough.reopenRail.v1:";

export function reopenRailAfterReload(walkthroughId: string, tab: string) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`${REOPEN_RAIL_PREFIX}${walkthroughId}`, tab);
  } catch {
    // Storage blocked: the rail opens closed, as before.
  }
}

/** The rail tab to open after a reload, read once. */
export function takeRailToReopen(walkthroughId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const key = `${REOPEN_RAIL_PREFIX}${walkthroughId}`;
    const tab = window.sessionStorage.getItem(key);
    window.sessionStorage.removeItem(key);
    return tab;
  } catch {
    return null;
  }
}

const RAIL_LAYOUT_PREFIX = "walkthrough.railLayout.v1:";

export type RailLayout = { open: boolean; tab: string };

/** The left panel of a walk, as it was left on this device (Survey's panelLayoutStore.js). */
export function readRailLayout(walkthroughId: string): RailLayout | null {
  if (typeof window === "undefined") return null;
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(`${RAIL_LAYOUT_PREFIX}${walkthroughId}`) ?? "null");
    return isRecord(value) && typeof value.tab === "string" ? { open: value.open === true, tab: value.tab } : null;
  } catch {
    return null;
  }
}

export function writeRailLayout(walkthroughId: string, layout: RailLayout) {
  try {
    window.localStorage.setItem(`${RAIL_LAYOUT_PREFIX}${walkthroughId}`, JSON.stringify(layout));
  } catch {
    // Blocked or full storage: the panel starts shut next time.
  }
}

// The Node dock's Template and Category stay picked across a reload of the
// same walk in this tab (Walkthu #358: adding a plan file reset the Template).
const DOCK_CHOICE_PREFIX = "walkthrough.dockChoice.v1:";

export type DockChoice = { templateId: string | null; nodeTypeId: string | null };

export function readDockChoice(walkthroughId: string): DockChoice | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${DOCK_CHOICE_PREFIX}${walkthroughId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return null;
    const pick = (value: unknown) => (typeof value === "string" && value ? value : null);
    return { templateId: pick(parsed.templateId), nodeTypeId: pick(parsed.nodeTypeId) };
  } catch {
    return null;
  }
}

export function writeDockChoice(walkthroughId: string, choice: DockChoice) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`${DOCK_CHOICE_PREFIX}${walkthroughId}`, JSON.stringify(choice));
  } catch {
    // Storage blocked: the dock starts on the first Template, as before.
  }
}
