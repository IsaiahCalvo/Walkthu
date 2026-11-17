"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  autoUpdate,
  arrow,
  flip,
  offset,
  shift,
  useFloating,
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
    () => [
      offset(pinGapPx),
      // Flip to placement="bottom" when the tall popup would overflow the
      // portal root's top edge. shift() remains intentionally absent so side
      // chrome can paint over the popup instead of pushing it.
      flip({ padding: 8 }),
      // A phone has no room to lose: there the full-size pop-up slides
      // sideways to stay on the drawing, clear of the two rails.
      ...(phone
        ? [
            shift({
              padding: 8,
              boundary:
                pinElement?.closest<HTMLElement>(
                  '[data-testid="viewer-viewport"]',
                ) ?? undefined,
            }),
          ]
        : []),
      ...(arrowElement ? [arrow({ element: arrowElement })] : []),
    ],
    [arrowElement, phone, pinElement, pinGapPx],
  );

  const { refs, floatingStyles, context, placement } = useFloating({
    open: true,
    // animationFrame:true recomputes per frame so the popup tracks the pin
    // through canvas zoom/pan, which happens through CSS transforms.
    whileElementsMounted,
    placement: "top",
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
