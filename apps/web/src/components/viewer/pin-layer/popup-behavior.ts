// Pure-fn module — no React, no DOM mutation. Asserted by pin-layer.test.ts.

/**
 * Clamp a (dx, dy) drag delta to a circle of given radius. Used by popup-drag
 * (D-22 — popup drag is constrained to a small radius around the pin). Pythagoras.
 */
export function clampToRadius(
  delta: { dx: number; dy: number },
  radius: number,
): { dx: number; dy: number } {
  const { dx, dy } = delta;
  const dist2 = dx * dx + dy * dy;
  const r2 = radius * radius;
  if (dist2 <= r2) return { dx, dy };
  const dist = Math.sqrt(dist2);
  return { dx: (dx / dist) * radius, dy: (dy / dist) * radius };
}

/**
 * Should the popup-drag pointerdown start a drag?  Skips on interactive children
 * — the popup header contains the title <input> and icon <button>s; the user
 * must be able to click those without starting a drag (UI-SPEC §Popup states +
 * RESEARCH.md Pitfall 8).
 */
export function shouldStartPopupDrag(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("input, button, a, textarea, select, [data-no-drag]")) return false;
  return true;
}
