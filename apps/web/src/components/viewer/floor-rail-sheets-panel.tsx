"use client";
import {isPhonePageRail, subscribePhonePageRail} from "./floor-rail-layout";
import {thumbnailBoxStyle} from "./survey/sidebar/pageThumbnailBox";
import {pageViewSize} from "@/lib/page-view-transform";
import { addWalkthroughEventListener, dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { useViewerActiveState } from "./viewer-active-state";
import {usePageActions} from "./page-actions-context";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { movePageKeys } from "@/lib/page-order";
import { SortableSheetCard } from "./sortable-sheet-card";
import { SheetPageMenu, type SheetPageMenuState } from "./sheet-page-menu";
import { SurveyIcon } from "./survey/SurveyIcon";
import { CALM_LIST_AUTO_SCROLL } from "./survey/reorder/dragAutoScroll";
import { restrictToVerticalAxis } from "./survey/reorder/axisLock";
import type { SheetEntry } from "./floor-rail-model";

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif';
const RAIL_ACCENT = "var(--accent)";

export type SheetThumbnailRecord = {
  src: string;
  width: number;
  height: number;
};

function SheetThumbnail({
  entry,
  thumbnail,
  onVisible,
  selected = false,
  children,
}: {
  entry: SheetEntry;
  thumbnail: SheetThumbnailRecord | undefined;
  onVisible: (entry: SheetEntry) => void;
  selected?: boolean;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver !== "function") {
      onVisible(entry);
      return;
    }
    const observer = new IntersectionObserver(
      (observed) => {
        if (observed.some((item) => item.isIntersecting)) {
          onVisible(entry);
          observer.disconnect();
        }
      },
      { rootMargin: "220px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [entry, onVisible]);

  const baseWidth=thumbnail?.width??1,baseHeight=thumbnail?.height??1.29;
  const size=pageViewSize(baseWidth,baseHeight,entry),ratio=size.height/size.width;
  const sideways=entry.rotation===90||entry.rotation===270;
  const imageSrc =
    entry.assetFormat === "pdf"
      ? thumbnail?.src
      : (entry.signedUrl ?? undefined);

  return (
    <div
      ref={ref}
      className="walkthru-page-preview relative mx-auto overflow-hidden rounded-[2px] bg-white"
      data-page-preview=""
      style={{
        ...thumbnailBoxStyle(ratio),
        outline: selected ? `2px solid ${RAIL_ACCENT}` : undefined,
        outlineOffset: selected ? 1 : undefined,
      }}
    >
      {imageSrc ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed/data URLs are generated at runtime.
        <img
          src={imageSrc}
          alt={entry.title}
          className="pointer-events-none absolute block object-contain"
          style={{left:"50%",top:"50%",width:sideways?`${baseWidth/baseHeight*100}%`:"100%",height:sideways?`${baseHeight/baseWidth*100}%`:"100%",transform:`translate(-50%, -50%) scaleX(${entry.mirrorH?-1:1}) scaleY(${entry.mirrorV?-1:1}) rotate(${entry.rotation??0}deg)`}}
          draggable={false}
        />
      ) : (
        <span className="sk-paper-sweep" aria-hidden="true" />
      )}
      {children}
    </div>
  );
}

export function SheetsPanel({
  entries,
  activePageKey,
  thumbnails,
  onThumbnailVisible,
  onJump,
  onOrderChange,
  onPageAction,
  pending = false,
  error,
}: {
  entries: SheetEntry[];
  activePageKey: string | null;
  thumbnails: Record<string, SheetThumbnailRecord>;
  onThumbnailVisible: (entry: SheetEntry) => void;
  onJump: (floorId: string, pageIndex: number) => void;
  onOrderChange?: (keys: string[]) => Promise<boolean>;
  onPageAction?: (action:string,keys:string[],anchor?:string) => Promise<boolean>;
  pending?: boolean;
  error?: string | null;
}) {
  const phoneMode = useSyncExternalStore(subscribePhonePageRail, isPhonePageRail, () => false);
  const [picked, setPickedState] = useState<string[]>([]);
  const { walkthroughId } = useViewerActiveState();
  const setPicked = (pageKeys: string[]) => {
    setPickedState(pageKeys);
    if (walkthroughId) dispatchWalkthroughEvent("walkthrough.pages.selection.changed", {walkthroughId, pageKeys});
  };
  useEffect(() => addWalkthroughEventListener("walkthrough.pages.selection.changed", ({detail}) => {
    if (detail.walkthroughId === walkthroughId) setPickedState(detail.pageKeys);
  }), [walkthroughId]);
  const sharedActions=usePageActions();
  const [localClipboard, setClipboard] = useState<string[]>([]);
  const [localClipboardType,setClipboardType]=useState<"cut"|"copy">("cut");
  const clipboard=sharedActions?.clipboard.keys??localClipboard,clipboardType=sharedActions?.clipboard.type??localClipboardType;
  const [menu, setMenu] = useState<SheetPageMenuState | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const suppressClick = useRef(false);
  const keys = entries.map((entry) => entry.key);
  const disabled = !onOrderChange || pending;
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 300, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const openMenu = (
    event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>,
    entry: SheetEntry,
    point?: { x: number; y: number },
  ) => {
    if (disabled) return;
    event.preventDefault();
    event.stopPropagation();
    const selected = picked.includes(entry.key)
      ? picked.filter((key) => keys.includes(key))
      : [entry.key];
    setPicked(selected);
    setMenu({
      key: entry.key,
      keys: selected,
      x: point?.x ?? ("clientX" in event ? event.clientX : 0),
      y: point?.y ?? ("clientY" in event ? event.clientY : 0),
      opener:
        event.currentTarget.closest<HTMLElement>("[data-sheet-key]") ??
        event.currentTarget,
    });
  };
  const move = async (
    selection: string[],
    target: string,
    position: "before" | "after",
  ) => {
    if (disabled) return false;
    const next = movePageKeys(keys, selection, target, position);
    if (next.every((key, index) => key === keys[index])) return true;
    return onOrderChange!(next);
  };
  const pickMenuAction = (action: string) => {
    if (!menu) return;
    const current = menu;
    setMenu(null);
    current.opener.focus({ preventScroll: true });
    if(sharedActions){void sharedActions.run(action,current.keys,current.key);return;}
    if (action === "cut" || action === "copy") {setClipboard(current.keys);setClipboardType(action);}
    else if (action === "pasteAbove" || action === "pasteBelow") {
      const operation=clipboardType==="copy"&&onPageAction?onPageAction(action,clipboard,current.key):move(clipboard,current.key,action==="pasteAbove"?"before":"after");
      void operation.then(saved=>{if(saved&&clipboardType==="cut")setClipboard([]);});
    } else if (action === "moveUp" || action === "moveDown") {
      const target =
        keys[keys.indexOf(current.key) + (action === "moveUp" ? -1 : 1)];
      if (target)
        void move(
          current.keys,
          target,
          action === "moveUp" ? "before" : "after",
        );
    } else if(onPageAction)void onPageAction(action,current.keys);
  };
  const collisionDetection: CollisionDetection = (args) => {
    const bounds = containerRef.current?.getBoundingClientRect();
    const point = args.pointerCoordinates;
    if (
      bounds &&
      point &&
      (point.x < bounds.left ||
        point.x > bounds.right ||
        point.y < bounds.top ||
        point.y > bounds.bottom)
    )
      return [];
    return closestCenter(args);
  };
  const endDrag = ({ active, over }: DragEndEvent) => {
    setDragged(null);
    suppressClick.current = true;
    requestAnimationFrame(() => {
      suppressClick.current = false;
    });
    if (!over) return;
    const source = String(active.id),
      target = String(over.id);
    const selection = picked.includes(source) ? picked : [source];
    void move(
      selection,
      target,
      keys.indexOf(source) < keys.indexOf(target) ? "after" : "before",
    );
  };
  const draggedEntry = entries.find((entry) => entry.key === dragged);
  return (
    <div
      data-phone-page-rail={phoneMode ? "true" : "false"}
      className="flex h-full min-h-0 flex-col bg-[var(--bg-chrome)]"
      style={{ fontFamily: FONT_FAMILY }}
    >
      <DndContext
        accessibility={{
          screenReaderInstructions: {
            draggable:
              "Press Enter or Space to pick up a page. Use arrow keys to move, Enter or Space to drop, and Escape to cancel.",
          },
        }}
        sensors={sensors}
        collisionDetection={collisionDetection}
        autoScroll={CALM_LIST_AUTO_SCROLL}
        measuring={{
          droppable: {
            strategy: MeasuringStrategy.WhileDragging,
            frequency: 100,
          },
        }}
        modifiers={[restrictToVerticalAxis]}
        onDragStart={({ active }) => {
          setMenu(null);
          setDragged(String(active.id));
        }}
        onDragEnd={endDrag}
        onDragCancel={() => setDragged(null)}
      >
        <div
          ref={containerRef}
          className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-[6px] app-scrollbar"
          aria-busy={pending}
          onScroll={() => setMenu(null)}
          onKeyDown={(event) => {
            if (disabled || !(event.metaKey || event.ctrlKey)) return;
            const key = event.key.toLowerCase();
            if (!["a", "x", "c", "v"].includes(key)) return;
            event.preventDefault();
            event.stopPropagation();
            if(sharedActions&&key!=="a"){void sharedActions.run(key==="v"?"pasteBelow":key==="c"?"copy":"cut",picked.length?picked:activePageKey?[activePageKey]:[],activePageKey??undefined);return;}
            if (key === "a") setPicked(keys);
            else if (key === "x" || key === "c") {setClipboard(picked.length?picked:activePageKey?[activePageKey]:[]);setClipboardType(key==="c"?"copy":"cut");}
            else if (key === "v" && activePageKey) {
              const operation=clipboardType==="copy"&&onPageAction?onPageAction("pasteBelow",clipboard,activePageKey):move(clipboard,activePageKey,"after");
              void operation.then(saved=>{if(saved&&clipboardType==="cut")setClipboard([]);});
            }
          }}
        >
          <SortableContext items={keys} strategy={verticalListSortingStrategy}>
            {entries.map((entry) => {
              const active = entry.key === activePageKey;
              const selected = picked.includes(entry.key);
              return (
                <SortableSheetCard
                  key={entry.key}
                  entry={entry}
                  disabled={disabled}
                  active={active}
                  selected={selected}
                  onContextMenu={(event, point) =>
                    openMenu(event, entry, point)
                  }
                  onClick={(event) => {
                    if (suppressClick.current) return;
                    if (event.detail === 2 && !disabled) {
                      openMenu(event, entry);
                      return;
                    }
                    if (!disabled && (event.metaKey || event.ctrlKey)) {
                      setPicked(
                        selected
                          ? picked.filter((key) => key !== entry.key)
                          : [...picked, entry.key],
                      );
                      return;
                    }
                    if (!disabled && event.shiftKey) {
                      const anchor = keys.indexOf(
                          picked[0] ?? activePageKey ?? entry.key,
                        ),
                        end = keys.indexOf(entry.key);
                      setPicked(
                        keys.slice(
                          Math.min(anchor, end),
                          Math.max(anchor, end) + 1,
                        ),
                      );
                      return;
                    }
                    setPicked([entry.key]);
                    onJump(entry.floorId, entry.pageIndex);
                  }}
                >
                  <SheetThumbnail
                    entry={entry}
                    thumbnail={thumbnails[entry.key]}
                    onVisible={onThumbnailVisible}
                    selected={active || selected}
                  >
                  <div data-page-number="" className="walkthru-page-number">
                    {entry.sheetNumber}
                  </div>
                  {!disabled ? (
                    <button
                      type="button"
                      aria-label={`Page ${entry.sheetNumber} actions`}
                      aria-haspopup="menu"
                      aria-expanded={menu?.key === entry.key}
                      className="walkthru-page-more"
                      onMouseDown={(event) => event.stopPropagation()}
                      onTouchStart={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                      onDoubleClick={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        const bounds =
                          event.currentTarget.getBoundingClientRect();
                        openMenu(event, entry, {
                          x: bounds.right,
                          y: bounds.bottom,
                        });
                      }}
                    >
                      <span data-page-menu-anchor="true" aria-hidden="true"><SurveyIcon name="moreHorizontal" size={14} /></span>
                    </button>
                  ) : null}
                  </SheetThumbnail>
                </SortableSheetCard>
              );
            })}
          </SortableContext>
        </div>
        {typeof document !== "undefined"
          ? createPortal(
              <DragOverlay dropAnimation={null}>
                {draggedEntry ? (
                  <div className="w-[200px] rounded bg-white opacity-90 shadow-xl">
                    <SheetThumbnail
                      entry={draggedEntry}
                      thumbnail={thumbnails[draggedEntry.key]}
                      onVisible={onThumbnailVisible}
                    />
                  </div>
                ) : null}
              </DragOverlay>,
              document.body,
            )
          : null}
      </DndContext>
      {pending ? (
        <p role="status" className="px-2 py-1 text-xs text-[var(--text-muted)]">
          Saving page order…
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="px-2 py-1 text-xs text-[var(--danger-text)]">
          {error}
        </p>
      ) : null}
      {menu && !disabled ? (
        <SheetPageMenu
          menu={menu}
          canDelete={Boolean(onPageAction)}
          pageKeys={keys}
          clipboard={clipboard.filter((key) => keys.includes(key))}
          clipboardType={clipboardType}
          hasTransform={Boolean(entries.find(entry=>entry.key===menu.key)?.mirrorH||entries.find(entry=>entry.key===menu.key)?.mirrorV)}
          onPick={pickMenuAction}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </div>
  );
}
