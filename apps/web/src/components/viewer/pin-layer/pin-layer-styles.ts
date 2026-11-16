// Tailwind class fragments and CSS-shadow strings for the pin layer.
// Pure module — no React, no DOM. Asserted by pin-layer.test.ts.

// Centering (-translate-x-1/2 -translate-y-1/2) and hover scale are intentionally
// NOT in this class. pin.tsx composes the full `transform` inline so it can
// include the sub-linear zoom counter-scale (1/sqrt(zoom) on zoom-in, identity
// on zoom-out) plus the optional hover scale without fighting Tailwind's
// same-property cascade.
//
// outline-none + focus variants suppress the browser's default focus ring on
// the role=button div. Without this, holding spacebar (the button-activate
// key) while the pin is focused makes the browser draw a white/blue focus
// outline ON TOP of the blue halo — user reads this as "the ring turns white
// when I hold space". The pin stays accessible (tabIndex=-1 still allows
// programmatic focus).
export const PIN_CIRCLE_CLASS =
  "absolute w-[22px] h-[22px] overflow-hidden rounded-full bg-white border-[3px] border-[var(--accent)] shadow-[0_2px_8px_rgba(0,0,0,0.3)] cursor-pointer pointer-events-auto transition-transform outline-none focus:outline-none focus-visible:outline-none select-none";

export const PIN_LABEL_CLASS =
  "absolute left-1/2 top-full -translate-x-1/2 mt-[14px] whitespace-nowrap text-[12px] leading-[1.4] text-[#1a1a1a] bg-[rgba(255,255,255,0.85)] rounded-[3px] px-2 py-1 pointer-events-none select-none";

export const PIN_HALO_SELECTED_CLASS =
  "shadow-[0_2px_8px_rgba(0,0,0,0.3),0_0_0_4px_rgba(var(--viewer-accent-rgb),0.35)]";

export const PIN_HALO_POPUP_CLASS =
  "shadow-[0_2px_8px_rgba(0,0,0,0.3),0_0_0_4px_rgba(var(--viewer-accent-rgb),0.45)]";

export const PIN_DRAG_CLASS =
  "opacity-[0.85] shadow-[0_2px_8px_rgba(0,0,0,0.3),0_4px_16px_rgba(var(--viewer-accent-rgb),0.4)] scale-105";

export const PIN_HOVER_CLASS = "hover:scale-[1.15]";

export const PIN_SELECTED_ORBIT_CLASS =
  "pointer-events-none absolute rounded-full border-2 border-dashed border-[var(--accent)]";

export function composePinBoxShadow({
  isDragging,
  isPlaybackHighlighted,
}: {
  isDragging: boolean;
  isPlaybackHighlighted: boolean;
}): string {
  const dragRing = isDragging ? "0 4px 16px rgba(var(--viewer-accent-rgb), 0.4)" : null;
  const playbackRing = isPlaybackHighlighted
    ? "0 0 0 5px rgba(245,158,11,0.65)"
    : null;

  return [dragRing, playbackRing].filter(Boolean).join(", ") || "none";
}

// Base class — no pointer-events here. Cursor-mode class below contributes the
// pointer-events utility (none vs auto) so we never end up with conflicting
// pointer-events rules in the same className (which would be resolved by CSS
// stylesheet order rather than className order, and `none` would win).
export const PIN_OVERLAY_CLASS = "absolute inset-0 z-[50]";

// Cursor mode classes — applied to the overlay div based on activeTool.
export const PIN_OVERLAY_PLACE_CURSOR_CLASS = "cursor-crosshair pointer-events-auto";
