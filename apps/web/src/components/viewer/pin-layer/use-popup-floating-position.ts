"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  autoUpdate,
  arrow,
  flip,
  offset,
  shift,
  useFloating,
  type Middleware,
  type Placement,
} from "@floating-ui/react";
import { usePhoneWidth } from "../use-phone-width";

const STABLE_PIN_BASE = 22;

// A pop-up shrinks with the drawing when zoomed out, so it stays near its
// node, but no further than this: a new plan opens near 60% zoom, where a
// pop-up at full shrink had 7 px words nobody could read (KAL-786).
export const MIN_POPUP_SCALE = 0.85;

export function getPopupScaleFactors(zoom: number, phone = false) {
  const safeZoom = Math.max(zoom, 0.01);
  return {
    pinVisualScale: safeZoom,
    // A whole page on a phone sits near 25% zoom; a pop-up shrunk to match
    // can't be read or tapped, so on a phone it keeps its full size.
    popupScale: phone ? 1 : Math.min(Math.max(safeZoom, MIN_POPUP_SCALE), 1),
  };
}

export function getPopupTransformOrigin(placement: string) {
  if (placement.startsWith("top")) return "50% 100%";
  if (placement.startsWith("bottom")) return "50% 0%";
  if (placement.startsWith("left")) return "100% 50%";
  return "0% 50%";
}

export function getPopupPortalRoot() {
  if (typeof document === "undefined") return undefined;
  return document.querySelector<HTMLElement>("[data-popup-portal]") ?? undefined;
}

// Survey's rule for the bar over a picked mark and the marker tap card
// (src/utils/selectionQuickBar.js, computeSelectionQuickBarPosition): above
// the node and centred on it; below when there is no room above; then to the
// right, then to the left. It stays 10px inside the drawing's viewport and
// never covers the node it belongs to (Muse, 2026-11-25: the card hid the
// plan's title and the room label beside a node just placed).
export const POPUP_PLACEMENT: Placement = "top";
export const POPUP_FALLBACK_PLACEMENTS: Placement[] = ["bottom", "right", "left"];
export const POPUP_VIEWPORT_MARGIN = 10;

export function popupPlacementMiddleware({
  gap,
  boundary,
  arrowElement,
}: {
  gap: number;
  boundary?: HTMLElement;
  arrowElement?: SVGSVGElement | null;
}): Middleware[] {
  return [
    offset(gap),
    flip({
      padding: POPUP_VIEWPORT_MARGIN,
      boundary,
      fallbackPlacements: POPUP_FALLBACK_PLACEMENTS,
      // Judge a side by the room out from the node only; shift() below keeps
      // the card inside along that side, as Survey clamps its bar.
      crossAxis: false,
      // Survey moves to the next side only when the card fits there; when no
      // side fits, keep the side with the most room.
      fallbackStrategy: "bestFit",
    }),
    // Slide along the node's side only (never across it), so the card stays
    // inside the viewport and off the node. The default crossAxis:false is
    // what keeps it from sliding over the node.
    shift({ padding: POPUP_VIEWPORT_MARGIN, boundary }),
    ...(arrowElement ? [arrow({ element: arrowElement })] : []),
  ];
}

export function usePopupFloatingPosition({
  pinElement,
  zoom,
}: {
  pinElement: HTMLElement | null;
  zoom: number;
}) {
  const [arrowElement, setArrowElement] = useState<SVGSVGElement | null>(null);
  const phone = usePhoneWidth();
  const { pinVisualScale, popupScale } = getPopupScaleFactors(zoom, phone);

  // Virtual reference for Floating UI. Returns a square at the pin's visual
  // center sized to match the pin's actual on-screen size. Hover scale is
  // intentionally excluded so the popup does not wobble as the pin hovers.
  const stableReference = useMemo(() => {
    if (!pinElement) return null;
    const size = STABLE_PIN_BASE * pinVisualScale;
    const half = size / 2;
    return {
      contextElement: pinElement,
      getBoundingClientRect: () => {
        const r = pinElement.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        return {
          x: cx - half,
          y: cy - half,
          left: cx - half,
          top: cy - half,
          right: cx + half,
          bottom: cy + half,
          width: size,
          height: size,
          toJSON() {
            return this;
          },
        } as DOMRect;
      },
    };
  }, [pinElement, pinVisualScale]);

  // The walkthrough's outer flex container is marked with [data-popup-portal].
  // Keeping the popup inside that clipped root prevents it from extending over
  // the tab strip, header, or screen edges while allowing local chrome to paint
  // above it via z-index.
  const portalRoot = useMemo<HTMLElement | undefined>(() => getPopupPortalRoot(), []);

  // Gap from pin scales with the pin's visual size. Pin at 22px -> 8px gap;
  // pin at 11px (zoom 0.5) -> 4px; pin at 38px (zoom 3) -> about 14px.
  const pinGapPx = 8 * pinVisualScale;

  // Memoized so useFloating does not re-initialize each render. With
  // animationFrame:true, that would create a render feedback loop.
  const whileElementsMounted = useCallback(
    (
      reference: Parameters<typeof autoUpdate>[0],
      floating: HTMLElement,
      updateFn: () => void,
    ) => autoUpdate(reference, floating, updateFn, { animationFrame: true }),
    [],
  );

  const middleware = useMemo(
    () =>
      popupPlacementMiddleware({
        gap: pinGapPx,
        boundary:
          pinElement?.closest<HTMLElement>('[data-testid="viewer-viewport"]') ??
          undefined,
        arrowElement,
      }),
    [arrowElement, pinElement, pinGapPx],
  );

  const { refs, floatingStyles, context, placement } = useFloating({
    open: true,
    // animationFrame:true recomputes per frame so the popup tracks the pin
    // through canvas zoom/pan, which happens through CSS transforms.
    whileElementsMounted,
    placement: POPUP_PLACEMENT,
    middleware,
  });

  const setFloatingRef = useCallback(
    (element: HTMLDivElement | null) => {
      refs.setFloating(element);
    },
    [refs],
  );

  // Floating UI requires virtual references to be set via
  // setPositionReference; elements.reference only accepts real DOM nodes.
  useEffect(() => {
    refs.setPositionReference(stableReference);
  }, [refs, stableReference]);

  // Anchor the CSS scale on the side closest to the pin so the popup grows or
  // shrinks away from the pin and preserves the visual offset.
  const transformOrigin = getPopupTransformOrigin(placement);

  return {
    context,
    floatingStyles,
    portalRoot,
    popupScale,
    setArrowElement,
    setFloatingRef,
    transformOrigin,
  };
}
