import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  getBookmarkDropPositionFromRect,
  normalizeBookmarkSheetInput,
  safeReadBookmarks,
  storageKeyForWalkthrough,
  type BookmarkDropPosition,
  type BookmarkDropTarget,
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
  buildSafeBookmarkTree,
  moveBookmarkByKeyboard,
  moveBookmarkRecord,
  normalizeBookmarkRecords,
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
  const [draggedBookmarkId, setDraggedBookmarkId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<BookmarkDropTarget | null>(null);
  const [reorderAnnouncement, setReorderAnnouncement] = useState("");
  const menuRef = useRef<HTMLDivElement | null>(null);
  const createMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const pointerDragCleanupRef = useRef<(() => void) | null>(null);
  const activeEntry =
    entries.find((entry) => entry.key === activePageKey) ?? entries[0] ?? null;
  const childrenByParent = useMemo(
    () => buildSafeBookmarkTree(bookmarks),
    [bookmarks],
  );
  const rootBookmarks = childrenByParent.get(null) ?? [];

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

  useEffect(
    () => () => {
      pointerDragCleanupRef.current?.();
    },
    [],
  );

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

  const moveBookmark = useCallback(
    (draggedId: string, targetId: string, position: BookmarkDropPosition) => {
      const dragged = bookmarks.find((bookmark) => bookmark.id === draggedId);
      const target = bookmarks.find((bookmark) => bookmark.id === targetId);
      const next = moveBookmarkRecord(bookmarks, draggedId, targetId, position);
      setDraggedBookmarkId(null);
      setDropTarget(null);
      if (!bookmarkStructureChanged(bookmarks, next)) {
        setReorderAnnouncement("");
        return;
      }
      setBookmarks(next);
      if (position === "inside") {
        setExpandedFolders((current) => new Set(current).add(targetId));
      }
      if (dragged && target) {
        setReorderAnnouncement(
          `${dragged.name} moved ${position} ${target.name}`,
        );
      }
    },
    [bookmarks],
  );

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

  const startBookmarkDrag = useCallback(
    (draggedId: string, event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      pointerDragCleanupRef.current?.();
      setDraggedBookmarkId(draggedId);
      setDropTarget(null);
      const pointerId = event.pointerId;

      const updateDropTarget = (
        clientX: number,
        clientY: number,
      ): BookmarkDropTarget | null => {
        if (typeof document.elementFromPoint !== "function") return null;
        const element = document.elementFromPoint(clientX, clientY);
        const row = element?.closest<HTMLElement>("[data-bookmark-row-id]");
        const id = row?.dataset.bookmarkRowId;
        if (!row || !id || id === draggedId) {
          setDropTarget(null);
          return null;
        }
        const position = getBookmarkDropPositionFromRect(
          row.getBoundingClientRect(),
          clientY,
          row.dataset.bookmarkType === "folder",
        );
        const nextTarget = { id, position };
        setDropTarget(nextTarget);
        return nextTarget;
      };

      const cleanup = () => {
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
        window.removeEventListener("pointercancel", handlePointerCancel);
        pointerDragCleanupRef.current = null;
      };
      const hasDifferentPointer = (pointerEvent: PointerEvent) =>
        pointerId > 0 && pointerEvent.pointerId !== pointerId;
      const handlePointerMove = (pointerEvent: PointerEvent) => {
        if (hasDifferentPointer(pointerEvent)) return;
        pointerEvent.preventDefault();
        updateDropTarget(pointerEvent.clientX, pointerEvent.clientY);
      };
      const handlePointerUp = (pointerEvent: PointerEvent) => {
        if (hasDifferentPointer(pointerEvent)) return;
        const target = updateDropTarget(pointerEvent.clientX, pointerEvent.clientY);
        cleanup();
        if (target) moveBookmark(draggedId, target.id, target.position);
        else {
          setDraggedBookmarkId(null);
          setDropTarget(null);
        }
      };
      const handlePointerCancel = (pointerEvent: PointerEvent) => {
        if (hasDifferentPointer(pointerEvent)) return;
        cleanup();
        setDraggedBookmarkId(null);
        setDropTarget(null);
      };

      pointerDragCleanupRef.current = cleanup;
      window.addEventListener("pointermove", handlePointerMove, { passive: false });
      window.addEventListener("pointerup", handlePointerUp);
      window.addEventListener("pointercancel", handlePointerCancel);
    },
    [moveBookmark],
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
    draggedBookmarkId,
    dropTarget,
    entries,
    expandedFolders,
    groupDrafts,
    groupName,
    isEditMode,
    menuRef,
    moveBookmark,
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
    setDropTarget,
    setGroupDrafts,
    setGroupName,
    setIsEditMode,
    setNewBookmarkName,
    setNewBookmarkSheet,
    setSelectedBookmarkId,
    showCreateMenu,
    showGroupModal,
    startBookmarkDrag,
    toggleCreateMenu,
    toggleFolder,
    updateBookmark,
    useCurrentSheet,
  };
}
