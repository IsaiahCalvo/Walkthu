"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PinOverlay } from "./pin-overlay";
import { Popup } from "./popup";
import { PinHoverTooltip } from "./pin-hover-tooltip";
import { usePinReducer } from "./pin-state";
import type { ToolId } from "../viewer-toolbar";
import type { NodeRecord, FloorRecord } from "@/lib/walkthroughs";

export type PinLayerProps = {
  walkthroughId: string;
  floors: FloorRecord[];
  nodes: NodeRecord[];
  pageCount: Record<string, number>;    // floorId → number of pages (PDF) or 1 (image)
  activeTool: ToolId;                    // lifted from WalkthroughViewer
  /** Per-node media count for hover tooltip (nodeId → count). */
  nodeMediaCount?: Record<string, number>;
};

export function PinLayer({
  walkthroughId,
  floors,
  nodes,
  pageCount,
  activeTool,
  nodeMediaCount = {},
}: PinLayerProps) {
  const [state, dispatch] = usePinReducer();

  // Map from pinId → the pin's DOM element (set by Pin via onPinMount callback).
  // Used to anchor <Popup> and <PinHoverTooltip> via Floating UI.
  const pinElementRefsMap = useRef<Map<string, HTMLElement>>(new Map());
  // Force a re-render when the map changes so popups pick up new refs.
  const [, setPinRefVersion] = useState(0);

  const onPinMount = useCallback((pinId: string, el: HTMLElement | null) => {
    if (el) {
      pinElementRefsMap.current.set(pinId, el);
    } else {
      pinElementRefsMap.current.delete(pinId);
    }
    // Bump version so any mounted <Popup> / <PinHoverTooltip> re-renders with
    // the correct pinElement reference.
    setPinRefVersion((v) => v + 1);
  }, []);

  // Sync activeTool prop into reducer state (single source of truth: parent's tool state).
  useEffect(() => {
    dispatch({ type: "TOOL_CHANGED", tool: activeTool });
  }, [activeTool, dispatch]);

  // D-04: dispatch FRESH_NODE_CONSUMED after passing freshFocus=true to a fresh popup
  // so the focus only fires once. We do this via a useEffect that runs when freshNodeId
  // transitions to a non-null value.
  useEffect(() => {
    if (state.freshNodeId === null) return;
    // Give the popup one render cycle to mount with freshFocus=true before clearing.
    const t = setTimeout(() => {
      dispatch({ type: "FRESH_NODE_CONSUMED" });
    }, 0);
    return () => clearTimeout(t);
  }, [state.freshNodeId, dispatch]);

  // Enumerate all (floorId, pageIndex) pairs we need an overlay for.
  const pages = useMemo(() => {
    const result: { floorId: string; pageIndex: number }[] = [];
    for (const f of floors) {
      const count = pageCount[f.id] ?? 1;
      for (let i = 0; i < count; i++) {
        result.push({ floorId: f.id, pageIndex: i });
      }
    }
    return result;
  }, [floors, pageCount]);

  // Build a nodeId → NodeRecord lookup for popup rendering.
  const nodeById = useMemo(() => {
    const map = new Map<string, NodeRecord>();
    for (const n of nodes) map.set(n.id, n);
    return map;
  }, [nodes]);

  // PinLayer renders <PinOverlay> components portalled into each [data-page-key]
  // wrapper found in the DOM. The wrappers are set by asset-canvas.tsx (image/HEIC)
  // and pdf-renderer.tsx (PDF) per Phase 2 lock. Using portals means each overlay
  // gets position:absolute over its page without needing to know the zoom transform.
  return (
    <>
      {pages.map(({ floorId, pageIndex }) => (
        <PortalToPageWrapper
          key={`${floorId}:${pageIndex}`}
          floorId={floorId}
          pageIndex={pageIndex}
        >
          <PinOverlay
            walkthroughId={walkthroughId}
            floorId={floorId}
            pageIndex={pageIndex}
            nodes={nodes.filter((n) => n.floor_id === floorId && n.pageIndex === pageIndex)}
            state={state}
            dispatch={dispatch}
            onPinMount={onPinMount}
          />
        </PortalToPageWrapper>
      ))}

      {/* Render a <Popup> for each open popup id (multi-popup support, D-16). */}
      {Array.from(state.openPopupIds).map((pinId) => {
        const node = nodeById.get(pinId);
        if (!node) return null;
        const pinElement = pinElementRefsMap.current.get(pinId) ?? null;
        return (
          <Popup
            key={pinId}
            walkthroughId={walkthroughId}
            node={node}
            pinElement={pinElement}
            freshFocus={state.freshNodeId === pinId}
            state={state}
            dispatch={dispatch}
          />
        );
      })}

      {/* Render a <PinHoverTooltip> for every node (D-39).
          Suppressed when that pin's popup is open OR when the pin is dragging. */}
      {nodes.map((n) => {
        const pinElement = pinElementRefsMap.current.get(n.id) ?? null;
        // visible=false when popup is open or pin is dragging (D-39 suppression)
        const visible =
          !state.openPopupIds.has(n.id) && state.dragPinId !== n.id;
        return (
          <PinHoverTooltip
            key={n.id}
            pinElement={pinElement}
            visible={visible}
            title={n.title}
            mediaCount={nodeMediaCount[n.id] ?? 0}
          />
        );
      })}
    </>
  );
}

// Finds the [data-page-key="${floorId}:${pageIndex}"] wrapper and portals children into it.
// Retries via requestAnimationFrame until the wrapper is mounted (Phase 2 renderers mount
// async — the wrapper may not exist on first render). Cleanup cancels the pending rAF.
function PortalToPageWrapper({
  floorId,
  pageIndex,
  children,
}: {
  floorId: string;
  pageIndex: number;
  children: React.ReactNode;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const key = `${floorId}:${pageIndex}`;
    let cancelled = false;
    let rafId: number | null = null;

    function find() {
      if (cancelled) return;
      // CSS.escape handles floor IDs with special characters.
      const el = document.querySelector<HTMLElement>(`[data-page-key="${CSS.escape(key)}"]`);
      if (el) {
        setTarget(el);
      } else {
        // Wrapper not mounted yet — retry next animation frame.
        rafId = requestAnimationFrame(find);
      }
    }

    rafId = requestAnimationFrame(find);
    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      setTarget(null);
    };
  }, [floorId, pageIndex]);

  if (!target) return null;
  return createPortal(children, target);
}
