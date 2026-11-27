/**
 * Invisible catch area for a selection grabber, matching Survey
 * src/utils/handleHitPad.js. The drawn handle stays 11 / 28×8 / 20 CSS px;
 * this pad is what the pointer actually hits.
 */
export const HANDLE_HIT_PAD_FINE_PX = 20;
export const HANDLE_HIT_PAD_FINE_MARGIN_PX = 4;
export const HANDLE_HIT_PAD_PEN_PX = 32;
export const HANDLE_HIT_PAD_COARSE_PX = 44;

export type HandlePointerKind = "mouse" | "pen" | "touch";

export function resolveHitPointerKind(
  kindOrCoarse?: boolean | HandlePointerKind | string | null,
): HandlePointerKind {
  if (kindOrCoarse === "pen" || kindOrCoarse === "touch" || kindOrCoarse === "mouse") {
    return kindOrCoarse;
  }
  return kindOrCoarse === true ? "touch" : "mouse";
}

export function getHandleHitPadPx(
  kindOrCoarse?: boolean | HandlePointerKind | string | null,
): number {
  const kind = resolveHitPointerKind(kindOrCoarse);
  if (kind === "touch") return HANDLE_HIT_PAD_COARSE_PX;
  if (kind === "pen") return HANDLE_HIT_PAD_PEN_PX;
  return HANDLE_HIT_PAD_FINE_PX;
}

/** Screen-constant pad side, never smaller than the visible grabber plus a mouse margin. */
export function handleHitPadSidePx(
  visualSizePx: number,
  kindOrCoarse?: boolean | HandlePointerKind | string | null,
): number {
  const kind = resolveHitPointerKind(kindOrCoarse);
  if (kind === "touch") return HANDLE_HIT_PAD_COARSE_PX;
  if (kind === "pen") {
    return Math.max(HANDLE_HIT_PAD_PEN_PX, visualSizePx + HANDLE_HIT_PAD_FINE_MARGIN_PX * 2);
  }
  return Math.max(HANDLE_HIT_PAD_FINE_PX, visualSizePx + HANDLE_HIT_PAD_FINE_MARGIN_PX * 2);
}
