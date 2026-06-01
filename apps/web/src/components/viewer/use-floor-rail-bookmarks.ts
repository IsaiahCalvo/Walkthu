import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  buildBookmarkTree,
  getBookmarkDropPositionFromRect,
  moveBookmarkInTree,
  normalizeBookmarkSheetInput,
  safeReadBookmarks,
  storageKeyForWalkthrough,
  type BookmarkDropPosition,
  type BookmarkDropTarget,
  type RailBookmark,
  type SheetEntry,
} from "./floor-rail-model";
import {
  createBookmarkRecord,
  createFolderRecord,
  findBookmarkEntry,
  removeBookmarkBranch,
  rootBookmarkOrder,
} from "./floor-rail-bookmarks-model";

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
    safeReadBookmarks(walkthroughId),
  );
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [selectedBookmarkId, setSelectedBookmarkId] = useState<string | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [newBookmarkName, setNewBookmarkName] = useState("");
  const [newBookmarkSheet, setNewBookmarkSheet] = useState("");
  const [groupName, setGroupName] = useState("");
  const [draggedBookmarkId, setDraggedBookmarkId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<BookmarkDropTarget | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const activeEntry =
    entries.find((entry) => entry.key === activePageKey) ?? entries[0] ?? null;
  const childrenByParent = useMemo(() => buildBookmarkTree(bookmarks), [bookmarks]);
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
    const onMouseDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setShowCreateMenu(false);
      }
    };
    if (showCreateMenu) document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [showCreateMenu]);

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
      current.map((bookmark) =>
        bookmark.id === id ? { ...bookmark, ...updates } : bookmark,
      ),
    );
  }, []);

  const deleteBookmark = useCallback((id: string) => {
    setBookmarks((current) => removeBookmarkBranch(current, id));
  }, []);

  const createBookmark = useCallback(() => {
    const name = newBookmarkName.trim();
    const normalizedSheet = normalizeBookmarkSheetInput(newBookmarkSheet, entries.length);
    const sheetNumber = normalizedSheet ? Number.parseInt(normalizedSheet, 10) : NaN;
    const entry = entries.find((item) => item.sheetNumber === sheetNumber);
    if (!name || !entry) return;

    setBookmarks((current) => [
      ...current,
      createBookmarkRecord({
        name,
        entry,
        order: rootBookmarkOrder(current),
      }),
    ]);
    setNewBookmarkName("");
    setNewBookmarkSheet("");
    setShowCreateMenu(false);
  }, [entries, newBookmarkName, newBookmarkSheet]);

  const createFolder = useCallback(() => {
    const name = groupName.trim();
    if (!name) return;
    setBookmarks((current) => [
      ...current,
      createFolderRecord({
        name,
        order: rootBookmarkOrder(current),
      }),
    ]);
    setGroupName("");
    setShowGroupModal(false);
  }, [groupName]);

  const moveBookmark = useCallback(
    (draggedId: string, targetId: string, position: BookmarkDropPosition) => {
      setBookmarks((current) =>
        moveBookmarkInTree(current, draggedId, targetId, position),
      );
      setDraggedBookmarkId(null);
      setDropTarget(null);
      if (position === "inside") {
        setExpandedFolders((current) => new Set(current).add(targetId));
      }
    },
    [],
  );

  const startBookmarkDrag = useCallback(
    (draggedId: string, event: ReactMouseEvent<HTMLElement>) => {
      event.preventDefault();
      setDraggedBookmarkId(draggedId);
      setDropTarget(null);

      function updateDropTarget(clientX: number, clientY: number): BookmarkDropTarget | null {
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
      }

      function finishDrag(target: BookmarkDropTarget | null) {
        if (target) moveBookmark(draggedId, target.id, target.position);
        else {
          setDraggedBookmarkId(null);
          setDropTarget(null);
        }
        window.removeEventListener("mousemove", handleMouseMove);
        window.removeEventListener("mouseup", handleMouseUp);
      }

      function handleMouseMove(moveEvent: globalThis.MouseEvent) {
        moveEvent.preventDefault();
        updateDropTarget(moveEvent.clientX, moveEvent.clientY);
      }

      function handleMouseUp(upEvent: globalThis.MouseEvent) {
        finishDrag(updateDropTarget(upEvent.clientX, upEvent.clientY));
      }

      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp, { once: true });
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

  const openGroupModal = useCallback(() => {
    setShowGroupModal(true);
    setShowCreateMenu(false);
  }, []);

  const useCurrentSheet = useCallback(() => {
    if (activeEntry) setNewBookmarkSheet(String(activeEntry.sheetNumber));
  }, [activeEntry]);

  return {
    activeEntry,
    bookmarks,
    childrenByParent,
    createBookmark,
    createFolder,
    deleteBookmark,
    draggedBookmarkId,
    dropTarget,
    entries,
    expandedFolders,
    groupName,
    isEditMode,
    menuRef,
    moveBookmark,
    navigateBookmark,
    newBookmarkName,
    newBookmarkSheet,
    openGroupModal,
    rootBookmarks,
    selectedBookmarkId,
    setDropTarget,
    setGroupName,
    setIsEditMode,
    setNewBookmarkName,
    setNewBookmarkSheet,
    setSelectedBookmarkId,
    setShowGroupModal,
    showCreateMenu,
    showGroupModal,
    startBookmarkDrag,
    toggleCreateMenu,
    toggleFolder,
    updateBookmark,
    useCurrentSheet,
  };
}
