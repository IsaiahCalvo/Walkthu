"use client";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { PinOverlay } from "./pin-overlay";
import { usePinReducer } from "./pin-state";
import type { ToolId } from "../viewer-toolbar";
import type { NodeRecord, FloorRecord } from "@/lib/walkthroughs";

export type PinLayerProps = {
  walkthroughId: string;
  floors: FloorRecord[];
  nodes: NodeRecord[];
  pageCount: Record<string, number>;    // floorId → number of pages (PDF) or 1 (image)
  activeTool: ToolId;                    // lifted from WalkthroughViewer
};

export function PinLayer({ walkthroughId, floors, nodes, pageCount, activeTool }: PinLayerProps) {
  const [state, dispatch] = usePinReducer();

  // Sync activeTool prop into reducer state (single source of truth: parent's tool state).
  useEffect(() => {
    dispatch({ type: "TOOL_CHANGED", tool: activeTool });
  }, [activeTool, dispatch]);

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
          />
        </PortalToPageWrapper>
      ))}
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
