"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  autoUpdate,
  arrow,
  flip,
  offset,
  shift,
  size,
  useFloating,
} from "@floating-ui/react";

const STABLE_PIN_BASE = 22;

export function getPopupScaleFactors(zoom: number) {
  const safeZoom = Math.max(zoom, 0.01);
  return {
    pinVisualScale: safeZoom > 1 ? Math.sqrt(safeZoom) : safeZoom,
    popupScale: Math.min(safeZoom, 1),
  };
}

export function getPopupTransformOrigin(placement: string, arrowCenter?: { x?: number; y?: number }) {
  const x = arrowCenter?.x === undefined ? "50%" : `${arrowCenter.x}px`;
  const y = arrowCenter?.y === undefined ? "50%" : `${arrowCenter.y}px`;
  if (placement.startsWith("top")) return `${x} 100%`;
  if (placement.startsWith("bottom")) return `${x} 0%`;
  if (placement.startsWith("left")) return `100% ${y}`;
  return `0% ${y}`;
}

export function getPopupPortalRoot(pinElement?: HTMLElement | null) {
  if (typeof document === "undefined") return undefined;
  return pinElement?.closest<HTMLElement>("[data-popup-portal]")
    ?? document.querySelector<HTMLElement>("[data-popup-portal]")
    ?? undefined;
}

export function getPopupViewportBoundary(pinElement: HTMLElement | null) {
  return pinElement?.closest<HTMLElement>('[data-testid="viewer-viewport"]') ?? undefined;
}

export function getPopupVisibleViewportRect(boundary?: HTMLElement, portalRoot?: HTMLElement) {
  const viewport = boundary?.getBoundingClientRect();
  if (!viewport || viewport.width <= 0 || viewport.height <= 0) return undefined;
  const portal = portalRoot?.getBoundingClientRect();
  let left = Math.max(viewport.left, portal?.left ?? viewport.left, 0);
  let right = Math.min(viewport.right, portal?.right ?? viewport.right, window.innerWidth);
  const top = Math.max(viewport.top, portal?.top ?? viewport.top, 0);
  const bottom = Math.min(viewport.bottom, portal?.bottom ?? viewport.bottom, window.innerHeight);
  const floorRail = portalRoot?.querySelector<HTMLElement>('[data-testid="floor-rail"]')?.getBoundingClientRect();
  if (floorRail && floorRail.width > 0) left = Math.max(left, floorRail.right);
  for (const selector of ['[data-testid="global-workspace-panel"]', '[data-testid="pin-sidebar"][data-open="true"]']) {
    const rail = portalRoot?.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
    if (rail && rail.width > 0) right = Math.min(right, rail.left);
  }
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

export function getPopupPositionMiddleware({
  boundary,
  portalRoot,
  pinGapPx,
  arrowElement,
}: {
  boundary?: HTMLElement;
  portalRoot?: HTMLElement;
  pinGapPx: number;
  arrowElement?: SVGSVGElement | null;
}) {
  const overflowOptions = () => ({
    boundary,
    rootBoundary: getPopupVisibleViewportRect(boundary, portalRoot) ?? "viewport" as const,
    padding: 8,
  });
  return [
    offset(pinGapPx),
    flip(overflowOptions),
    shift(() => ({ ...overflowOptions(), crossAxis: true })),
    size(() => ({
      ...overflowOptions(),
      apply({ availableWidth, elements }) {
        elements.floating.style.setProperty("--pin-popup-max-width", `${Math.max(0, availableWidth)}px`);
        elements.floating.style.setProperty("--pin-popup-z-index", window.innerWidth <= 640 ? "76" : "10");
      },
    })),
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
  const { pinVisualScale, popupScale } = getPopupScaleFactors(zoom);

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

  const portalRoot = useMemo(() => getPopupPortalRoot(pinElement), [pinElement]);
  // Intersect this viewport with the fixed rail edges during every position
  // update: on narrow screens the measured viewport can extend behind a rail.
  const boundary = useMemo(
    () => getPopupViewportBoundary(pinElement) ?? portalRoot,
    [pinElement, portalRoot],
  );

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
    () => getPopupPositionMiddleware({ boundary, portalRoot, pinGapPx, arrowElement }),
    [arrowElement, boundary, pinGapPx, portalRoot],
  );

  const { refs, floatingStyles, context, placement, middlewareData } = useFloating({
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

  // After shifting, scale around the arrow rather than the card's center so a
  // zoomed-out popup still points at its pin beside either viewport edge.
  const arrowData = middlewareData.arrow;
  const transformOrigin = getPopupTransformOrigin(placement, arrowElement && arrowData ? {
    x: arrowData.x === undefined ? undefined : arrowData.x + Number(arrowElement.getAttribute("width")) / 2,
    y: arrowData.y === undefined ? undefined : arrowData.y + Number(arrowElement.getAttribute("height")) / 2,
  } : undefined);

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
