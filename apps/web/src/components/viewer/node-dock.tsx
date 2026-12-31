"use client";

// The placement and selected-node bars share category tiles and their order.

import { leavingProps, useExitPresence } from "./use-exit-presence";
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
import { AnchoredLayer, DismissBarrier } from "./markup-style-controls";
import { DockTile, NodeDockCategoryTile } from "./node-dock-tile";
import { TemplateDropup } from "./node-dock-template-dropup";

type Props = {
  templates: TemplateRecord[];
  fallbackNodeTypes: NodeTypeRecord[];
  selectedTemplateId: string | null;
  selectedNodeTypeId: string | null;
  onTemplateChange: (templateId: string | null) => void;
  onNodeTypeChange: (nodeTypeId: string | null) => void;
  resetCategoryOnTemplateChange?: boolean;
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
  resetCategoryOnTemplateChange = true,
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
  // The overflow menu goes back the way it came on the menu exit time.
  const [overflowShown, overflowLeaving] = useExitPresence(overflowOpen);
  const dockRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Tiles swap as a held one passes them; they slide, never jump.
  useReorderGlide(
    dockRef,
    categoryNodeTypes.map((nodeType) => nodeType.id).join(" "),
  );

  const isDefaultActive = selectedNodeTypeId === null;
  // Picked in the list: its name stands under the count, or nothing in the row
  // would say what the next Node is.
  const pickedInList = overflowCategories.find((nodeType) => nodeType.id === selectedNodeTypeId) ?? null;
  useEffect(() => {
    if (pickedInList) moreRef.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [pickedInList]);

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
    if (resetCategoryOnTemplateChange) onNodeTypeChange(null);
    setOverflowOpen(false);
  }

  function handleMoreClick() {
    console.log("[node-dock] more clicked", { overflowCount });
    setOverflowOpen((value) => !value);
  }

  useEffect(() => {
    return () => clearLongPress();
  }, []);

  return (
    <div
      ref={dockRef}
      data-testid="node-dock"
      className={placement === "command-bar"
        ? "flex h-[35px] items-stretch gap-2 px-1"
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
        {overflowShown && overflowCategories.length > 0 ? (
          <>
            {overflowOpen ? (
              <DismissBarrier active insideRefs={[menuRef, moreRef]} onDismiss={() => setOverflowOpen(false)} menu />
            ) : null}
            <AnchoredLayer anchorRef={moreRef} align="center">
              {(side) => (
                <div
                  ref={menuRef}
                  role={overflowLeaving ? undefined : "group"}
                  aria-label={overflowLeaving ? undefined : "More node categories"}
                  {...leavingProps(overflowLeaving)}
                  data-side={side}
                  className="chrome-menu gap-0.5 phone:auto-rows-[44px]"
                  style={{
                    display: "grid",
                    width: overflowWidth,
                    gridTemplateColumns: `repeat(${overflowColumns}, minmax(0, 1fr))`,
                    maxHeight: 240,
                    overflowY: "auto",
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
              )}
            </AnchoredLayer>
          </>
        ) : null}
        {overflowCount > 0 ? (
          <button
            ref={moreRef}
            aria-expanded={overflowOpen}
            aria-label={pickedInList ? `More categories, ${pickedInList.name} picked` : "More categories"}
            type="button"
            onClick={handleMoreClick}
            className={`row-zone relative flex min-w-[28px] max-w-[92px] flex-col items-center justify-center gap-0.5 rounded-sm border border-transparent px-1 text-[var(--text-muted)] transition-colors ${
              pickedInList
                ? "after:absolute after:bottom-0 after:left-1 after:right-1 after:h-[2px] after:bg-[var(--accent)]"
                : "hover:border-[var(--border-2)] hover:bg-[var(--bg-elev-1)] hover:text-[var(--text-primary)]"
            }`}
            title={`${overflowCount} more ${overflowCount === 1 ? "category" : "categories"}`}
          >
            <span className={`flex items-center text-[10px] font-semibold leading-none ${pickedInList ? "h-[16px] text-[var(--text-secondary)]" : ""}`}>
              {`+${overflowCount}`}
            </span>
            {pickedInList ? (
              <span className="max-w-full truncate text-[10px] font-medium leading-3 text-[var(--text-primary)]">
                {pickedInList.name}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>
    </div>
  );
}
