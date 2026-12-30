// Pure-fn module — no React, no Tailwind. Asserted by pin-layer.test.ts.
import {
  toCanonical,
  fromCanonical,
  type PageRotation,
  type PageRect,
  type PinCoord,
} from "@walkthrough/shared";
import { normalizePdfPageRotation } from "../pdf-page-pin-rotation";
import { clientPointToLocalFraction, viewRotationOf } from "../page-view-rotation";
export { toCanonical, fromCanonical };

export type CanonicalCoord = { floorId: string; pageIndex: number; xPct: number; yPct: number };
export type PageKey = { floorId: string; pageIndex: number };

type DisplayFraction = { xPct: number; yPct: number };

export function parsePageKey(raw: string | null | undefined): PageKey | null {
  if (!raw) return null;
  const parts = raw.split(":");
  if (parts.length !== 2) return null;
  const [floorId, pageIdxStr] = parts;
  const pageIndex = Number(pageIdxStr);
  if (!floorId || !Number.isInteger(pageIndex) || pageIndex < 0) return null;
  return { floorId, pageIndex };
}

/**
 * Resolve which page wrapper sits under (clientX, clientY) and convert the tap
 * to canonical { floorId, pageIndex, xPct, yPct }. Returns null if no [data-page-key]
 * is under the cursor (e.g. the gap between pages).
 *
 * getBoundingClientRect() already includes viewer zoom. The shared coordinate
 * helper then removes intrinsic PDF page rotation and rounds at the persistence
 * boundary so web and mobile store the same canonical point.
 */
export function tapToCanonical(clientX: number, clientY: number): CanonicalCoord | null {
  if (typeof document === "undefined") return null;
  const hit = document.elementFromPoint(clientX, clientY);
  const wrapper = hit?.closest<HTMLElement>("[data-page-key]");
  if (!wrapper) return null;

  const key = parsePageKey(wrapper.dataset.pageKey);
  if (!key) return null;

  const rect = wrapper.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;

  // A turned page (view rotation) maps the tap back to its upright box first.
  const local = clientPointToLocalFraction(rect, clientX, clientY, viewRotationOf(wrapper));
  const canonical = toCanonical({
    pageIndex: key.pageIndex,
    pxX: local.u,
    pxY: local.v,
    pageRect: { width: 1, height: 1 },
    rotation: pageRotation(wrapper),
  });
  return { floorId: key.floorId, ...canonical };
}

export function pageRotation(wrapper: HTMLElement): PageRotation {
  return normalizePdfPageRotation(wrapper.dataset.pageRotation);
}

export function canonicalToDisplayFraction(
  coord: DisplayFraction,
  rotation: PageRotation,
): DisplayFraction {
  const displayed = fromCanonical({
    coord: { pageIndex: 0, ...coord },
    pageRect: { width: 1, height: 1 },
    rotation,
  });
  return { xPct: displayed.pxX, yPct: displayed.pxY };
}

export function clampCanonicalCoordinate({
  coord,
  pageRect,
  rotation,
  halfXFrac,
  halfYFrac,
}: {
  coord: PinCoord;
  pageRect: PageRect;
  rotation: PageRotation;
  halfXFrac: number;
  halfYFrac: number;
}): PinCoord {
  const displayed = canonicalToDisplayFraction(coord, rotation);
  const displayedXPct = Math.max(halfXFrac, Math.min(1 - halfXFrac, displayed.xPct));
  const displayedYPct = Math.max(halfYFrac, Math.min(1 - halfYFrac, displayed.yPct));
  return toCanonical({
    pageIndex: coord.pageIndex,
    pxX: displayedXPct * pageRect.width,
    pxY: displayedYPct * pageRect.height,
    pageRect,
    rotation,
  });
}

export function draggedCanonicalCoordinate({
  coord,
  dx,
  dy,
  pageRect,
  rotation,
  halfXFrac,
  halfYFrac,
}: {
  coord: PinCoord;
  dx: number;
  dy: number;
  pageRect: PageRect;
  rotation: PageRotation;
  halfXFrac: number;
  halfYFrac: number;
}): PinCoord {
  const displayed = canonicalToDisplayFraction(coord, rotation);
  const displayedXPct = Math.max(
    halfXFrac,
    Math.min(1 - halfXFrac, displayed.xPct + dx / pageRect.width),
  );
  const displayedYPct = Math.max(
    halfYFrac,
    Math.min(1 - halfYFrac, displayed.yPct + dy / pageRect.height),
  );
  return toCanonical({
    pageIndex: coord.pageIndex,
    pxX: displayedXPct * pageRect.width,
    pxY: displayedYPct * pageRect.height,
    pageRect,
    rotation,
  });
}

export function pinScreenStyle(
  coord: DisplayFraction,
  rotation: PageRotation = 0,
): { left: string; top: string } {
  const displayed = canonicalToDisplayFraction(coord, rotation);
  return {
    left: percent(displayed.xPct),
    top: percent(displayed.yPct),
  };
}

function percent(value: number): string {
  return `${value * 100}%`;
}

/** Position in the untransformed shell's coordinate system after both turns.
 * CSS rotates the shell about its center. Its offsetLeft/Top don't rotate. */
export function pinJumpCenter(wrapper: HTMLElement, point: DisplayFraction, size = { width: wrapper.offsetWidth, height: wrapper.offsetHeight }) {
  const displayed = canonicalToDisplayFraction(point, pageRotation(wrapper));
  const halfWidth = size.width / 2;
  const halfHeight = size.height / 2;
  const dx = (displayed.xPct - 0.5) * size.width;
  const dy = (displayed.yPct - 0.5) * size.height;
  switch (viewRotationOf(wrapper)) {
    case 90: return { centerX: halfWidth - dy, centerY: halfHeight + dx };
    case 180: return { centerX: halfWidth - dx, centerY: halfHeight - dy };
    case 270: return { centerX: halfWidth + dy, centerY: halfHeight - dx };
    default: return { centerX: halfWidth + dx, centerY: halfHeight + dy };
  }
}
