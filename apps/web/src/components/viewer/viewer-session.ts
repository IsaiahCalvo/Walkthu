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
    value === "measure-length" ||
    value === "measure-area"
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
