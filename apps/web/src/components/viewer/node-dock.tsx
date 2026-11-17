"use client";

// Node Dock — floating bottom-center picker shown when the Node tool is active
// (toolbar click or `N` hotkey). Lets the user pick the "Default" node OR any
// category from the active template's node types.
//
// Layout, left → right:
//   [ Default tile ]  [ Template selector ]  [ category tiles… ]  [ +N more chip ]
//
// Per design notes:
// - Every tile shows its label underneath the glyph (no inline labels, no kbd badge).
// - Active tile gets a thin accent underline.
// - Hover gets a subtle background/border tint — no vertical-lift transform.
// - Template selector and "+N more" chip are always visible, never hidden.
// - Template selector is a custom drop-up menu that matches the app's dark
//   chrome (the native <select> rendered with one item visible at a time and
//   didn't fit the rest of the UI).
// - Glyphs are optional. A node renders its `iconSignedUrl` if set; otherwise
//   it's just a colored ring around the fill. The dock mirrors that — no
//   fabricated first-letter.
//
// Diagnostic seam: `[node-dock]` — fires on tile selection, template change,
// dropdown open/close, and the "+N more" click.

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import {
  DEFAULT_FILL,
  DEFAULT_RING,
  DEFAULT_VISIBLE_TILE_LIMIT,
  EMPTY_ORDER_SNAPSHOT,
  LONG_PRESS_MS,
  getNodeDockOrderKey,
  orderNodeDockCategories,
  parseOrderSnapshot,
  readOrderSnapshot,
  splitNodeDockCategories,
  subscribeToOrderChanges,
  writeOrderSnapshot,
} from "./node-dock-model";
import { useReorderGlide } from "@/lib/drag-motion";
import { DockTile, NodeDockCategoryTile } from "./node-dock-tile";
import { TemplateDropup } from "./node-dock-template-dropup";

type Props = {
  templates: TemplateRecord[];
  fallbackNodeTypes: NodeTypeRecord[];
  selectedTemplateId: string | null;
  selectedNodeTypeId: string | null;
  onTemplateChange: (templateId: string | null) => void;
  onNodeTypeChange: (nodeTypeId: string | null) => void;
  visibleTileLimit?: number;
  placement?: "floating" | "command-bar";
};

export function NodeDock({
  templates,
  fallbackNodeTypes,
  selectedTemplateId,
  selectedNodeTypeId,
  onTemplateChange,
  onNodeTypeChange,
  visibleTileLimit = DEFAULT_VISIBLE_TILE_LIMIT,
  placement = "floating",
}: Props) {
  const activeTemplate =
    templates.find((t) => t.id === selectedTemplateId) ?? templates[0] ?? null;
  const baseCategoryNodeTypes: NodeTypeRecord[] =
    activeTemplate?.nodeTypes ?? fallbackNodeTypes;
  const orderKey = getNodeDockOrderKey(activeTemplate?.id ?? null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragSuppressed, setDragSuppressed] = useState(false);
  const [optimisticOrder, setOptimisticOrder] = useState<{
    orderKey: string;
    ids: string[];
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);
  const activeCategoryIds = useMemo(
    () => baseCategoryNodeTypes.map((nodeType) => nodeType.id),
    [baseCategoryNodeTypes],
  );
  const storedOrderSnapshot = useSyncExternalStore(
    subscribeToOrderChanges,
    () => readOrderSnapshot(orderKey),
    () => EMPTY_ORDER_SNAPSHOT,
  );
  const storedOrderedIds = useMemo(
    () => parseOrderSnapshot(storedOrderSnapshot, activeCategoryIds),
    [activeCategoryIds, storedOrderSnapshot],
  );
  const orderedIds = useMemo(() => {
    const ids =
      optimisticOrder?.orderKey === orderKey ? optimisticOrder.ids : storedOrderedIds;
    return ids.filter((id) => activeCategoryIds.includes(id));
  }, [activeCategoryIds, optimisticOrder, orderKey, storedOrderedIds]);
  const categoryNodeTypes = useMemo(() => {
    return orderNodeDockCategories(baseCategoryNodeTypes, orderedIds);
  }, [baseCategoryNodeTypes, orderedIds]);
  const {
    visibleCategories,
    overflowCategories,
    overflowCount,
    overflowColumns,
    overflowWidth,
  } = useMemo(
    () => splitNodeDockCategories(categoryNodeTypes, visibleTileLimit),
    [categoryNodeTypes, visibleTileLimit],
  );
  const [overflowOpen, setOverflowOpen] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);
  // Tiles swap as a held one passes them; they slide, never jump.
  useReorderGlide(
    dockRef,
    categoryNodeTypes.map((nodeType) => nodeType.id).join(" "),
  );

  const isDefaultActive = selectedNodeTypeId === null;

  function handlePickDefault() {
    console.log("[node-dock] pick default");
    onNodeTypeChange(null);
  }

  function handlePickCategory(nodeType: NodeTypeRecord) {
    if (dragSuppressed) {
      setDragSuppressed(false);
      return;
    }
    console.log("[node-dock] pick category", {
      id: nodeType.id,
      name: nodeType.name,
    });
    onNodeTypeChange(nodeType.id);
    setOverflowOpen(false);
  }

  function saveOrder(nextIds: string[]) {
    setOptimisticOrder({ orderKey, ids: nextIds });
    writeOrderSnapshot(orderKey, nextIds);
  }

  function moveDraggedNode(targetId: string) {
    if (!draggingId || draggingId === targetId) return;
    const current = categoryNodeTypes.map((nodeType) => nodeType.id);
    const from = current.indexOf(draggingId);
    const to = current.indexOf(targetId);
    if (from === -1 || to === -1) return;
    const next = current.slice();
    next.splice(from, 1);
    next.splice(to, 0, draggingId);
    saveOrder(next);
  }

  function startLongPress(
    nodeTypeId: string,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    if (event.button !== 0) return;
    const target = event.currentTarget;
    dragPointerIdRef.current = event.pointerId;
    longPressTimerRef.current = window.setTimeout(() => {
      setDraggingId(nodeTypeId);
      setDragSuppressed(true);
      target.setPointerCapture(event.pointerId);
    }, LONG_PRESS_MS);
  }

  function clearLongPress() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  function handleDragMove(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!draggingId || event.pointerId !== dragPointerIdRef.current) return;
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const target = element?.closest<HTMLElement>("[data-node-dock-node-id]");
    // A tile still gliding is drawn short of its slot; swapping on it would
    // swap straight back.
    if (target?.getAnimations?.().some((glide) => glide.playState === "running")) return;
    const targetId = target?.dataset.nodeDockNodeId;
    if (targetId) moveDraggedNode(targetId);
  }

  function endDrag() {
    clearLongPress();
    setDraggingId(null);
    dragPointerIdRef.current = null;
    window.setTimeout(() => setDragSuppressed(false), 0);
  }

  function handleTemplateChange(nextId: string | null) {
    console.log("[node-dock] template change", {
      from: selectedTemplateId,
      to: nextId,
    });
    onTemplateChange(nextId);
    onNodeTypeChange(null);
    setOverflowOpen(false);
  }

  function handleMoreClick() {
    console.log("[node-dock] more clicked", { overflowCount });
    if (overflowCount > 0) setOverflowOpen((value) => !value);
  }

  useEffect(() => {
    return () => clearLongPress();
  }, []);

  useEffect(() => {
    if (!overflowOpen) return;
    function onDocPointer(event: PointerEvent) {
      if (!dockRef.current) return;
      if (!dockRef.current.contains(event.target as Node)) setOverflowOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOverflowOpen(false);
    }
    document.addEventListener("pointerdown", onDocPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDocPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [overflowOpen]);

  return (
    <div
      ref={dockRef}
      data-testid="node-dock"
      className={placement === "command-bar"
        ? "flex items-stretch gap-2 px-1 py-0.5"
        : "absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-stretch gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-1 py-0.5 shadow-[0_6px_18px_rgba(0,0,0,0.55)]"}
      // The bar's second row scrolls on its own. A max width here, against a
      // row that sizes to its content, squeezed every tile and cut the names.
      style={placement === "command-bar" ? undefined : { maxWidth: "calc(100% - 28px)" }}
    >
      <DockTile
        label="Default"
        ringColor={DEFAULT_RING}
        fillColor={DEFAULT_FILL}
        iconUrl={null}
        active={isDefaultActive}
        onClick={handlePickDefault}
        title="Default node"
      />

      <TemplateDropup
        templates={templates}
        activeTemplateId={activeTemplate?.id ?? null}
        onChange={handleTemplateChange}
        placement={placement}
      />

      {visibleCategories.map((nodeType) => (
        <NodeDockCategoryTile
          key={nodeType.id}
          nodeType={nodeType}
          selectedNodeTypeId={selectedNodeTypeId}
          draggingId={draggingId}
          onPick={handlePickCategory}
          onPointerDown={startLongPress}
          onPointerMove={handleDragMove}
          onPointerEnd={endDrag}
        />
      ))}

      <div className="relative flex">
        {overflowOpen && overflowCategories.length > 0 ? (
          <div
            role="menu"
            className={`absolute right-0 z-40 grid max-h-[240px] w-[236px] grid-cols-3 gap-0.5 overflow-y-auto rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-1 shadow-[0_10px_24px_rgba(0,0,0,0.55)] ${placement === "command-bar" ? "top-full mt-1" : "bottom-full mb-1"}`}
            style={{
              width: `${overflowWidth}px`,
              gridTemplateColumns: `repeat(${overflowColumns}, minmax(0, 1fr))`,
            }}
          >
            {overflowCategories.map((nodeType) => (
              <NodeDockCategoryTile
                key={nodeType.id}
                nodeType={nodeType}
                selectedNodeTypeId={selectedNodeTypeId}
                draggingId={draggingId}
                onPick={handlePickCategory}
                onPointerDown={startLongPress}
                onPointerMove={handleDragMove}
                onPointerEnd={endDrag}
              />
            ))}
          </div>
        ) : null}
        <button
          type="button"
          onClick={handleMoreClick}
          className="flex min-w-[28px] flex-col items-center justify-center rounded-sm border border-transparent px-1 text-[var(--text-muted)] transition-colors hover:border-[var(--border-2)] hover:bg-[var(--bg-elev-1)] hover:text-[var(--text-primary)]"
          title={
            overflowCount > 0 ? `${overflowCount} more categories` : "More categories"
          }
        >
          <span className="text-[10px] font-semibold leading-none">
            {overflowCount > 0 ? `+${overflowCount}` : "•••"}
          </span>
        </button>
      </div>
    </div>
  );
}
