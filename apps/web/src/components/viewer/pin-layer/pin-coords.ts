// Pure-fn module — no React, no Tailwind. Asserted by pin-layer.test.ts.
// Imports toCanonical/fromCanonical from the locked Phase 1 coords.ts.
// NOTE: toCanonical/fromCanonical are imported to signal the dependency contract
// but the render path uses pure percent-of-page (RESEARCH.md Pattern 1 "cleaner alternative").
// toCanonical is kept available for callers that need rotation-aware math.
import { toCanonical, fromCanonical } from "@walkthrough/shared";
export { toCanonical, fromCanonical };

export type CanonicalCoord = { floorId: string; pageIndex: number; xPct: number; yPct: number };
export type PageKey = { floorId: string; pageIndex: number };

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
 * RESEARCH.md Pattern 1 — render uses pure percent-of-page; only tap-to-canonical
 * needs DOM math. Even here we sidestep the zoom transform by using
 * getBoundingClientRect() (which already includes the transform) — see RESEARCH.md
 * "the cleaner alternative" (lines 405).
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

  const localX = clientX - rect.left;
  const localY = clientY - rect.top;

  // Render side uses pure percent-of-page; tap side does too — rect.{width,height}
  // already includes the zoom transform via getBoundingClientRect.
  const xPct = clamp01(localX / rect.width);
  const yPct = clamp01(localY / rect.height);
  return { floorId: key.floorId, pageIndex: key.pageIndex, xPct, yPct };
}

/** Stylesheet-emit: percent-of-page positioning. RESEARCH.md Pattern 1. */
export function pinScreenStyle(coord: { xPct: number; yPct: number }): { left: string; top: string } {
  return { left: `${coord.xPct * 100}%`, top: `${coord.yPct * 100}%` };
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}
