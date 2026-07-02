"use client";

// Port of Survey's BookmarksPanel: a @dnd-kit sortable, nestable bookmark
// tree with pointer-X depth projection, hover auto-expand of collapsed
// folders, drag-collapse of expanded folders, and 240ms group animations.
// Data flows through useFloorRailBookmarks (flat parentId/order records,
// one localStorage write per change).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  MeasuringStrategy,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
  type Modifier,
} from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { SheetEntry } from "./floor-rail-model";
import {
  BOOKMARK_INDENTATION_WIDTH,
  applyBookmarkTreeProjection,
  buildBookmarkNodeTree,
  collectDescendantFolderIds,
  flattenBookmarkTreeForSort,
  flattenTreeToBookmarks,
  getAutoExpandTargetFolder,
  getBookmarkProjection,
  removeChildrenOf,
  GROUP_AUTO_EXPAND_OFFSET_PX,
  type BookmarkTreeNode,
  type FlattenedBookmarkItem,
} from "./floor-rail-bookmark-reorder";
import {
  BookmarkAddToGroupModal,
  BookmarkCreateMenu,
  BookmarkGroupModal,
} from "./floor-rail-bookmark-create-controls";
import {
  BookmarkTreeRow,
  GROUP_COLLAPSE_ANIMATION_MS,
  type BookmarkGroupAnimationState,
} from "./floor-rail-bookmark-row";
import { FONT_FAMILY, RAIL_ACCENT, RAIL_HOVER_BG } from "./floor-rail-bookmark-styles";
import { RailIcon } from "./floor-rail-icons";
import { useFloorRailBookmarks } from "./use-floor-rail-bookmarks";

const GROUP_AUTO_EXPAND_DELAY_MS = 420;
const GROUP_DRAG_SETTLE_COLLAPSE_DELAY_MS = 70;
const GROUP_POST_COLLAPSE_LAYOUT_LOCK_MS = 260;
const bookmarkTreeMeasuring = {
  droppable: {
    strategy: MeasuringStrategy.Always,
  },
};

export function BookmarksPanel({
  walkthroughId,
  entries,
  activePageKey,
  onJump,
}: {
  walkthroughId: string;
  entries: SheetEntry[];
  activePageKey: string | null;
  onJump: (floorId: string, pageIndex: number) => void;
}) {
  const bookmarksState = useFloorRailBookmarks({
    walkthroughId,
    entries,
    activePageKey,
    onJump,
  });
  const {
    bookmarks,
    expandedFolders,
    setExpandedFolders,
    replaceBookmarks,
  } = bookmarksState;

  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [offsetLeft, setOffsetLeft] = useState(0);
  const [dragMotionTick, setDragMotionTick] = useState(0);
  const [collapsingFolderIds, setCollapsingFolderIds] = useState<string[]>([]);
  const [expandingFolderIds, setExpandingFolderIds] = useState<string[]>([]);
  const [collapseLayoutLock, setCollapseLayoutLock] = useState(false);

  const collapseTimeoutsRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const expandTimeoutsRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const settleTimeoutsRef = useRef(new Set<ReturnType<typeof setTimeout>>());
  const collapseLayoutLockTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoExpandedFoldersRef = useRef(new Set<string>());
  const autoExpandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoExpandFolderRef = useRef<string | null>(null);
  const pointerPositionRef = useRef<{ x: number; y: number } | null>(null);
  const pointerMoveListenerRef = useRef<((event: PointerEvent | MouseEvent) => void) | null>(
    null,
  );
  const collapsedDragFolderIdRef = useRef<string | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, {}), useSensor(KeyboardSensor, {}));

  const bookmarkTree = useMemo(() => {
    const applyCollapseState = (items: BookmarkTreeNode[]): BookmarkTreeNode[] =>
      items.map((item) => {
        const children = applyCollapseState(item.children ?? []);
        return {
          ...item,
          children,
          collapsed:
            item.type === "folder" && children.length
              ? !expandedFolders.has(item.id)
              : undefined,
        };
      });
    return applyCollapseState(buildBookmarkNodeTree(bookmarks));
  }, [bookmarks, expandedFolders]);

  const flattenedItems = useMemo(() => {
    const flattenedTree = flattenBookmarkTreeForSort(bookmarkTree);
    const collapsedItems = flattenedTree.reduce<string[]>(
      (acc, { children, collapsed, id }) =>
        collapsed && children?.length ? [...acc, id] : acc,
      [],
    );
    return removeChildrenOf(
      flattenedTree,
      activeId ? [activeId, ...collapsedItems] : collapsedItems,
    );
  }, [activeId, bookmarkTree]);

  const projected =
    activeId && overId
      ? getBookmarkProjection(
          flattenedItems,
          activeId,
          overId,
          offsetLeft,
          BOOKMARK_INDENTATION_WIDTH,
        )
      : null;
  const sortedIds = useMemo(() => flattenedItems.map(({ id }) => id), [flattenedItems]);
  const activeSortableItem = activeId
    ? flattenedItems.find(({ id }) => id === activeId)
    : null;

  const restrictBookmarkTreeDrag = useMemo<Modifier>(
    () =>
      ({ active, transform }) => {
        const minimumX = -((activeSortableItem?.depth ?? 0) * BOOKMARK_INDENTATION_WIDTH);
        const activeRow = active?.id
          ? document.querySelector<HTMLElement>(`[data-bookmark-row-id="${active.id}"]`)
          : null;
        const listNode = activeRow?.closest<HTMLElement>("[data-bookmark-tree-list]");

        if (!activeRow || !listNode) {
          return {
            ...transform,
            x: Math.max(transform.x, minimumX),
          };
        }

        const rowRects = Array.from(
          listNode.querySelectorAll<HTMLElement>("[data-bookmark-row-id]"),
        )
          .map((row) => ({
            top: row.offsetTop,
            bottom: row.offsetTop + row.offsetHeight,
          }))
          .filter((rect) => rect.bottom > rect.top);

        if (!rowRects.length) {
          return {
            ...transform,
            x: Math.max(transform.x, minimumX),
          };
        }

        const top = Math.min(...rowRects.map((rect) => rect.top));
        const bottom = Math.max(...rowRects.map((rect) => rect.bottom));

        return {
          ...transform,
          x: Math.max(transform.x, minimumX),
          y: Math.min(
            Math.max(transform.y, top - activeRow.offsetTop),
            bottom - (activeRow.offsetTop + activeRow.offsetHeight),
          ),
        };
      },
    [activeSortableItem?.depth],
  );

  const expandFolderOnly = useCallback(
    (folderId: string, sourceTree: BookmarkTreeNode[]) => {
      if (!folderId) return;
      const descendantFolderIds = collectDescendantFolderIds(sourceTree, folderId);

      setExpandedFolders((prev) => {
        const next = new Set(prev);
        descendantFolderIds.forEach((descendantId) => next.delete(descendantId));
        next.add(folderId);
        return next;
      });
      setExpandingFolderIds((ids) => ids.filter((id) => !descendantFolderIds.includes(id)));
      setCollapsingFolderIds((ids) => ids.filter((id) => !descendantFolderIds.includes(id)));
    },
    [setExpandedFolders],
  );

  const clearAutoExpandTimer = useCallback(() => {
    if (autoExpandTimerRef.current) {
      clearTimeout(autoExpandTimerRef.current);
      autoExpandTimerRef.current = null;
    }
    autoExpandFolderRef.current = null;
  }, []);

  const getGroupAnimationState = useCallback(
    (item: FlattenedBookmarkItem): BookmarkGroupAnimationState => {
      let currentParentId = item.parentId;
      while (currentParentId) {
        if (collapsingFolderIds.includes(currentParentId)) return "collapsing";
        if (expandingFolderIds.includes(currentParentId)) return "expanding";
        currentParentId =
          flattenedItems.find((candidate) => candidate.id === currentParentId)?.parentId ??
          null;
      }
      return null;
    },
    [collapsingFolderIds, expandingFolderIds, flattenedItems],
  );

  const animateCollapseFolders = useCallback(
    (folderIds: string[]) => {
      const uniqueFolderIds = [...new Set(folderIds.filter(Boolean))];
      if (!uniqueFolderIds.length) return;

      setExpandingFolderIds((ids) => ids.filter((folderId) => !uniqueFolderIds.includes(folderId)));
      setCollapsingFolderIds((ids) => [...new Set([...ids, ...uniqueFolderIds])]);

      uniqueFolderIds.forEach((folderId) => {
        const pendingCollapse = collapseTimeoutsRef.current.get(folderId);
        if (pendingCollapse) clearTimeout(pendingCollapse);

        const timeout = setTimeout(() => {
          if (collapseLayoutLockTimeoutRef.current) {
            clearTimeout(collapseLayoutLockTimeoutRef.current);
          }
          setCollapseLayoutLock(true);
          setExpandedFolders((prev) => {
            if (!prev.has(folderId)) return prev;
            const next = new Set(prev);
            next.delete(folderId);
            return next;
          });
          setCollapsingFolderIds((ids) => ids.filter((id) => id !== folderId));
          collapseTimeoutsRef.current.delete(folderId);
          // Two frames so the collapsed layout paints before sortable layout
          // animations are unlocked, otherwise rows glide from stale offsets.
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              collapseLayoutLockTimeoutRef.current = setTimeout(() => {
                setCollapseLayoutLock(false);
                collapseLayoutLockTimeoutRef.current = null;
              }, GROUP_POST_COLLAPSE_LAYOUT_LOCK_MS);
            });
          });
        }, GROUP_COLLAPSE_ANIMATION_MS);

        collapseTimeoutsRef.current.set(folderId, timeout);
      });
    },
    [setExpandedFolders],
  );

  const toggleExpand = useCallback(
    (folderId: string) => {
      if (expandedFolders.has(folderId)) {
        animateCollapseFolders([folderId]);
        return;
      }

      const pendingCollapse = collapseTimeoutsRef.current.get(folderId);
      if (pendingCollapse) {
        clearTimeout(pendingCollapse);
        collapseTimeoutsRef.current.delete(folderId);
      }
      setCollapsingFolderIds((ids) => ids.filter((id) => id !== folderId));
      expandFolderOnly(folderId, bookmarkTree);
      setExpandingFolderIds((ids) => [...new Set([...ids, folderId])]);
      const timeout = setTimeout(() => {
        setExpandingFolderIds((ids) => ids.filter((id) => id !== folderId));
        expandTimeoutsRef.current.delete(folderId);
      }, GROUP_COLLAPSE_ANIMATION_MS);
      expandTimeoutsRef.current.set(folderId, timeout);
    },
    [animateCollapseFolders, bookmarkTree, expandFolderOnly, expandedFolders],
  );

  const getAutoExpandTargetFromPointer = useCallback(() => {
    if (offsetLeft < GROUP_AUTO_EXPAND_OFFSET_PX || !pointerPositionRef.current) return null;

    const { y } = pointerPositionRef.current;
    const candidates = flattenedItems
      .filter(
        (item) =>
          item.id !== activeId &&
          item.type === "folder" &&
          item.collapsed &&
          (item.children?.length ?? 0) > 0,
      )
      .map((item) => {
        const element = document.querySelector<HTMLElement>(
          `[data-bookmark-row-id="${item.id}"]`,
        );
        const rect = element?.getBoundingClientRect();
        if (!rect) return null;
        const topZone = rect.top - 14;
        const bottomZone = rect.bottom + 30;
        if (y < topZone || y > bottomZone) return null;
        return { item, distance: Math.abs(y - (rect.top + rect.height / 2)) };
      })
      .filter((candidate): candidate is { item: FlattenedBookmarkItem; distance: number } =>
        Boolean(candidate),
      )
      .sort((a, b) => a.distance - b.distance);

    return candidates[0]?.item ?? null;
  }, [activeId, flattenedItems, offsetLeft]);

  const scheduleSettleTimeout = useCallback((callback: () => void, delayMs: number) => {
    const timeout = setTimeout(() => {
      settleTimeoutsRef.current.delete(timeout);
      callback();
    }, delayMs);
    settleTimeoutsRef.current.add(timeout);
  }, []);

  const handleDragStart = useCallback(
    ({ active, activatorEvent }: DragStartEvent) => {
      const activeItemId = String(active.id);
      const activeItem = flattenedItems.find((item) => item.id === activeItemId);
      if (
        activeItem?.type === "folder" &&
        (activeItem.children?.length ?? 0) > 0 &&
        expandedFolders.has(activeItemId)
      ) {
        collapsedDragFolderIdRef.current = activeItemId;
        setExpandedFolders((prev) => {
          if (!prev.has(activeItemId)) return prev;
          const next = new Set(prev);
          next.delete(activeItemId);
          return next;
        });
        setCollapsingFolderIds((ids) => ids.filter((id) => id !== activeItemId));
        setExpandingFolderIds((ids) => ids.filter((id) => id !== activeItemId));
      }
      setActiveId(activeItemId);
      setOverId(activeItemId);
      setDragMotionTick(0);
      autoExpandedFoldersRef.current.clear();
      const pointerEvent = activatorEvent as Partial<PointerEvent>;
      if (
        typeof pointerEvent?.clientX === "number" &&
        typeof pointerEvent?.clientY === "number"
      ) {
        pointerPositionRef.current = { x: pointerEvent.clientX, y: pointerEvent.clientY };
      }
      pointerMoveListenerRef.current = (event: PointerEvent | MouseEvent) => {
        pointerPositionRef.current = { x: event.clientX, y: event.clientY };
      };
      window.addEventListener("pointermove", pointerMoveListenerRef.current, {
        passive: true,
      });
      window.addEventListener("mousemove", pointerMoveListenerRef.current, {
        passive: true,
      });
      document.body.style.setProperty("cursor", "grabbing");
    },
    [expandedFolders, flattenedItems, setExpandedFolders],
  );

  const handleDragMove = useCallback(({ delta }: DragMoveEvent) => {
    setOffsetLeft(delta.x);
    setDragMotionTick((value) => value + 1);
  }, []);

  const handleDragOver = useCallback(({ over }: DragOverEvent) => {
    setOverId(over ? String(over.id) : null);
  }, []);

  const resetDragState = useCallback(() => {
    clearAutoExpandTimer();
    if (pointerMoveListenerRef.current) {
      window.removeEventListener("pointermove", pointerMoveListenerRef.current);
      window.removeEventListener("mousemove", pointerMoveListenerRef.current);
      pointerMoveListenerRef.current = null;
    }
    pointerPositionRef.current = null;
    autoExpandedFoldersRef.current.clear();
    setActiveId(null);
    setOverId(null);
    setOffsetLeft(0);
    setDragMotionTick(0);
    document.body.style.setProperty("cursor", "");
  }, [clearAutoExpandTimer]);

  const handleDragEnd = useCallback(
    ({ active, over }: DragEndEvent) => {
      const autoExpandedFolderIds = Array.from(autoExpandedFoldersRef.current);
      const draggedCollapsedFolderId = collapsedDragFolderIdRef.current;
      collapsedDragFolderIdRef.current = null;
      const finalParentId = projected?.parentId ?? null;
      const foldersToRecollapse = autoExpandedFolderIds.filter(
        (folderId) => folderId !== finalParentId,
      );

      if (projected && over) {
        const { parentId } = projected;
        const nextTree = applyBookmarkTreeProjection(
          bookmarkTree,
          String(active.id),
          String(over.id),
          projected,
        );
        if (nextTree !== bookmarkTree) {
          replaceBookmarks(flattenTreeToBookmarks(nextTree));
          if (parentId) {
            expandFolderOnly(parentId, nextTree);
          }
        }
      }

      resetDragState();
      if (draggedCollapsedFolderId) {
        scheduleSettleTimeout(() => {
          expandFolderOnly(draggedCollapsedFolderId, bookmarkTree);
        }, GROUP_DRAG_SETTLE_COLLAPSE_DELAY_MS);
      }
      if (foldersToRecollapse.length) {
        scheduleSettleTimeout(() => {
          animateCollapseFolders(foldersToRecollapse);
        }, GROUP_DRAG_SETTLE_COLLAPSE_DELAY_MS);
      }
    },
    [
      animateCollapseFolders,
      bookmarkTree,
      expandFolderOnly,
      projected,
      replaceBookmarks,
      resetDragState,
      scheduleSettleTimeout,
    ],
  );

  const handleDragCancel = useCallback(
    () => {
      const foldersToRecollapse = Array.from(autoExpandedFoldersRef.current);
      const draggedCollapsedFolderId = collapsedDragFolderIdRef.current;
      collapsedDragFolderIdRef.current = null;
      resetDragState();
      if (draggedCollapsedFolderId) {
        expandFolderOnly(draggedCollapsedFolderId, bookmarkTree);
      }
      animateCollapseFolders(foldersToRecollapse);
    },
    [animateCollapseFolders, bookmarkTree, expandFolderOnly, resetDragState],
  );

  useEffect(() => {
    const collapseTimeouts = collapseTimeoutsRef.current;
    const expandTimeouts = expandTimeoutsRef.current;
    const settleTimeouts = settleTimeoutsRef.current;
    return () => {
      clearAutoExpandTimer();
      collapseTimeouts.forEach((timeout) => clearTimeout(timeout));
      collapseTimeouts.clear();
      expandTimeouts.forEach((timeout) => clearTimeout(timeout));
      expandTimeouts.clear();
      settleTimeouts.forEach((timeout) => clearTimeout(timeout));
      settleTimeouts.clear();
      if (collapseLayoutLockTimeoutRef.current) {
        clearTimeout(collapseLayoutLockTimeoutRef.current);
        collapseLayoutLockTimeoutRef.current = null;
      }
      if (pointerMoveListenerRef.current) {
        window.removeEventListener("pointermove", pointerMoveListenerRef.current);
        window.removeEventListener("mousemove", pointerMoveListenerRef.current);
        pointerMoveListenerRef.current = null;
      }
      document.body.style.setProperty("cursor", "");
    };
  }, [clearAutoExpandTimer]);

  useEffect(() => {
    if (!activeId) {
      clearAutoExpandTimer();
      return;
    }

    const autoExpandTarget =
      (overId && activeId !== overId
        ? getAutoExpandTargetFolder(flattenedItems, activeId, overId, offsetLeft)
        : null) ?? getAutoExpandTargetFromPointer();

    if (!autoExpandTarget || autoExpandTarget.id === activeId) {
      clearAutoExpandTimer();
      return;
    }

    if (autoExpandFolderRef.current === autoExpandTarget.id) return;

    clearAutoExpandTimer();
    autoExpandFolderRef.current = autoExpandTarget.id;
    autoExpandTimerRef.current = setTimeout(() => {
      autoExpandedFoldersRef.current.add(autoExpandTarget.id);
      expandFolderOnly(autoExpandTarget.id, bookmarkTree);
      setExpandingFolderIds((ids) => [...new Set([...ids, autoExpandTarget.id])]);
      scheduleSettleTimeout(() => {
        setExpandingFolderIds((ids) => ids.filter((id) => id !== autoExpandTarget.id));
      }, GROUP_COLLAPSE_ANIMATION_MS);
      autoExpandTimerRef.current = null;
      autoExpandFolderRef.current = null;
    }, GROUP_AUTO_EXPAND_DELAY_MS);
  }, [
    activeId,
    bookmarkTree,
    clearAutoExpandTimer,
    dragMotionTick,
    expandFolderOnly,
    flattenedItems,
    getAutoExpandTargetFromPointer,
    offsetLeft,
    overId,
    scheduleSettleTimeout,
  ]);

  const addToGroupTarget = bookmarksState.addToGroupTargetId
    ? bookmarks.find((bookmark) => bookmark.id === bookmarksState.addToGroupTargetId) ?? null
    : null;

  return (
    <div className="flex h-full flex-col bg-[var(--bg-chrome)]" style={{ fontFamily: FONT_FAMILY }}>
      <div className="flex h-[50px] shrink-0 items-center justify-between border-b border-[var(--border-1)] bg-[var(--bg-chrome)] p-3">
        <h3 className="m-0 text-[13px] font-semibold text-[var(--text-primary)]">Bookmarks</h3>
        <button
          type="button"
          onClick={() => bookmarksState.setIsEditMode((current) => !current)}
          className="flex h-[26px] items-center gap-1 rounded-md px-[10px] text-[12px] font-medium text-white hover:brightness-110"
          style={{
            background: bookmarksState.isEditMode ? RAIL_ACCENT : RAIL_HOVER_BG,
          }}
        >
          <RailIcon name="edit" size={12} color="#ffffff" />
          {bookmarksState.isEditMode ? "Done" : "Edit"}
        </button>
      </div>

      <div className="relative flex-1 overflow-y-auto p-[6px] app-scrollbar">
        <style>{`
          @keyframes bookmarkGroupExpand {
            from {
              opacity: 0;
              max-height: 0;
              padding-top: 0;
              padding-bottom: 0;
            }
            to {
              opacity: 1;
              max-height: 33px;
              padding-top: 1px;
              padding-bottom: 1px;
            }
          }

          @keyframes bookmarkGroupCollapse {
            from {
              opacity: 1;
              max-height: 33px;
              padding-top: 1px;
              padding-bottom: 1px;
            }
            to {
              opacity: 0;
              max-height: 0;
              padding-top: 0;
              padding-bottom: 0;
            }
          }
        `}</style>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictBookmarkTreeDrag]}
          measuring={bookmarkTreeMeasuring}
          onDragStart={handleDragStart}
          onDragMove={handleDragMove}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <SortableContext items={sortedIds} strategy={verticalListSortingStrategy}>
            {bookmarkTree.length === 0 ? (
              <div className="px-5 py-10 text-center text-[13px] text-[var(--text-muted)]">
                No bookmarks yet. Create one to get started.
              </div>
            ) : (
              <div data-bookmark-tree-list className="m-0 p-0">
                {flattenedItems.map((item) => (
                  <BookmarkTreeRow
                    key={item.id}
                    item={item}
                    depth={item.depth}
                    projectedDepth={
                      item.id === activeId && projected ? projected.depth : null
                    }
                    isEditMode={bookmarksState.isEditMode}
                    isDraggingAny={Boolean(activeId)}
                    isVisuallyCollapsed={collapsingFolderIds.includes(item.id)}
                    groupAnimationState={getGroupAnimationState(item)}
                    isGroupAnimationActive={
                      collapseLayoutLock ||
                      collapsingFolderIds.length > 0 ||
                      expandingFolderIds.length > 0
                    }
                    childCount={item.id === activeId ? (item.children?.length ?? 0) : 0}
                    isSelected={bookmarksState.selectedBookmarkId === item.id}
                    maxSheetNumber={bookmarksState.maxSheetNumber}
                    onToggle={toggleExpand}
                    onNavigate={bookmarksState.navigateBookmark}
                    onSelect={bookmarksState.setSelectedBookmarkId}
                    onRename={(id, name) => bookmarksState.updateBookmark(id, { name })}
                    onPageChange={bookmarksState.updateBookmarkSheet}
                    onAddChild={(folderId) => {
                      if (bookmarksState.isEditMode) {
                        bookmarksState.openAddToGroupModal(folderId);
                      } else {
                        bookmarksState.addChildBookmark(folderId);
                      }
                    }}
                    onDelete={bookmarksState.deleteBookmark}
                  />
                ))}
              </div>
            )}
          </SortableContext>
        </DndContext>
      </div>

      <BookmarkCreateMenu
        menuRef={bookmarksState.menuRef}
        showCreateMenu={bookmarksState.showCreateMenu}
        entriesLength={entries.length}
        newBookmarkName={bookmarksState.newBookmarkName}
        newBookmarkSheet={bookmarksState.newBookmarkSheet}
        onToggleCreateMenu={bookmarksState.toggleCreateMenu}
        onOpenGroupModal={bookmarksState.openGroupModal}
        onBookmarkNameChange={bookmarksState.setNewBookmarkName}
        onBookmarkSheetChange={bookmarksState.setNewBookmarkSheet}
        onUseCurrentSheet={bookmarksState.useCurrentSheet}
        onCreateBookmark={bookmarksState.createBookmark}
      />

      {bookmarksState.showGroupModal ? (
        <BookmarkGroupModal
          groupName={bookmarksState.groupName}
          drafts={bookmarksState.groupDrafts}
          existingCandidates={bookmarksState.rootLevelBookmarks}
          activeSheetNumber={bookmarksState.activeEntry?.sheetNumber ?? null}
          maxSheetNumber={bookmarksState.maxSheetNumber}
          onGroupNameChange={bookmarksState.setGroupName}
          onDraftsChange={bookmarksState.setGroupDrafts}
          onClose={bookmarksState.closeGroupModal}
          onSave={bookmarksState.saveGroup}
        />
      ) : null}

      {addToGroupTarget ? (
        <BookmarkAddToGroupModal
          targetGroupName={addToGroupTarget.name}
          drafts={bookmarksState.addToGroupDrafts}
          existingCandidates={bookmarks.filter(
            (bookmark) =>
              bookmark.type === "bookmark" && bookmark.parentId !== addToGroupTarget.id,
          )}
          activeSheetNumber={bookmarksState.activeEntry?.sheetNumber ?? null}
          maxSheetNumber={bookmarksState.maxSheetNumber}
          onDraftsChange={bookmarksState.setAddToGroupDrafts}
          onClose={bookmarksState.closeAddToGroupModal}
          onSave={bookmarksState.saveAddToGroup}
        />
      ) : null}
    </div>
  );
}
