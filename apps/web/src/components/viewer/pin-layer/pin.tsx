"use client";
import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import { usePinDrag } from "./pin-drag";
import { PIN_CIRCLE_CLASS, PIN_DRAG_CLASS } from "./pin-layer-styles";
// Pin sizing strategy: proportional with the outer zoom layer on zoom-out
// (counterScale = 1, pin shrinks naturally with the floor plan); sub-linear
// on zoom-in (counterScale = 1/sqrt(zoom), pin grows by sqrt(zoom) instead
// of full zoom). User feedback: zoom-out scaling looked right, zoom-in was
// either too big (full proportional) or too small (constant 22px). Sqrt is
// the middle ground and also halves the bilinear upscale factor at zoom-in
// for visibly less blur.
import { pinScreenStyle } from "./pin-coords";
import type { PinLayerAction } from "./pin-state";
import { updateNodeAction } from "@/app/actions";

export type PinProps = {
  pinId: string;
  title: string;
  xPct: number;
  yPct: number;
  pageIndex: number;
  floorId: string;
  isSelected: boolean;
  isPopupOpen: boolean;
  isDragging: boolean;
  dragEnabled: boolean; // (activeTool in select|pan|place-node) per D-08
  activeTool: import("../viewer-toolbar").ToolId;
  dispatch: Dispatch<PinLayerAction>;
  /** Called when the pin's DOM element mounts/unmounts so <PinLayer> can anchor popups and tooltips. */
  onPinMount: (pinId: string, el: HTMLElement | null) => void;
  /** Called when activeTool === "eraser" and user clicks the pin. D-13 routing. */
  onEraserClick?: (pinId: string) => void;
  /**
   * Current canvas zoom (transform.scale from the outer zoom layer). The pin
   * itself scales naturally with the zoom layer for proportional sizing.
   * `zoom` is used only by the drag-move handler: pointer dx/dy come in
   * screen-space pixels, but the pin lives inside a CSS-transformed parent,
   * so the pre-transform inline-style delta has to be dx/zoom, dy/zoom for
   * the pin to track the cursor 1:1 at any zoom level.
   */
  zoom?: number;
};

export function Pin({
  pinId,
  title,
  xPct,
  yPct,
  pageIndex,
  floorId,
  isSelected,
  isPopupOpen,
  isDragging,
  dragEnabled,
  activeTool,
  dispatch,
  onPinMount,
  onEraserClick,
  zoom = 1,
}: PinProps) {
  const elRef = useRef<HTMLDivElement>(null);
  // React-tracked hover so we can compose `transform` inline. Tailwind hover
  // utilities can't combine with the inline counter-scale (same property,
  // last write wins).
  const [isHovered, setIsHovered] = useState(false);

  // RESEARCH.md Pitfall 4: browser fires onClick after onDoubleClick in sequence.
  // Without this flag, the onClick handler would immediately close the popup that
  // onDoubleClick just opened (the popup-open dispatch + render + click sequence
  // can race within a single 350ms window). Set the flag in onDoubleClick and
  // suppress onClick's popup-close logic for 350ms.
  const justDoubleClickedRef = useRef(false);

  // Report the pin element to PinLayer so Popup + PinHoverTooltip can anchor to it.
  const reportMount = useCallback(
    (el: HTMLDivElement | null) => {
      // Keep our internal ref in sync
      (elRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
      onPinMount(pinId, el);
    },
    [pinId, onPinMount],
  );

  // Cleanup: unmount signal when pinId changes or component unmounts.
  useEffect(() => {
    return () => {
      onPinMount(pinId, null);
    };
  }, [pinId, onPinMount]);

  usePinDrag(elRef, pinId, dragEnabled, {
    onDragStart: () => {
      dispatch({ type: "DRAG_STARTED", pinId });
    },
    onDragMove: (_id, dx, dy) => {
      // Inline style mutation during drag — React doesn't track this, so it's
      // cheap (no re-render per frame). Cleared on DRAG_ENDED.
      //
      // dx/dy are screen-space pointer pixels, but the pin lives inside the
      // outer zoom layer's `transform: scale(zoom)`. CSS percentages resolve
      // against the parent's PRE-transform width, so xPct*100% is in pre-
      // transform pixels too. Adding raw screen-space dx would overshoot the
      // cursor by a factor of `zoom` at zoom > 1 (and undershoot at zoom < 1
      // — the user's "node not following cursor at different zoom" report).
      // Dividing by `zoom` puts the delta back in pre-transform pixels so
      // post-transform the pin tracks the cursor 1:1.
      const safeZoom = Math.max(zoom, 0.01);
      const target = elRef.current;
      if (target) {
        target.style.left = `calc(${xPct * 100}% + ${dx / safeZoom}px)`;
        target.style.top = `calc(${yPct * 100}% + ${dy / safeZoom}px)`;
      }
    },
    onDragEnd: async (_id, dx, dy) => {
      const wrapper = elRef.current?.closest<HTMLElement>("[data-page-key]");
      if (!wrapper) {
        console.warn("[pin:drag:end] no [data-page-key] ancestor — bailing", { pinId });
        dispatch({ type: "DRAG_ENDED" });
        clearInlineStyles();
        return;
      }
      const rect = wrapper.getBoundingClientRect();
      // Clamp so the pin's full 22px circle stays inside the canvas. Use
      // offsetWidth/offsetHeight (pre-transform CSS size) so the boundary is
      // 11/wrapper.offsetWidth in xPct units regardless of zoom.
      const halfXFrac = wrapper.offsetWidth > 0 ? 11 / wrapper.offsetWidth : 0;
      const halfYFrac = wrapper.offsetHeight > 0 ? 11 / wrapper.offsetHeight : 0;
      const rawXPct = clamp01(xPct + dx / rect.width);
      const rawYPct = clamp01(yPct + dy / rect.height);
      const newXPct = Math.max(halfXFrac, Math.min(1 - halfXFrac, rawXPct));
      const newYPct = Math.max(halfYFrac, Math.min(1 - halfYFrac, rawYPct));
      console.log("[pin:drag:end] computed", {
        pinId,
        priorXPct: xPct,
        priorYPct: yPct,
        dx,
        dy,
        newXPct,
        newYPct,
        rect: { w: Math.round(rect.width), h: Math.round(rect.height) },
      });

      // Plan 03-09: dispatch optimistic position BEFORE the await so the next
      // render of <PinOverlay> passes the new xPct/yPct as props. Without this,
      // updateNodeAction (which no longer revalidates the route) leaves the
      // client-side initialData.nodes stale until full reload, and clearInlineStyles
      // would write the OLD prop % back — visually snapping the pin to its origin.
      dispatch({ type: "NODE_POSITION_OPTIMISTIC", pinId, xPct: newXPct, yPct: newYPct });
      dispatch({ type: "DRAG_ENDED" });
      clearInlineStyles(newXPct, newYPct);

      const result = await updateNodeAction({ nodeId: pinId, xPct: newXPct, yPct: newYPct, pageIndex, floorId });
      console.log("[pin:drag:end] server result", { pinId, ok: result.ok, reason: result.ok ? null : (result as { reason?: string }).reason });
    },
  });

  function clearInlineStyles(overrideXPct?: number, overrideYPct?: number) {
    // Set inline left/top back to the React-prop-derived percentage rather than
    // blanking them. Blank inline styles resolve to `auto` (= 0) and React's
    // virtual-DOM diff doesn't re-apply `style={circleStyle}` because the
    // virtual `style.left` already matches the prop (no diff = no DOM update).
    // Result: pin would visually snap to (0,0) on drag end. Surfaced during
    // Plan 03-09 manual verification.
    //
    // After a drag-end we pass the optimistic coords explicitly so the inline
    // style matches the position the optimistic state will render to on the
    // next React commit (avoids a one-frame snap-back to the stale prop %).
    const effectiveX = overrideXPct ?? xPct;
    const effectiveY = overrideYPct ?? yPct;
    const pctLeft = `${effectiveX * 100}%`;
    const pctTop = `${effectiveY * 100}%`;
    const target = elRef.current;
    if (target) {
      target.style.left = pctLeft;
      target.style.top = pctTop;
    }
  }

  function onClick(e: React.MouseEvent) {
    e.stopPropagation();

    // D-13: eraser tool — route to smart-delete handler; parent decides silent vs confirm.
    if (activeTool === "eraser") {
      onEraserClick?.(pinId);
      return;
    }

    // RESEARCH.md Pitfall 4: suppress the post-dblclick single-click action for 350ms.
    if (justDoubleClickedRef.current) return;
    if (isPopupOpen) {
      // D-02: single-click on a pin whose popup is already open closes it.
      dispatch({ type: "POPUP_CLOSED", pinId });
      return;
    }
    dispatch({ type: "PIN_SELECTED", pinId });
  }

  function onDoubleClick(e: React.MouseEvent) {
    e.stopPropagation();
    // Set the flag so the trailing onClick (fired by the browser right after
    // dblclick) does NOT immediately close the popup we're about to open.
    justDoubleClickedRef.current = true;
    setTimeout(() => {
      justDoubleClickedRef.current = false;
    }, 350);
    dispatch({ type: "POPUP_OPENED", pinId });
  }

  // Bypass Tailwind shadow-utility conflict (base shadow vs halo shadow share the
  // same property; cascade order — not className order — picks the winner). Build
  // the box-shadow inline so the chosen halo always wins.
  const baseShadow = "0 2px 8px rgba(0,0,0,0.3)";
  const haloRing = isPopupOpen
    ? "0 0 0 4px rgba(59,130,246,0.45)"
    : isSelected
      ? "0 0 0 4px rgba(59,130,246,0.35)"
      : null;
  const dragRing = isDragging ? "0 4px 16px rgba(59,130,246,0.4)" : null;
  const boxShadow = [baseShadow, haloRing, dragRing].filter(Boolean).join(", ");
  const dragClass = isDragging ? PIN_DRAG_CLASS : "";

  // Sub-linear counter-scale: identity on zoom-out (zoom <= 1) so the pin
  // shrinks proportionally with the floor plan (user-confirmed good); on
  // zoom-in (zoom > 1) divide by sqrt(zoom) so the pin grows by sqrt(zoom)
  // on screen instead of full zoom. Hover layers a 1.15x scale on top of
  // that. Visual screen size = 22 * (hover ? 1.15 : 1) * (zoom <= 1 ? zoom
  // : sqrt(zoom)). Examples: zoom=0.5 → 11px; zoom=1 → 22px; zoom=2 → 31px;
  // zoom=4 → 44px; zoom=8 → 62px (vs. fully proportional 176px).
  const safeZoom = Math.max(zoom, 0.01);
  const zoomCompensation = safeZoom > 1 ? 1 / Math.sqrt(safeZoom) : 1;
  const hoverFactor = isHovered && !isDragging ? 1.15 : 1;
  const composedScale = hoverFactor * zoomCompensation;
  const composedTransform = `translate(-50%, -50%) scale(${composedScale})`;

  const circleStyle = {
    ...pinScreenStyle({ xPct, yPct }),
    boxShadow,
    transform: composedTransform,
  };

  if (typeof window !== "undefined") {
    console.log("[pin:render]", {
      pinId,
      xPct,
      yPct,
      isSelected,
      isPopupOpen,
      isDragging,
      isHovered,
      zoom: Number(safeZoom.toFixed(3)),
      zoomCompensation: Number(zoomCompensation.toFixed(3)),
      composedScale: Number(composedScale.toFixed(3)),
      // Visual on-screen size (CSS box × composedScale × outer-zoom).
      visualPx: Math.round(22 * composedScale * safeZoom),
    });
  }

  return (
    <div
      ref={reportMount}
      data-pin-id={pinId}
      data-no-pan
      role="button"
      aria-label={`Pin ${title}`}
      tabIndex={-1}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`${PIN_CIRCLE_CLASS} ${dragClass}`.trim()}
      style={circleStyle}
    />
  );
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}
