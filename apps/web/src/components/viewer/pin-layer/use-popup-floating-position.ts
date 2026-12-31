"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useFloating,
  type Middleware,
  type Placement,
  type RootBoundary,
} from "@floating-ui/react";
import {
  followPanelGlides,
  panelGlideClipRect,
  panelGlideFollowing,
  panelGlideRestingRect,
  rebasePanelGlideFollow,
} from "@/lib/panel-glide";
import { followFrames, onCameraMove } from "@/lib/follow-frames";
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
export const POPUP_OBSTACLE_GAP = 8;
// The card never caps itself shorter than its head, Category and tab rows.
export const POPUP_MIN_MAX_HEIGHT = 160;
export const POPUP_MAX_HEIGHT_VAR = "--popup-max-h";
// Nor narrower than this: on a 320px screen no side of a node had room for
// the full 220px card, so it ran past the screen's edge and hid its Expand
// and Close (#1097). It narrows to the room on its side instead.
export const POPUP_MIN_MAX_WIDTH = 160;
export const POPUP_MAX_WIDTH_VAR = "--popup-max-w";

export type RectBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

export type PopupObstacle = RectBox & {
  side?: "top" | "right" | "bottom" | "left";
};

function rectBoxFromDomRect(rect: DOMRect | DOMRectReadOnly): RectBox {
  return {
    left: rect.left,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * Where a row that slides in comes to rest. It drops in as the card opens, and
 * nothing places the card again once the row stops: measured part way, it left
 * the card's head under the row (KAL-1018).
 */
function restingRect(element: Element): RectBox {
  const rect = rectBoxFromDomRect(element.getBoundingClientRect());
  // The row slides on the `translate` property (markup-chrome.css), as a share
  // of its own height on a phone and in pixels on a desk.
  const down = getComputedStyle(element).translate?.split(" ")[1] ?? "";
  const amount = Number.parseFloat(down);
  if (!Number.isFinite(amount)) return rect;
  const slide = down.endsWith("%") ? (amount / 100) * rect.height : amount;
  return { ...rect, top: rect.top - slide, bottom: rect.bottom - slide };
}

function rectsOverlap(a: RectBox, b: RectBox): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export function getPopupObstacleRects(root?: ParentNode | null): PopupObstacle[] {
  if (!root || typeof root.querySelectorAll !== "function") return [];
  const docks = root.querySelectorAll<HTMLElement>('[data-pinned-tools-dock]');
  const obstacles: PopupObstacle[] = [];
  for (const dock of docks) {
    if (dock.closest("[hidden]")) continue;
    const rect = dock.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const placement = dock.dataset.placement;
    const side =
      placement === "left" || placement === "right" || placement === "top" || placement === "bottom"
        ? placement
        : undefined;
    obstacles.push({ ...rectBoxFromDomRect(rect), side });
  }
  // The tool options row (a picked Node's Category bar, a tool's settings)
  // lies over the top of the plan, so the card keeps clear below it (#526).
  const optionsRows = root.querySelectorAll<HTMLElement>('[data-testid="viewer-tool-subrow"]');
  for (const row of optionsRows) {
    const rect = restingRect(row);
    if (rect.width <= 0 || rect.height <= 0) continue;
    obstacles.push({ ...rect, side: "top" });
  }
  // On a phone the notes and workspace button floats over the plan's top
  // right corner, above the card, so the card keeps clear below it and its
  // Close stays tappable (#587). It has no size where it is hidden.
  const phoneToggles = root.querySelectorAll<HTMLElement>('[data-testid="phone-right-rail-toggle"]');
  for (const toggle of phoneToggles) {
    const rect = toggle.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    obstacles.push({ ...rectBoxFromDomRect(rect), side: "top" });
  }
  return obstacles;
}

/**
 * Computes per-side viewport padding so flip() and shift() keep the Node card
 * inside the viewport, off the Node, and off floating controls (such as the
 * right/left/bottom pinned-tools dock on a phone).
 */
export function computePopupBoundaryPadding({
  viewport,
  floating,
  obstacles,
  margin = POPUP_VIEWPORT_MARGIN,
  obstacleGap = POPUP_OBSTACLE_GAP,
  squeeze = true,
}: {
  viewport: RectBox | null;
  floating: { width: number; height: number };
  obstacles: readonly PopupObstacle[];
  margin?: number;
  obstacleGap?: number;
  /** false for the height cap: it needs the true room, not room bent to fit. */
  squeeze?: boolean;
}): { top: number; right: number; bottom: number; left: number } {
  let top = margin;
  let right = margin;
  let bottom = margin;
  let left = margin;

  if (!viewport || viewport.width <= 0 || viewport.height <= 0 || obstacles.length === 0) {
    return { top, right, bottom, left };
  }

  for (const obs of obstacles) {
    if (obs.width <= 0 || obs.height <= 0 || !rectsOverlap(viewport, obs)) continue;
    const inferredSide =
      obs.side ??
      (obs.height >= obs.width
        ? obs.left + obs.width / 2 >= viewport.left + viewport.width / 2
          ? "right"
          : "left"
        : obs.top + obs.height / 2 >= viewport.top + viewport.height / 2
          ? "bottom"
          : "top");

    if (inferredSide === "right") {
      right = Math.max(right, viewport.right - obs.left + obstacleGap);
    } else if (inferredSide === "left") {
      left = Math.max(left, obs.right - viewport.left + obstacleGap);
    } else if (inferredSide === "bottom") {
      bottom = Math.max(bottom, viewport.bottom - obs.top + obstacleGap);
    } else {
      top = Math.max(top, obs.bottom - viewport.top + obstacleGap);
    }
  }

  if (!squeeze) return { top, right, bottom, left };

  // Never squeeze the safe box narrower or shorter than the floating card
  // itself, so Floating UI never oscillates on ultra-narrow viewports.
  const maxHorizontal = Math.max(margin * 2, viewport.width - floating.width);
  if (left + right > maxHorizontal) {
    const extraLeft = Math.max(0, left - margin);
    const extraRight = Math.max(0, right - margin);
    const availableExtra = Math.max(0, maxHorizontal - margin * 2);
    const totalExtra = extraLeft + extraRight;
    if (totalExtra > 0) {
      const scale = availableExtra / totalExtra;
      left = margin + extraLeft * scale;
      right = margin + extraRight * scale;
    }
  }

  const maxVertical = Math.max(margin * 2, viewport.height - floating.height);
  if (top + bottom > maxVertical) {
    const extraTop = Math.max(0, top - margin);
    const extraBottom = Math.max(0, bottom - margin);
    const availableExtra = Math.max(0, maxVertical - margin * 2);
    const totalExtra = extraTop + extraBottom;
    if (totalExtra > 0) {
      const scale = availableExtra / totalExtra;
      top = margin + extraTop * scale;
      bottom = margin + extraBottom * scale;
    }
  }

  return { top, right, bottom, left };
}

/** The window with the phone keyboard's part of it included. */
function wholeWindow(): RootBoundary {
  if (typeof window === "undefined") return "viewport";
  return { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
}

export function popupPlacementMiddleware({
  gap,
  boundary,
  getBoundaryRect,
  getObstacles,
  getViewportRect,
  scale = 1,
}: {
  gap: number;
  boundary?: HTMLElement;
  /**
   * Where the boundary is drawn right now, when that differs from its box
   * (a side panel's glide is still playing); null to use `boundary` itself.
   */
  getBoundaryRect?: () => RectBox | null;
  getObstacles?: () => readonly PopupObstacle[];
  getViewportRect?: () => RectBox | null;
  /** The card's CSS scale, so its cap is set in its own unscaled pixels. */
  scale?: number;
}): Middleware[] {
  const resolvePadding = (floating: { width: number; height: number }, squeeze = true) => {
    const obstacles = getObstacles?.() ?? [];
    if (obstacles.length === 0) return POPUP_VIEWPORT_MARGIN;
    const viewport =
      getViewportRect?.() ??
      (boundary ? rectBoxFromDomRect(boundary.getBoundingClientRect()) : null);
    return computePopupBoundaryPadding({ viewport, floating, obstacles, squeeze });
  };

  // The card is drawn smaller about the middle of its node's side, but measured
  // at full size: kept inside by that size, a card near one edge was pushed
  // over whatever stands at the other.
  const slidePadding = (state: { placement: Placement; rects: { floating: { width: number; height: number } } }) => {
    const { width, height } = state.rects.floating;
    const padding = resolvePadding({ width: width * scale, height: height * scale });
    const sides = typeof padding === "number" ? { top: padding, right: padding, bottom: padding, left: padding } : padding;
    const across = /^(top|bottom)/.test(state.placement);
    const unseen = ((across ? width : height) * (1 - scale)) / 2;
    return across
      ? { ...sides, left: sides.left - unseen, right: sides.right - unseen }
      : { ...sides, top: sides.top - unseen, bottom: sides.bottom - unseen };
  };

  const boundaryNow = () => {
    const rect = getBoundaryRect?.();
    return rect ? { x: rect.left, y: rect.top, width: rect.width, height: rect.height } : boundary;
  };

  // The phone keyboard lies over the app and never takes room from the card.
  // Placed for the strip above the keys, the card moved, and gave up its height
  // until the note being typed was one line high (KAL-1018). It keeps its place
  // and size, and lib/keyboard-reveal.ts raises it above the keys.
  return [
    offset(gap),
    flip((state) => ({
      padding: resolvePadding(state.rects.floating),
      boundary: boundaryNow(),
      rootBoundary: wholeWindow(),
      fallbackPlacements: POPUP_FALLBACK_PLACEMENTS,
      // Judge a side by the room out from the node only; shift() below keeps
      // the card inside along that side, as Survey clamps its bar.
      crossAxis: false,
      // Survey moves to the next side only when the card fits there; when no
      // side fits, keep the side with the most room.
      fallbackStrategy: "bestFit",
    })),
    // Slide along the node's side only (never across it), so the card stays
    // inside the viewport, off the node, and off the floating tool dock. The
    // default crossAxis:false is what keeps it from sliding over the node.
    shift((state) => ({
      padding: slidePadding(state),
      boundary: boundaryNow(),
      rootBoundary: wholeWindow(),
    })),
    // On a short screen (a phone held sideways, a small phone) no side had
    // room for the full card: its head slid under the tool options row and
    // its Notes tab under the pinned tools bar. The card is capped to the room
    // on its side, and its tab body gives up the height (popup-styles.ts).
    size((state) => ({
      padding: resolvePadding(state.rects.floating, false),
      boundary: boundaryNow(),
      rootBoundary: wholeWindow(),
      apply({ availableHeight, availableWidth, elements }) {
        const style = (elements.floating as HTMLElement | undefined)?.style;
        if (!style || typeof style.setProperty !== "function") return;
        const unscale = Math.max(scale, 0.01);
        const cap = Math.max(POPUP_MIN_MAX_HEIGHT, Math.floor(availableHeight / unscale));
        style.setProperty(POPUP_MAX_HEIGHT_VAR, `${cap}px`);
        if (Number.isFinite(availableWidth)) {
          const widthCap = Math.max(POPUP_MIN_MAX_WIDTH, Math.floor(availableWidth / unscale));
          style.setProperty(POPUP_MAX_WIDTH_VAR, `${widthCap}px`);
        }
      },
    })),
  ];
}

/**
 * autoUpdate only re-places the card when its node moves. A side panel's
 * glide also moves the edges the card keeps inside, so this re-places it on
 * every frame of a glide on `boundary`, and once more when the glide ends.
 * Returns the stop.
 */
export function followPanelGlide(boundary: Element, update: () => void): () => void {
  if (typeof requestAnimationFrame !== "function") return () => {};
  let gliding = false;
  const follower = followFrames(() => {
    const now = panelGlideClipRect(boundary) !== null;
    if (now || gliding) update();
    if (now) follower.wake();
    gliding = now;
  });
  return follower.stop;
}

type Reference = Parameters<typeof autoUpdate>[0];

/**
 * Re-places the card whenever its node has moved: the plan moves by a CSS
 * transform, which sends no event. As autoUpdate's `animationFrame`, which
 * looks in every frame for as long as the card is open; this rests when
 * nothing moves. Returns the stop.
 */
export function followReference(reference: Reference, update: () => void): () => void {
  let last = reference.getBoundingClientRect();
  const follower = followFrames(() => {
    const now = reference.getBoundingClientRect();
    if (now.x === last.x && now.y === last.y && now.width === last.width && now.height === last.height) return;
    last = now;
    follower.wake();
    update();
  });
  const node = reference instanceof Element ? reference : reference.contextElement;
  const stopCamera = node ? onCameraMove(node, follower.wake) : () => {};
  return () => {
    stopCamera();
    follower.stop();
  };
}

/** Lets the card take its own size again, so flip() measures all of it. */
export function clearPopupCaps(floating: HTMLElement) {
  floating.style.removeProperty(POPUP_MAX_HEIGHT_VAR);
  floating.style.removeProperty(POPUP_MAX_WIDTH_VAR);
}

/**
 * The card's height cap is set from the room it had at the last placement.
 * On an iPhone the phone keyboard shrinks the visual viewport, so a card
 * capped while typing kept that short height after the keyboard went down,
 * and flip() then judged sides by the short card: it left its side for one
 * below the node, cut off by the bottom bar (simulator, Dec 22). When the
 * visual viewport changes size, the caps are cleared so the card is measured
 * at its own height and placed again. Returns the stop.
 */
export function followViewportResize(floating: HTMLElement, update: () => void): () => void {
  const viewport = typeof window !== "undefined" ? window.visualViewport : null;
  if (!viewport) return () => {};
  let height = viewport.height;
  const onResize = () => {
    if (Math.abs(viewport.height - height) < 1) return;
    height = viewport.height;
    clearPopupCaps(floating);
    update();
  };
  viewport.addEventListener("resize", onResize);
  return () => viewport.removeEventListener("resize", onResize);
}

export function usePopupFloatingPosition({
  pinElement,
  zoom,
  stage,
}: {
  pinElement: HTMLElement | null;
  zoom: number;
  /** The card's size step (compact, full). */
  stage: string;
}) {
  const phone = usePhoneWidth();
  const { pinVisualScale, popupScale } = getPopupScaleFactors(zoom, phone);

  // Virtual reference for Floating UI. Returns a square at the pin's visual
  // center sized to match the pin's actual on-screen size. Hover scale is
  // intentionally excluded so the popup does not wobble as the pin hovers.
  // The card, once mounted. While a side panel glides the drawing, the card
  // glides with its Node on the same timeline (lib/panel-glide.ts), so the
  // card is placed against where its Node will rest, not where it is drawn.
  const cardRef = useRef<HTMLElement | null>(null);
  const [card, setCard] = useState<HTMLElement | null>(null);
  const stableReference = useMemo(() => {
    if (!pinElement) return null;
    const size = STABLE_PIN_BASE * pinVisualScale;
    const half = size / 2;
    return {
      contextElement: pinElement,
      getBoundingClientRect: () => {
        const r = panelGlideFollowing(cardRef.current)
          ? panelGlideRestingRect(pinElement)
          : pinElement.getBoundingClientRect();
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

  // The drawing's viewport. While a side panel glides, its box already has
  // its new edges but it is still drawn on the old ones (lib/panel-glide.ts),
  // and the drawing glides with it; the card keeps inside where it is drawn,
  // so it follows its node the whole way (tester on PR 910).
  const boundary = useMemo(
    () => pinElement?.closest<HTMLElement>('[data-testid="viewer-viewport"]') ?? undefined,
    [pinElement],
  );

  // Memoized so useFloating does not re-initialize each render: that would
  // create a render feedback loop.
  const whileElementsMounted = useCallback(
    (
      reference: Parameters<typeof autoUpdate>[0],
      floating: HTMLElement,
      updateFn: () => void,
    ) => {
      const stop = autoUpdate(reference, floating, updateFn);
      const stopReference = followReference(reference, updateFn);
      const stopFollowing = boundary ? followPanelGlide(boundary, updateFn) : () => {};
      const stopViewport = followViewportResize(floating, updateFn);
      return () => {
        stopViewport();
        stopFollowing();
        stopReference();
        stop();
      };
    },
    [boundary],
  );

  const middleware = useMemo(() => {
    const portalScope =
      boundary?.closest<HTMLElement>("[data-popup-portal]") ??
      pinElement?.closest<HTMLElement>("[data-popup-portal]") ??
      portalRoot;

    // A card gliding with its Node is placed for where the glide ends, so it
    // keeps inside the viewport's new edges; else inside where it is drawn.
    const gliding = () =>
      boundary && !panelGlideFollowing(cardRef.current) ? panelGlideClipRect(boundary) : null;
    return popupPlacementMiddleware({
      gap: pinGapPx,
      boundary,
      getBoundaryRect: gliding,
      scale: popupScale,
      getObstacles: () => getPopupObstacleRects(portalScope),
      getViewportRect: () =>
        boundary
          ? (gliding() ?? rectBoxFromDomRect(boundary.getBoundingClientRect()))
          : typeof window !== "undefined"
            ? {
                left: 0,
                top: 0,
                right: window.innerWidth,
                bottom: window.innerHeight,
                width: window.innerWidth,
                height: window.innerHeight,
              }
            : null,
    });
  }, [boundary, pinElement, pinGapPx, popupScale, portalRoot]);

  const { refs, floatingStyles, placement, update, x, y } = useFloating({
    open: true,
    // Looks again in every frame that moves, so the popup tracks the pin
    // through canvas zoom/pan, which happens through CSS transforms.
    whileElementsMounted,
    placement: POPUP_PLACEMENT,
    middleware,
  });

  const setFloatingRef = useCallback(
    (element: HTMLDivElement | null) => {
      refs.setFloating(element);
      cardRef.current = element;
      setCard(element);
    },
    [refs],
  );

  // A card that grows (a tab opens, a first photo lands) was measured under
  // the cap the small card was given, so flip() took it for a fit above its
  // Node and hid the photo with free room below. Measure it whole again;
  // usePopupGlide cross-fades the change of side before the next paint.
  const placedStage = useRef(stage);
  useLayoutEffect(() => {
    if (placedStage.current === stage) return;
    placedStage.current = stage;
    if (!cardRef.current) return;
    clearPopupCaps(cardRef.current);
    update();
  }, [stage, update]);

  useEffect(() => {
    if (!card || !pinElement) return;
    return followPanelGlides(card, pinElement);
  }, [card, pinElement]);

  // A new place written mid-glide: glide on to it from the same moment, in
  // the same frame, so the card never jumps (Walkthu #932).
  useLayoutEffect(() => {
    const node = cardRef.current;
    if (node && panelGlideFollowing(node)) rebasePanelGlideFollow(node);
  }, [x, y]);

  // Floating UI requires virtual references to be set via
  // setPositionReference; elements.reference only accepts real DOM nodes.
  useEffect(() => {
    refs.setPositionReference(stableReference);
  }, [refs, stableReference]);

  // Anchor the CSS scale on the side closest to the pin so the popup grows or
  // shrinks away from the pin and preserves the visual offset.
  const transformOrigin = getPopupTransformOrigin(placement);

  return {
    floatingStyles,
    portalRoot,
    popupScale,
    setFloatingRef,
    transformOrigin,
  };
}
