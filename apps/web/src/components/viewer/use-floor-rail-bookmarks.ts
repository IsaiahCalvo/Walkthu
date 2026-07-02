import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  normalizeBookmarkSheetInput,
  safeReadBookmarks,
  storageKeyForWalkthrough,
  type RailBookmark,
  type SheetEntry,
} from "./floor-rail-model";
import {
  appendDraftsToFolder,
  childBookmarkOrder,
  createBookmarkRecord,
  createGroupWithDrafts,
  findBookmarkEntry,
  invalidGroupDraftCount,
  removeBookmarkBranch,
  rootBookmarkOrder,
  type GroupBookmarkDraft,
} from "./floor-rail-bookmarks-model";

// Data layer for the bookmark tree: flat parentId/order records persisted to
// localStorage in one write per change (the dnd-kit panel hands back a whole
// reprojected array instead of Survey's per-row update calls).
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
  const [newBookmarkName, setNewBookmarkName] = useState("");
  const [newBookmarkSheet, setNewBookmarkSheet] = useState("");
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupDrafts, setGroupDrafts] = useState<GroupBookmarkDraft[]>([]);
  const [addToGroupTargetId, setAddToGroupTargetId] = useState<string | null>(null);
  const [addToGroupDrafts, setAddToGroupDrafts] = useState<GroupBookmarkDraft[]>([]);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const activeEntry =
    entries.find((entry) => entry.key === activePageKey) ?? entries[0] ?? null;
  const maxSheetNumber = entries.length;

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
    const onMouseDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setShowCreateMenu(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [showCreateMenu]);

  const rootLevelBookmarks = useMemo(
    () =>
      bookmarks
        .filter((bookmark) => bookmark.type === "bookmark" && !bookmark.parentId)
        .sort((a, b) => a.order - b.order),
    [bookmarks],
  );

  const replaceBookmarks = useCallback((next: RailBookmark[]) => {
    setBookmarks(next);
  }, []);

  const updateBookmark = useCallback((id: string, updates: Partial<RailBookmark>) => {
    setBookmarks((current) =>
      current.map((bookmark) =>
        bookmark.id === id ? { ...bookmark, ...updates } : bookmark,
      ),
    );
  }, []);

  const updateBookmarkSheet = useCallback(
    (id: string, sheetNumber: number) => {
      const entry = entries.find((item) => item.sheetNumber === sheetNumber);
      if (!entry) return false;
      updateBookmark(id, {
        sheetNumber: entry.sheetNumber,
        sheetKey: entry.key,
        floorId: entry.floorId,
        pageIndex: entry.pageIndex,
      });
      return true;
    },
    [entries, updateBookmark],
  );

  const deleteBookmark = useCallback((id: string) => {
    setBookmarks((current) => removeBookmarkBranch(current, id));
  }, []);

  const createBookmark = useCallback(() => {
    const name = newBookmarkName.trim();
    const normalizedSheet = normalizeBookmarkSheetInput(newBookmarkSheet, maxSheetNumber);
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
  }, [entries, maxSheetNumber, newBookmarkName, newBookmarkSheet]);

  const addChildBookmark = useCallback(
    (folderId: string) => {
      const entry = activeEntry;
      if (!entry) return;
      setBookmarks((current) => [
        ...current,
        {
          ...createBookmarkRecord({
            name: "New Bookmark",
            entry,
            order: childBookmarkOrder(current, folderId),
          }),
          parentId: folderId,
        },
      ]);
      setExpandedFolders((current) => new Set(current).add(folderId));
    },
    [activeEntry],
  );

  const openGroupModal = useCallback(() => {
    setShowGroupModal(true);
    setGroupName("");
    setGroupDrafts([]);
    setShowCreateMenu(false);
  }, []);

  const closeGroupModal = useCallback(() => {
    setShowGroupModal(false);
    setGroupName("");
    setGroupDrafts([]);
  }, []);

  const saveGroup = useCallback(() => {
    const name = groupName.trim();
    if (!name || groupDrafts.length === 0) return false;
    if (invalidGroupDraftCount(groupDrafts, maxSheetNumber) > 0) return false;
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
  }, [closeGroupModal, entries, groupDrafts, groupName, maxSheetNumber]);

  const openAddToGroupModal = useCallback((folderId: string) => {
    setAddToGroupTargetId(folderId);
    setAddToGroupDrafts([]);
  }, []);

  const closeAddToGroupModal = useCallback(() => {
    setAddToGroupTargetId(null);
    setAddToGroupDrafts([]);
  }, []);

  const saveAddToGroup = useCallback(() => {
    if (!addToGroupTargetId || addToGroupDrafts.length === 0) return false;
    if (invalidGroupDraftCount(addToGroupDrafts, maxSheetNumber) > 0) return false;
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
  }, [addToGroupDrafts, addToGroupTargetId, closeAddToGroupModal, entries, maxSheetNumber]);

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
    addChildBookmark,
    addToGroupDrafts,
    addToGroupTargetId,
    bookmarks,
    closeAddToGroupModal,
    closeGroupModal,
    createBookmark,
    deleteBookmark,
    expandedFolders,
    groupDrafts,
    groupName,
    isEditMode,
    maxSheetNumber,
    menuRef,
    navigateBookmark,
    newBookmarkName,
    newBookmarkSheet,
    openAddToGroupModal,
    openGroupModal,
    replaceBookmarks,
    rootLevelBookmarks,
    saveAddToGroup,
    saveGroup,
    selectedBookmarkId,
    setAddToGroupDrafts,
    setExpandedFolders,
    setGroupDrafts,
    setGroupName,
    setIsEditMode,
    setNewBookmarkName,
    setNewBookmarkSheet,
    setSelectedBookmarkId,
    showCreateMenu,
    showGroupModal,
    toggleCreateMenu,
    updateBookmark,
    updateBookmarkSheet,
    useCurrentSheet,
  };
}
