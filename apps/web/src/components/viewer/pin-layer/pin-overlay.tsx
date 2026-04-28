"use client";
import { useTransition, type Dispatch } from "react";
import { Pin } from "./pin";
import { tapToCanonical } from "./pin-coords";
import { PIN_OVERLAY_CLASS, PIN_OVERLAY_PLACE_CURSOR_CLASS } from "./pin-layer-styles";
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
};

const PIN_TOOLS: ReadonlySet<ToolId> = new Set(["select", "pan", "place-node"] as ToolId[]);

export function PinOverlay({
  walkthroughId,
  floorId,
  pageIndex,
  nodes,
  state,
  dispatch,
  onPinMount,
  onEraserClick,
}: PinOverlayProps) {
  const [, startTransition] = useTransition();
  const isPlaceMode = state.activeTool === "place-node";
  const isEraserMode = state.activeTool === "eraser";
  const dragEnabled = PIN_TOOLS.has(state.activeTool);  // D-08

  // Cursor class for the overlay div — pointer-events must be auto when pins are clickable.
  const cursorClass = isPlaceMode
    ? PIN_OVERLAY_PLACE_CURSOR_CLASS                   // cursor-crosshair pointer-events-auto
    : isEraserMode
      ? "cursor-pointer pointer-events-auto"           // D-13: eraser clicks pins
      : "pointer-events-none";                         // other tools: pass through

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
      }}
    >
      {nodes.map((n) => (
        <Pin
          key={n.id}
          pinId={n.id}
          title={n.title}
          xPct={n.xPct}
          yPct={n.yPct}
          pageIndex={n.pageIndex}
          floorId={n.floor_id}
          isSelected={state.selectedPinId === n.id}
          isPopupOpen={state.openPopupIds.has(n.id)}
          isDragging={state.dragPinId === n.id}
          dragEnabled={dragEnabled}
          activeTool={state.activeTool}
          dispatch={dispatch}
          onPinMount={onPinMount}
          onEraserClick={onEraserClick}
        />
      ))}
    </div>
  );
}
