import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragStartEvent,
} from "@dnd-kit/core";
import {
  normalizeBookmarkSheetInput,
  safeReadBookmarks,
  storageKeyForWalkthrough,
  type RailBookmark,
  type SheetEntry,
} from "./floor-rail-model";
import {
  appendDraftsToFolder,
  createBookmarkRecord,
  createGroupWithDrafts,
  findBookmarkEntry,
  invalidGroupDraftCount,
  removeBookmarkBranch,
  rootBookmarkOrder,
  type GroupBookmarkDraft,
} from "./floor-rail-bookmarks-model";
import {
  applyBookmarkTreeProjection,
  buildBookmarkTreeItems,
  buildSafeBookmarkTree,
  flattenBookmarkTreeForSort,
  getBookmarkProjection,
  moveBookmarkByKeyboard,
  normalizeBookmarkRecords,
  removeChildrenOf,
  type BookmarkKeyboardMove,
} from "./floor-rail-bookmark-reorder";

function bookmarkStructureChanged(
  current: RailBookmark[],
  next: RailBookmark[],
) {
  if (current.length !== next.length) return true;
  const nextById = new Map(next.map((bookmark) => [bookmark.id, bookmark]));
  return current.some((bookmark) => {
    const nextBookmark = nextById.get(bookmark.id);
    return (
      !nextBookmark ||
      nextBookmark.parentId !== bookmark.parentId ||
      nextBookmark.order !== bookmark.order
    );
  });
}

export function useFloorRailBookmarks({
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
  const [bookmarks, setBookmarks] = useState<RailBookmark[]>(() =>
    normalizeBookmarkRecords(safeReadBookmarks(walkthroughId)),
  );
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [selectedBookmarkId, setSelectedBookmarkId] = useState<string | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [newBookmarkName, setNewBookmarkName] = useState("");
  const [newBookmarkSheet, setNewBookmarkSheet] = useState("");
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupDrafts, setGroupDrafts] = useState<GroupBookmarkDraft[]>([]);
  const [addToGroupTargetId, setAddToGroupTargetId] = useState<string | null>(null);
  const [addToGroupDrafts, setAddToGroupDrafts] = useState<GroupBookmarkDraft[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [offsetLeft, setOffsetLeft] = useState(0);
  const [reorderAnnouncement, setReorderAnnouncement] = useState("");
  const menuRef = useRef<HTMLDivElement | null>(null);
  const createMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const autoExpandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const collapsedDragFolderIdRef = useRef<string | null>(null);
  const activeEntry =
    entries.find((entry) => entry.key === activePageKey) ?? entries[0] ?? null;
  const childrenByParent = useMemo(
    () => buildSafeBookmarkTree(bookmarks),
    [bookmarks],
  );
  const rootBookmarks = childrenByParent.get(null) ?? [];
  const bookmarkTree = useMemo(
    () => buildBookmarkTreeItems(bookmarks, expandedFolders),
    [bookmarks, expandedFolders],
  );
  const flattenedItems = useMemo(() => {
    const flat = flattenBookmarkTreeForSort(bookmarkTree);
    const collapsedFolderIds = flat
      .filter((item) => item.collapsed && item.children.length > 0)
      .map((item) => item.id);
    return removeChildrenOf(
      flat,
      activeId ? [activeId, ...collapsedFolderIds] : collapsedFolderIds,
    );
  }, [activeId, bookmarkTree]);
  const projected = useMemo(
    () =>
      activeId && overId
        ? getBookmarkProjection(flattenedItems, activeId, overId, offsetLeft)
        : null,
    [activeId, flattenedItems, offsetLeft, overId],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(
        storageKeyForWalkthrough(walkthroughId),
        JSON.stringify(bookmarks),
      );
    } catch {
      // Browser storage can be unavailable in private modes.
    }
  }, [bookmarks, walkthroughId]);

  useEffect(() => {
    if (!showCreateMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setShowCreateMenu(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [showCreateMenu]);

  useEffect(() => {
    if (!activeId || offsetLeft < 18) {
      if (autoExpandTimerRef.current) clearTimeout(autoExpandTimerRef.current);
      autoExpandTimerRef.current = null;
      return;
    }
    const candidate = flattenedItems.find(
      (item) =>
        item.id === overId &&
        item.id !== activeId &&
        item.type === "folder" &&
        item.collapsed &&
        item.children.length > 0,
    );
    if (!candidate || expandedFolders.has(candidate.id)) return;
    if (autoExpandTimerRef.current) clearTimeout(autoExpandTimerRef.current);
    autoExpandTimerRef.current = setTimeout(() => {
      setExpandedFolders((current) => new Set(current).add(candidate.id));
      autoExpandTimerRef.current = null;
    }, 420);
    return () => {
      if (autoExpandTimerRef.current) clearTimeout(autoExpandTimerRef.current);
      autoExpandTimerRef.current = null;
    };
  }, [activeId, expandedFolders, flattenedItems, offsetLeft, overId]);

  const toggleFolder = useCallback((id: string) => {
    setExpandedFolders((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const updateBookmark = useCallback((id: string, updates: Partial<RailBookmark>) => {
    setBookmarks((current) =>
      normalizeBookmarkRecords(
        current.map((bookmark) =>
          bookmark.id === id ? { ...bookmark, ...updates } : bookmark,
        ),
      ),
    );
  }, []);

  const deleteBookmark = useCallback((id: string) => {
    setBookmarks((current) =>
      normalizeBookmarkRecords(removeBookmarkBranch(current, id)),
    );
  }, []);

  const createBookmark = useCallback(() => {
    const name = newBookmarkName.trim();
    const normalizedSheet = normalizeBookmarkSheetInput(
      newBookmarkSheet,
      entries.length,
    );
    const sheetNumber = normalizedSheet
      ? Number.parseInt(normalizedSheet, 10)
      : NaN;
    const entry = entries.find((item) => item.sheetNumber === sheetNumber);
    if (!name || !entry) return;

    setBookmarks((current) =>
      normalizeBookmarkRecords([
        ...current,
        createBookmarkRecord({
          name,
          entry,
          order: rootBookmarkOrder(current),
        }),
      ]),
    );
    setNewBookmarkName("");
    setNewBookmarkSheet("");
    setShowCreateMenu(false);
  }, [entries, newBookmarkName, newBookmarkSheet]);

  const openGroupModal = useCallback(() => {
    setGroupName("");
    setGroupDrafts([]);
    setShowGroupModal(true);
    setShowCreateMenu(false);
  }, []);

  const closeGroupModal = useCallback(() => {
    setShowGroupModal(false);
    setGroupName("");
    setGroupDrafts([]);
  }, []);

  const saveGroup = useCallback(() => {
    const name = groupName.trim();
    if (
      !name ||
      groupDrafts.length === 0 ||
      invalidGroupDraftCount(groupDrafts, entries.length) > 0
    ) {
      return false;
    }
    setBookmarks((current) =>
      createGroupWithDrafts({
        bookmarks: current,
        name,
        drafts: groupDrafts,
        entries,
      }),
    );
    closeGroupModal();
    return true;
  }, [closeGroupModal, entries, groupDrafts, groupName]);

  const openAddToGroupModal = useCallback((folderId: string) => {
    setAddToGroupTargetId(folderId);
    setAddToGroupDrafts([]);
  }, []);

  const closeAddToGroupModal = useCallback(() => {
    setAddToGroupTargetId(null);
    setAddToGroupDrafts([]);
  }, []);

  const saveAddToGroup = useCallback(() => {
    if (
      !addToGroupTargetId ||
      addToGroupDrafts.length === 0 ||
      invalidGroupDraftCount(addToGroupDrafts, entries.length) > 0
    ) {
      return false;
    }
    const folderId = addToGroupTargetId;
    setBookmarks((current) =>
      appendDraftsToFolder({
        bookmarks: current,
        folderId,
        drafts: addToGroupDrafts,
        entries,
      }),
    );
    setExpandedFolders((current) => new Set(current).add(folderId));
    closeAddToGroupModal();
    return true;
  }, [addToGroupDrafts, addToGroupTargetId, closeAddToGroupModal, entries]);

  const moveBookmarkWithKeyboard = useCallback(
    (bookmarkId: string, direction: BookmarkKeyboardMove) => {
      const current = bookmarks.find((bookmark) => bookmark.id === bookmarkId);
      if (!current) return;
      const next = moveBookmarkByKeyboard(bookmarks, bookmarkId, direction);
      if (!bookmarkStructureChanged(bookmarks, next)) {
        setReorderAnnouncement("");
        return;
      }
      const moved = next.find((bookmark) => bookmark.id === bookmarkId);
      setBookmarks(next);
      if (direction === "in" && moved?.parentId) {
        setExpandedFolders((expanded) => new Set(expanded).add(moved.parentId!));
      }
      const labels: Record<BookmarkKeyboardMove, string> = {
        up: "up",
        down: "down",
        in: "into the previous group",
        out: "out of its group",
      };
      setReorderAnnouncement(`${current.name} moved ${labels[direction]}`);
    },
    [bookmarks],
  );

  const resetDragState = useCallback(() => {
    if (autoExpandTimerRef.current) clearTimeout(autoExpandTimerRef.current);
    autoExpandTimerRef.current = null;
    setActiveId(null);
    setOverId(null);
    setOffsetLeft(0);
    document.body.style.removeProperty("cursor");
  }, []);

  const handleDragStart = useCallback(
    ({ active }: DragStartEvent) => {
      const id = String(active.id);
      const item = flattenedItems.find((bookmark) => bookmark.id === id);
      if (item?.type === "folder" && expandedFolders.has(id)) {
        collapsedDragFolderIdRef.current = id;
        setExpandedFolders((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        });
      }
      setActiveId(id);
      setOverId(id);
      setOffsetLeft(0);
      setReorderAnnouncement("");
      document.body.style.setProperty("cursor", "grabbing");
    },
    [expandedFolders, flattenedItems],
  );

  const handleDragMove = useCallback(({ delta }: DragMoveEvent) => {
    setOffsetLeft(delta.x);
  }, []);

  const handleDragOver = useCallback(({ over }: DragOverEvent) => {
    setOverId(over ? String(over.id) : null);
  }, []);

  const handleDragEnd = useCallback(
    ({ active, over }: DragEndEvent) => {
      const activeBookmark = bookmarks.find(
        (bookmark) => bookmark.id === String(active.id),
      );
      const targetBookmark = over
        ? bookmarks.find((bookmark) => bookmark.id === String(over.id))
        : null;
      if (projected && over) {
        const next = applyBookmarkTreeProjection(
          bookmarks,
          String(active.id),
          String(over.id),
          projected,
        );
        if (bookmarkStructureChanged(bookmarks, next)) {
          setBookmarks(next);
          if (projected.parentId) {
            setExpandedFolders((current) =>
              new Set(current).add(projected.parentId!),
            );
          }
          const moved = next.find((bookmark) => bookmark.id === String(active.id));
          const movedName = activeBookmark?.name ?? "Bookmark";
          if (moved?.parentId !== activeBookmark?.parentId) {
            const parent = moved?.parentId
              ? next.find((bookmark) => bookmark.id === moved.parentId)
              : null;
            setReorderAnnouncement(
              parent
                ? `${movedName} moved into ${parent.name}`
                : `${movedName} moved to the top level`,
            );
          } else if (targetBookmark && moved) {
            setReorderAnnouncement(
              `${movedName} moved ${moved.order < targetBookmark.order ? "before" : "after"} ${targetBookmark.name}`,
            );
          }
        }
      }
      const restoreFolderId = collapsedDragFolderIdRef.current;
      collapsedDragFolderIdRef.current = null;
      resetDragState();
      if (restoreFolderId) {
        window.setTimeout(
          () =>
            setExpandedFolders((current) =>
              new Set(current).add(restoreFolderId),
            ),
          70,
        );
      }
    },
    [bookmarks, projected, resetDragState],
  );

  const handleDragCancel = useCallback(
    () => {
      const restoreFolderId = collapsedDragFolderIdRef.current;
      collapsedDragFolderIdRef.current = null;
      resetDragState();
      if (restoreFolderId) {
        setExpandedFolders((current) => new Set(current).add(restoreFolderId));
      }
    },
    [resetDragState],
  );

  const navigateBookmark = useCallback(
    (bookmark: RailBookmark) => {
      const entry = findBookmarkEntry(bookmark, entries);
      if (entry) onJump(entry.floorId, entry.pageIndex);
    },
    [entries, onJump],
  );

  const toggleCreateMenu = useCallback(() => {
    setShowCreateMenu((current) => !current);
    if (activeEntry) setNewBookmarkSheet(String(activeEntry.sheetNumber));
  }, [activeEntry]);

  const useCurrentSheet = useCallback(() => {
    if (activeEntry) setNewBookmarkSheet(String(activeEntry.sheetNumber));
  }, [activeEntry]);

  return {
    activeEntry,
    addToGroupDrafts,
    addToGroupTargetId,
    bookmarks,
    childrenByParent,
    closeAddToGroupModal,
    closeGroupModal,
    createMenuButtonRef,
    createBookmark,
    deleteBookmark,
    activeId,
    entries,
    expandedFolders,
    groupDrafts,
    groupName,
    isEditMode,
    menuRef,
    flattenedItems,
    handleDragCancel,
    handleDragEnd,
    handleDragMove,
    handleDragOver,
    handleDragStart,
    moveBookmarkWithKeyboard,
    navigateBookmark,
    newBookmarkName,
    newBookmarkSheet,
    openAddToGroupModal,
    openGroupModal,
    reorderAnnouncement,
    rootBookmarks,
    saveAddToGroup,
    saveGroup,
    selectedBookmarkId,
    setAddToGroupDrafts,
    setGroupDrafts,
    setGroupName,
    setIsEditMode,
    setNewBookmarkName,
    setNewBookmarkSheet,
    setSelectedBookmarkId,
    showCreateMenu,
    showGroupModal,
    projected,
    toggleCreateMenu,
    toggleFolder,
    updateBookmark,
    useCurrentSheet,
  };
}
