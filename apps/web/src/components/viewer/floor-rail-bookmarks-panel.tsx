"use client";

import type { SheetEntry } from "./floor-rail-model";
import {
  BookmarkAddToGroupModal,
  BookmarkCreateMenu,
  BookmarkGroupModal,
} from "./floor-rail-bookmark-create-controls";
import { BookmarkRow } from "./floor-rail-bookmark-row";
import {
  FONT_FAMILY,
  RAIL_ACCENT,
  RAIL_HOVER_BG,
  RAIL_TEXT_MUTED,
} from "./floor-rail-bookmark-styles";
import { RailIcon } from "./floor-rail-icons";
import { useFloorRailBookmarks } from "./use-floor-rail-bookmarks";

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
  const bookmarks = useFloorRailBookmarks({
    walkthroughId,
    entries,
    activePageKey,
    onJump,
  });
  const addToGroupTarget = bookmarks.addToGroupTargetId
    ? bookmarks.bookmarks.find(
        (bookmark) => bookmark.id === bookmarks.addToGroupTargetId,
      ) ?? null
    : null;
  const bookmarkCandidates = bookmarks.bookmarks.filter(
    (bookmark) => bookmark.type === "bookmark",
  );

  return (
    <div
      className="flex h-full flex-col bg-[var(--bg-chrome)]"
      style={{ fontFamily: FONT_FAMILY }}
    >
      <div className="flex items-center justify-between border-b border-[var(--border-1)] bg-[var(--bg-chrome)] p-3">
        <h3 className="m-0 text-[13px] font-semibold text-[var(--text-primary)]">
          Bookmarks
        </h3>
        <button
          type="button"
          onClick={() => bookmarks.setIsEditMode((current) => !current)}
          className="flex items-center gap-1 rounded-md px-[10px] py-[6px] text-[12px] font-medium text-white"
          style={{
            background: bookmarks.isEditMode ? RAIL_ACCENT : RAIL_HOVER_BG,
          }}
        >
          <RailIcon name="edit" size={12} color={RAIL_TEXT_MUTED} />
          {bookmarks.isEditMode ? "Done" : "Edit"}
        </button>
      </div>

      <p id="bookmark-reorder-instructions" className="sr-only">
        Drag to move. With focus on a reorder handle, use Up and Down to move
        between siblings, Right to move into the previous group, and Left to
        move out of a group.
      </p>
      <p role="status" aria-live="polite" className="sr-only">
        {bookmarks.reorderAnnouncement}
      </p>

      <div className="relative flex-1 overflow-y-auto p-2 app-scrollbar">
        {bookmarks.rootBookmarks.length === 0 ? (
          <div className="px-5 py-10 text-center text-[13px] text-[var(--text-muted)]">
            No bookmarks yet. Create one to get started.
          </div>
        ) : (
          <div role="tree" aria-label="Bookmarks">
            {bookmarks.rootBookmarks.map((bookmark) => (
              <BookmarkRow
                key={bookmark.id}
                bookmark={bookmark}
                childrenByParent={bookmarks.childrenByParent}
                entries={entries}
                expandedFolders={bookmarks.expandedFolders}
                isEditMode={bookmarks.isEditMode}
                selectedBookmarkId={bookmarks.selectedBookmarkId}
                draggedBookmarkId={bookmarks.draggedBookmarkId}
                dropTarget={bookmarks.dropTarget}
                onToggleFolder={bookmarks.toggleFolder}
                onSelectBookmark={bookmarks.setSelectedBookmarkId}
                onNavigate={bookmarks.navigateBookmark}
                onUpdateBookmark={bookmarks.updateBookmark}
                onDeleteBookmark={bookmarks.deleteBookmark}
                onAddToGroup={bookmarks.openAddToGroupModal}
                onDragStart={bookmarks.startBookmarkDrag}
                onKeyboardMove={bookmarks.moveBookmarkWithKeyboard}
              />
            ))}
          </div>
        )}
      </div>

      <BookmarkCreateMenu
        menuRef={bookmarks.menuRef}
        triggerRef={bookmarks.createMenuButtonRef}
        showCreateMenu={bookmarks.showCreateMenu}
        entriesLength={entries.length}
        newBookmarkName={bookmarks.newBookmarkName}
        newBookmarkSheet={bookmarks.newBookmarkSheet}
        onToggleCreateMenu={bookmarks.toggleCreateMenu}
        onOpenGroupModal={bookmarks.openGroupModal}
        onBookmarkNameChange={bookmarks.setNewBookmarkName}
        onBookmarkSheetChange={bookmarks.setNewBookmarkSheet}
        onUseCurrentSheet={bookmarks.useCurrentSheet}
        onCreateBookmark={bookmarks.createBookmark}
      />

      {bookmarks.showGroupModal ? (
        <BookmarkGroupModal
          groupName={bookmarks.groupName}
          drafts={bookmarks.groupDrafts}
          existingCandidates={bookmarkCandidates}
          activeSheetNumber={bookmarks.activeEntry?.sheetNumber ?? null}
          maxSheetNumber={entries.length}
          onGroupNameChange={bookmarks.setGroupName}
          onDraftsChange={bookmarks.setGroupDrafts}
          onClose={bookmarks.closeGroupModal}
          onSave={bookmarks.saveGroup}
          returnFocusRef={bookmarks.createMenuButtonRef}
        />
      ) : null}

      {addToGroupTarget ? (
        <BookmarkAddToGroupModal
          targetGroupName={addToGroupTarget.name}
          drafts={bookmarks.addToGroupDrafts}
          existingCandidates={bookmarkCandidates.filter(
            (bookmark) => bookmark.parentId !== addToGroupTarget.id,
          )}
          activeSheetNumber={bookmarks.activeEntry?.sheetNumber ?? null}
          maxSheetNumber={entries.length}
          onDraftsChange={bookmarks.setAddToGroupDrafts}
          onClose={bookmarks.closeAddToGroupModal}
          onSave={bookmarks.saveAddToGroup}
        />
      ) : null}
    </div>
  );
}
