"use client";
import { useRef, useState, useTransition, type Dispatch } from "react";
import { Pin } from "./pin";
import { tapToCanonical } from "./pin-coords";
import { PIN_OVERLAY_CLASS, PIN_OVERLAY_PLACE_CURSOR_CLASS } from "./pin-layer-styles";
import {
  MARQUEE_MIN_DRAG_PX,
  getMarqueeDirection,
  getMarqueeRect,
  resolveMarqueeHits,
  type MarqueeDirection,
  type MarqueeRect,
  type MarqueeSelectable,
} from "./marquee-selection";
import { createNodeAction } from "@/app/actions";
import type { PinLayerAction, PinLayerState } from "./pin-state";
import type { ToolId } from "../viewer-toolbar";
import type { NodeRecord } from "@/lib/walkthroughs";

export type PinOverlayProps = {
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  nodes: NodeRecord[];       // already filtered to (floorId, pageIndex) by parent
  state: PinLayerState;
  dispatch: Dispatch<PinLayerAction>;
  /** Callback for pin DOM element mount/unmount — passed through to each <Pin>. */
  onPinMount: (pinId: string, el: HTMLElement | null) => void;
  /** Called when activeTool === "eraser" and user clicks a pin. Routes to smart-delete in PinLayer. */
  onEraserClick?: (pinId: string) => void;
  /** Canvas zoom passed to <Pin> for counter-scale (keeps pins sharp at any zoom). */
  zoom?: number;
};

const PIN_TOOLS: ReadonlySet<ToolId> = new Set(["select", "pan", "place-node"] as ToolId[]);

type MarqueeDragState = {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  pointerId: number;
  active: boolean;
};

export function PinOverlay({
  walkthroughId,
  floorId,
  pageIndex,
  nodes,
  state,
  dispatch,
  onPinMount,
  onEraserClick,
  zoom = 1,
}: PinOverlayProps) {
  const [, startTransition] = useTransition();
  const [marquee, setMarquee] = useState<{
    rect: MarqueeRect;
    direction: MarqueeDirection;
  } | null>(null);
  const marqueeDragRef = useRef<MarqueeDragState | null>(null);
  const isPlaceMode = state.activeTool === "place-node";
  const isEraserMode = state.activeTool === "eraser";
  const dragEnabled = PIN_TOOLS.has(state.activeTool);  // D-08

  // Cursor class for the overlay div — pointer-events must be auto when pins are clickable.
  const cursorClass = isPlaceMode
    ? PIN_OVERLAY_PLACE_CURSOR_CLASS                   // cursor-crosshair pointer-events-auto
    : isEraserMode
      ? "cursor-pointer pointer-events-auto"           // D-13: eraser clicks pins
      : state.activeTool === "select"
        ? "cursor-default pointer-events-auto"
      : "pointer-events-none";                         // other tools: pass through

  function pointInOverlay(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function buildNodeSelectables(overlay: HTMLElement): MarqueeSelectable[] {
    const overlayRect = overlay.getBoundingClientRect();
    return nodes.map((node) => {
      const pinEl = overlay.querySelector<HTMLElement>(
        `[data-pin-id="${CSS.escape(node.id)}"]`,
      );
      if (pinEl) {
        const pinRect = pinEl.getBoundingClientRect();
        return {
          id: node.id,
          bounds: {
            left: pinRect.left - overlayRect.left,
            top: pinRect.top - overlayRect.top,
            right: pinRect.right - overlayRect.left,
            bottom: pinRect.bottom - overlayRect.top,
          },
        };
      }

      const radius = 11 * (zoom > 1 ? Math.sqrt(zoom) : zoom);
      const centerX = node.xPct * overlayRect.width;
      const centerY = node.yPct * overlayRect.height;
      return {
        id: node.id,
        bounds: {
          left: centerX - radius,
          top: centerY - radius,
          right: centerX + radius,
          bottom: centerY + radius,
        },
      };
    });
  }

  function commitMarqueeSelection(overlay: HTMLElement, drag: MarqueeDragState) {
    const marqueeRect = getMarqueeRect(drag);
    const direction = getMarqueeDirection(drag);
    const pinIds = resolveMarqueeHits({
      marqueeRect,
      direction,
      items: buildNodeSelectables(overlay),
    });
    dispatch({ type: "MARQUEE_SELECTION_REPLACED", pinIds });
    dispatch({ type: "POPUPS_ALL_CLOSED" });
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    console.log("[pin:overlay:up]", {
      button: e.button,
      activeTool: state.activeTool,
      isPlaceMode,
      dragPinId: state.dragPinId,
      floorId,
      pageIndex,
      clientX: e.clientX,
      clientY: e.clientY,
    });
    if (e.button !== 0) return;
    const activeMarquee = marqueeDragRef.current;
    if (activeMarquee) {
      marqueeDragRef.current = null;
      setMarquee(null);
      try {
        e.currentTarget.releasePointerCapture(activeMarquee.pointerId);
      } catch {
        // Pointer capture is optional in older browser/test environments.
      }
      if (activeMarquee.active) {
        commitMarqueeSelection(e.currentTarget, activeMarquee);
        return;
      }
    }
    if (state.dragPinId !== null) return;      // dragging a pin — drag handler owns the up event

    // D-07: if landing on existing pin while place-node is active, open that pin's popup.
    const pinHit = (e.target as Element).closest("[data-pin-id]");
    if (pinHit) {
      console.log("[pin:overlay:up] pin-hit, returning");
      return;                         // pin onClick will handle it
    }

    // D-13: eraser tool empty-canvas clicks do nothing.
    if (state.activeTool === "eraser") return;

    // D-23 partial: empty-canvas click clears any selection and closes all popups.
    if (!isPlaceMode) {
      console.log("[pin:overlay:up] not-place-mode, deselecting");
      dispatch({ type: "PIN_DESELECTED" });
      dispatch({ type: "POPUPS_ALL_CLOSED" });
      return;
    }

    // place-node + empty canvas: place a new pin via D-03 (pointerup, not pointerdown).
    const coord = tapToCanonical(e.clientX, e.clientY);
    console.log("[pin:overlay:up] tapToCanonical", coord);
    if (!coord) return;
    if (coord.floorId !== floorId || coord.pageIndex !== pageIndex) {
      console.log("[pin:overlay:up] floor/page mismatch", { coord, expected: { floorId, pageIndex } });
      return;
    }

    // Clamp coords so the pin's full circle stays within the page bounds.
    // Pin radius is 11 CSS-px; offsetWidth/offsetHeight give the wrapper's
    // pre-transform size, so 11/offsetWidth is the radius as an xPct fraction.
    const wrapper = document.querySelector<HTMLElement>(
      `[data-page-key="${CSS.escape(`${floorId}:${pageIndex}`)}"]`,
    );
    if (wrapper && wrapper.offsetWidth > 0 && wrapper.offsetHeight > 0) {
      const halfXFrac = 11 / wrapper.offsetWidth;
      const halfYFrac = 11 / wrapper.offsetHeight;
      coord.xPct = Math.max(halfXFrac, Math.min(1 - halfXFrac, coord.xPct));
      coord.yPct = Math.max(halfYFrac, Math.min(1 - halfYFrac, coord.yPct));
      console.log("[pin:overlay:up] clamped to bounds", {
        clamped: { xPct: coord.xPct, yPct: coord.yPct },
        halfXFrac,
        halfYFrac,
      });
    }

    startTransition(async () => {
      console.log("[pin:overlay:up] calling createNodeAction", coord);
      const result = await createNodeAction({
        walkthroughId,
        floorId: coord.floorId,
        pageIndex: coord.pageIndex,
        xPct: coord.xPct,
        yPct: coord.yPct,
      });
      console.log("[pin:overlay:up] createNodeAction result", result);
      if (result.ok) {
        // createNodeAction no longer revalidates the route. Add the node to
        // client-side state so the pin appears immediately at the click coord
        // without a route restream that shifts every other pin by a pixel.
        dispatch({
          type: "OPTIMISTIC_NODE_ADDED",
          node: {
            id: result.node.id,
            floor_id: result.node.floorId,
            title: result.node.title,
            pageIndex: result.node.pageIndex,
            xPct: result.node.xPct,
            yPct: result.node.yPct,
            updated_at: result.node.updatedAt,
          },
        });
        dispatch({ type: "PIN_CREATED_OPEN_POPUP", nodeId: result.node.id });
      }
    });
  }

  if (typeof window !== "undefined" && pageIndex === 0) {
    // Render-tracer (page 0 only to avoid spam): logs whenever the overlay re-renders.
    console.log("[pin:overlay:render]", { floorId, pageIndex, activeTool: state.activeTool, isPlaceMode, cursorClass });
    // DOM probe — fires on next microtask once portaled.
    queueMicrotask(() => {
      const overlays = document.querySelectorAll<HTMLElement>('[data-testid="pin-overlay"]');
      const first = overlays[0];
      if (first) {
        const r = first.getBoundingClientRect();
        const parent = first.parentElement;
        const cs = window.getComputedStyle(first);
        console.log("[pin:overlay:dom]", {
          count: overlays.length,
          parent: parent ? `${parent.tagName.toLowerCase()}#${parent.id}[data-page-key=${parent.dataset?.pageKey ?? ""}]` : null,
          rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
          pointerEvents: cs.pointerEvents,
          zIndex: cs.zIndex,
          position: cs.position,
          display: cs.display,
        });
      } else {
        console.log("[pin:overlay:dom] NO overlay element in DOM");
      }
    });
  }
  return (
    <div
      data-testid="pin-overlay"
      className={`${PIN_OVERLAY_CLASS} ${cursorClass}`.trim()}
      style={{
        pointerEvents: "auto",
        cursor: isPlaceMode ? "crosshair" : isEraserMode ? "pointer" : "default",
      }}
      onPointerUp={onPointerUp}
      onPointerDown={(e) => {
        console.log("[pin:overlay:down]", { activeTool: state.activeTool, button: e.button, clientX: e.clientX, clientY: e.clientY });
        if (e.button !== 0) return;
        if (state.activeTool !== "select") return;
        if ((e.target as Element).closest("[data-pin-id]")) return;

        const start = pointInOverlay(e);
        marqueeDragRef.current = {
          startX: start.x,
          startY: start.y,
          endX: start.x,
          endY: start.y,
          pointerId: e.pointerId,
          active: false,
        };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Pointer capture is optional in older browser/test environments.
        }
      }}
      onPointerMove={(e) => {
        const drag = marqueeDragRef.current;
        if (!drag || drag.pointerId !== e.pointerId) return;
        const end = pointInOverlay(e);
        const rect = e.currentTarget.getBoundingClientRect();
        const next = {
          ...drag,
          endX: Math.max(0, Math.min(rect.width, end.x)),
          endY: Math.max(0, Math.min(rect.height, end.y)),
          active:
            drag.active ||
            Math.abs(end.x - drag.startX) >= MARQUEE_MIN_DRAG_PX ||
            Math.abs(end.y - drag.startY) >= MARQUEE_MIN_DRAG_PX,
        };
        marqueeDragRef.current = next;
        if (next.active) {
          setMarquee({
            rect: getMarqueeRect(next),
            direction: getMarqueeDirection(next),
          });
        }
      }}
    >
      {nodes.map((n) => {
        // Plan 03-09: prefer optimistic drag-end position over the stale prop coords.
        // updateNodeAction no longer revalidates the route, so initialData.nodes only
        // refreshes on full reload; until then this map keeps the new coords visible.
        const optimistic = state.optimisticPositions.get(n.id);
        return (
          <Pin
            key={n.id}
            pinId={n.id}
            title={n.title}
            xPct={optimistic?.xPct ?? n.xPct}
            yPct={optimistic?.yPct ?? n.yPct}
            pageIndex={n.pageIndex}
            floorId={n.floor_id}
            isSelected={state.selectedPinIds.has(n.id)}
            isPopupOpen={state.openPopupIds.has(n.id)}
            isDragging={state.dragPinId === n.id}
            dragEnabled={dragEnabled}
            activeTool={state.activeTool}
            dispatch={dispatch}
            onPinMount={onPinMount}
            onEraserClick={onEraserClick}
            zoom={zoom}
          />
        );
      })}
      {marquee ? (
        <div
          data-testid="marquee-selection"
          className="pointer-events-none absolute z-[9999]"
          style={{
            left: marquee.rect.left,
            top: marquee.rect.top,
            width: marquee.rect.width,
            height: marquee.rect.height,
            background:
              marquee.direction === "window"
                ? "rgba(0, 100, 255, 0.15)"
                : "rgba(0, 200, 100, 0.15)",
            border:
              marquee.direction === "window"
                ? "1px solid rgba(0, 100, 255, 0.8)"
                : "1px dashed rgba(0, 200, 100, 0.8)",
          }}
        />
      ) : null}
    </div>
  );
}
