"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch } from "react";
import { createPortal } from "react-dom";
import { PinOverlay } from "./pin-overlay";
import { Popup } from "./popup";
import { PinHoverTooltip } from "./pin-hover-tooltip";
import { SmartDeleteDialog } from "./smart-delete-dialog";
import { PinSidebar } from "./pin-sidebar";
import { NotesDrawer } from "./notes-drawer";
import { AudioAttachModal } from "./audio-attach-modal";
import { hasAnyContent, isNotesEmpty } from "./smart-delete-behavior";
import { usePinReducer } from "./pin-state";
import { deleteNodeAction } from "@/app/actions";
import type { ToolId } from "../viewer-toolbar";
import type { NodeRecord, FloorRecord, MediaRecord, NoteRecord } from "@/lib/walkthroughs";
import type { PinLayerAction } from "./pin-state";

export type PinLayerProps = {
  walkthroughId: string;
  floors: FloorRecord[];
  nodes: NodeRecord[];
  pageCount: Record<string, number>;    // floorId → number of pages (PDF) or 1 (image)
  activeTool: ToolId;                    // lifted from WalkthroughViewer
  /** Per-node media count for hover tooltip (nodeId → count). */
  nodeMediaCount?: Record<string, number>;
  /** Per-node photo+video assets — used by smart-delete to decide silent vs confirm. */
  nodeMedia?: Record<string, MediaRecord[]>;
  /** Per-node audio assets — used by smart-delete to decide silent vs confirm. */
  nodeAudio?: Record<string, MediaRecord[]>;
  /** Per-node notes — used by smart-delete to decide silent vs confirm. */
  nodeNotes?: Record<string, NoteRecord>;
  /** Walkthrough-wide notes row — walkthroughId set, nodeId/floorId null (D-33). */
  walkthroughNotes?: NoteRecord | null;
  /**
   * Optional ref callback that receives the PinLayer's dispatch function.
   * Used by walkthrough-viewer.tsx to dispatch DRAWER_TOGGLED when the
   * toolbar notes button is clicked (NOTE-01 / D-35).
   */
  dispatchRef?: React.MutableRefObject<Dispatch<PinLayerAction> | null>;
};

export function PinLayer({
  walkthroughId,
  floors,
  nodes,
  pageCount,
  activeTool,
  nodeMediaCount = {},
  nodeMedia = {},
  nodeAudio = {},
  nodeNotes = {},
  walkthroughNotes = null,
  dispatchRef,
}: PinLayerProps) {
  const [state, dispatch] = usePinReducer();

  // Expose dispatch to parent (walkthrough-viewer) via a ref so the notes toolbar
  // button can dispatch DRAWER_TOGGLED without coupling viewer to the reducer (NOTE-01).
  useEffect(() => {
    if (dispatchRef) dispatchRef.current = dispatch;
    return () => { if (dispatchRef) dispatchRef.current = null; };
  }, [dispatch, dispatchRef]);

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

  // D-13 / D-15: smart-delete handler. Decides silent vs confirm based on pin content.
  const handleSmartDelete = useCallback(
    (pinId: string) => {
      const node = nodes.find((n) => n.id === pinId);
      if (!node) return;
      const audit = {
        mediaCount: (nodeMedia[pinId] ?? []).length,
        audioCount: (nodeAudio[pinId] ?? []).length,
        hasNotes: !isNotesEmpty(nodeNotes[pinId]?.text),
      };
      if (hasAnyContent(audit)) {
        // With-content path: show confirm dialog (D-15).
        dispatch({ type: "DELETE_DIALOG_OPENED", pinId });
      } else {
        // Silent path (D-15): cascade-delete immediately, no dialog.
        void deleteNodeAction({ nodeId: pinId }).then((result) => {
          if (result.ok) {
            window.dispatchEvent(
              new CustomEvent("walkthrough.node.deleted", { detail: { nodeId: pinId } })
            );
          }
        });
      }
    },
    [nodes, nodeMedia, nodeAudio, nodeNotes, dispatch]
  );

  // D-14: keyboard Delete/Backspace on selected pin → smart-delete.
  // Skipped when focus is inside an editable element (avoids intercepting user typing).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (!state.selectedPinId) return;
      // Skip if focus is inside an editable element — TipTap uses contenteditable (Plan 07).
      const a = document.activeElement;
      if (
        a &&
        (a.tagName === "INPUT" ||
          a.tagName === "TEXTAREA" ||
          (a as HTMLElement).isContentEditable)
      )
        return;
      // D-08 + D-14: restrict to pin-interaction tools only.
      if (!["select", "pan", "place-node", "eraser"].includes(state.activeTool)) return;
      e.preventDefault();
      handleSmartDelete(state.selectedPinId);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [state.selectedPinId, state.activeTool, handleSmartDelete]);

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
            onEraserClick={handleSmartDelete}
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
            notes={nodeNotes[pinId] ?? null}
            nodeMedia={nodeMedia[pinId] ?? []}
            nodeAudio={nodeAudio[pinId] ?? []}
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

      {/* D-15: smart-delete confirm dialog — only shown when pin has content. */}
      <SmartDeleteDialog
        open={state.deleteDialogPinId !== null}
        nodeId={state.deleteDialogPinId}
        onClose={() => dispatch({ type: "DELETE_DIALOG_CLOSED" })}
        onDeleted={(nodeId) => {
          dispatch({ type: "DELETE_DIALOG_CLOSED" });
          dispatch({ type: "POPUP_CLOSED", pinId: nodeId });
          if (state.selectedPinId === nodeId) dispatch({ type: "PIN_DESELECTED" });
        }}
      />

      {/* Plan 07: per-pin sidebar (380px) — mutex with drawer via reducer (D-35). */}
      <PinSidebar
        walkthroughId={walkthroughId}
        open={state.sidebarPinId !== null}
        node={state.sidebarPinId ? (nodeById.get(state.sidebarPinId) ?? null) : null}
        notes={state.sidebarPinId ? (nodeNotes[state.sidebarPinId] ?? null) : null}
        nodeMedia={state.sidebarPinId ? (nodeMedia[state.sidebarPinId] ?? []) : []}
        nodeAudio={state.sidebarPinId ? (nodeAudio[state.sidebarPinId] ?? []) : []}
        dispatch={dispatch}
      />

      {/* Plan 07: walkthrough-wide notes drawer (360px) — mutex with sidebar via reducer (D-35). */}
      <NotesDrawer
        walkthroughId={walkthroughId}
        open={state.drawerOpen}
        notes={walkthroughNotes}
        dispatch={dispatch}
      />

      {/* Plan 08: audio attach modal — state-driven open/close via audioModalPinId. */}
      <AudioAttachModal
        open={state.audioModalPinId !== null}
        nodeId={state.audioModalPinId}
        onClose={() => dispatch({ type: "AUDIO_MODAL_CLOSED" })}
        onAttached={() => dispatch({ type: "AUDIO_MODAL_CLOSED" })}
      />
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
