import { useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  normalizeBookmarkSheetInput,
  type BookmarkDropTarget,
  type RailBookmark,
  type SheetEntry,
} from "./floor-rail-model";
import type { BookmarkKeyboardMove } from "./floor-rail-bookmark-reorder";
import { RailIcon } from "./floor-rail-icons";
import {
  RAIL_ACCENT,
  RAIL_ACCENT_BG,
  RAIL_PANEL_BG,
  RAIL_TEXT_MUTED,
} from "./floor-rail-bookmark-styles";

export function BookmarkRow({
  bookmark,
  childrenByParent,
  entries,
  expandedFolders,
  isEditMode,
  selectedBookmarkId,
  draggedBookmarkId,
  dropTarget,
  onToggleFolder,
  onSelectBookmark,
  onNavigate,
  onUpdateBookmark,
  onDeleteBookmark,
  onAddToGroup,
  onDragStart,
  onKeyboardMove,
  depth = 0,
}: {
  bookmark: RailBookmark;
  childrenByParent: Map<string | null, RailBookmark[]>;
  entries: SheetEntry[];
  expandedFolders: Set<string>;
  isEditMode: boolean;
  selectedBookmarkId: string | null;
  draggedBookmarkId: string | null;
  dropTarget: BookmarkDropTarget | null;
  onToggleFolder: (id: string) => void;
  onSelectBookmark: (id: string) => void;
  onNavigate: (bookmark: RailBookmark) => void;
  onUpdateBookmark: (id: string, updates: Partial<RailBookmark>) => void;
  onDeleteBookmark: (id: string) => void;
  onAddToGroup: (id: string) => void;
  onDragStart: (id: string, event: ReactPointerEvent<HTMLElement>) => void;
  onKeyboardMove: (id: string, direction: BookmarkKeyboardMove) => void;
  depth?: number;
}) {
  const [editName, setEditName] = useState(bookmark.name);
  const [editSheet, setEditSheet] = useState(
    bookmark.sheetNumber ? String(bookmark.sheetNumber) : "",
  );
  const isFolder = bookmark.type === "folder";
  const isExpanded = expandedFolders.has(bookmark.id);
  const isSelected = selectedBookmarkId === bookmark.id;
  const children = childrenByParent.get(bookmark.id) ?? [];
  const activeDropPosition =
    dropTarget?.id === bookmark.id ? dropTarget.position : null;

  const saveName = () => {
    const name = editName.trim();
    if (name && name !== bookmark.name) onUpdateBookmark(bookmark.id, { name });
    else setEditName(bookmark.name);
  };

  const saveSheet = () => {
    if (isFolder) return;
    const normalized = normalizeBookmarkSheetInput(editSheet, entries.length);
    const sheetNumber = normalized
      ? Number.parseInt(normalized, 10)
      : bookmark.sheetNumber;
    const entry = entries.find((item) => item.sheetNumber === sheetNumber);
    if (!entry) {
      setEditSheet(bookmark.sheetNumber ? String(bookmark.sheetNumber) : "");
      return;
    }
    onUpdateBookmark(bookmark.id, {
      sheetNumber: entry.sheetNumber,
      sheetKey: entry.key,
      floorId: entry.floorId,
      pageIndex: entry.pageIndex,
    });
  };

  const moveFromKeyboard = (direction: BookmarkKeyboardMove) => {
    onKeyboardMove(bookmark.id, direction);
    requestAnimationFrame(() => {
      const handle = Array.from(
        document.querySelectorAll<HTMLElement>("[data-bookmark-reorder-id]"),
      ).find((element) => element.dataset.bookmarkReorderId === bookmark.id);
      handle?.focus();
    });
  };

  return (
    <div
      role="treeitem"
      aria-level={depth + 1}
      aria-expanded={isFolder ? isExpanded : undefined}
      aria-selected={isSelected}
    >
      <div
        data-bookmark-row-id={bookmark.id}
        data-bookmark-type={bookmark.type}
        className="relative mb-px flex items-center rounded-md border border-transparent text-[13px] text-[var(--text-primary)] transition-colors"
        style={{
          padding: isEditMode ? "3px 6px" : "5px 8px",
          background:
            activeDropPosition === "inside" || isSelected
              ? RAIL_ACCENT_BG
              : "transparent",
          borderColor:
            activeDropPosition === "inside" ? RAIL_ACCENT : "transparent",
          opacity: draggedBookmarkId === bookmark.id ? 0.4 : 1,
          marginLeft: depth > 0 ? "16px" : "0",
          gap: isEditMode ? "6px" : "4px",
        }}
        onMouseEnter={(event) => {
          if (!isSelected && !isEditMode) {
            event.currentTarget.style.background = RAIL_PANEL_BG;
          }
        }}
        onMouseLeave={(event) => {
          if (!isSelected && !isEditMode) {
            event.currentTarget.style.background = "transparent";
          }
        }}
      >
        {activeDropPosition === "before" || activeDropPosition === "after" ? (
          <span
            className="pointer-events-none absolute left-1 right-1 h-[2px] rounded-full"
            style={{
              background: RAIL_ACCENT,
              top: activeDropPosition === "before" ? "-2px" : "auto",
              bottom: activeDropPosition === "after" ? "-2px" : "auto",
            }}
          />
        ) : null}

        {isEditMode ? (
          <button
            type="button"
            onPointerDown={(event) => onDragStart(bookmark.id, event)}
            onKeyDown={(event) => {
              const directionByKey: Partial<
                Record<string, BookmarkKeyboardMove>
              > = {
                ArrowUp: "up",
                ArrowDown: "down",
                ArrowRight: "in",
                ArrowLeft: "out",
              };
              const direction = directionByKey[event.key];
              if (!direction) return;
              event.preventDefault();
              moveFromKeyboard(direction);
            }}
            data-bookmark-reorder-id={bookmark.id}
            aria-label={`Reorder ${bookmark.name}`}
            aria-describedby="bookmark-reorder-instructions"
            className="flex h-7 w-5 shrink-0 touch-none cursor-grab items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] active:cursor-grabbing"
            title="Drag, or use arrow keys to reorder"
          >
            <RailIcon name="grip" size={15} color="currentColor" />
          </button>
        ) : null}

        {isFolder ? (
          <button
            type="button"
            onClick={() => onToggleFolder(bookmark.id)}
            aria-label={`${isExpanded ? "Collapse" : "Expand"} ${bookmark.name}`}
            aria-expanded={isExpanded}
            className="mr-[6px] flex w-4 shrink-0 items-center justify-center rounded p-[2px] text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)]"
          >
            <RailIcon
              name={isExpanded ? "chevronDown" : "chevronRight"}
              size={12}
              color={RAIL_TEXT_MUTED}
            />
          </button>
        ) : (
          <span className="w-[27px] shrink-0" />
        )}

        {isEditMode ? (
          <>
            <input
              type="text"
              aria-label={`Name for ${bookmark.name}`}
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              onBlur={saveName}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  saveName();
                  event.currentTarget.blur();
                }
                if (event.key === "Escape") {
                  setEditName(bookmark.name);
                  event.currentTarget.blur();
                }
              }}
              className="min-w-0 flex-1 rounded border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-[3px] py-[3px] text-left text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
            {!isFolder ? (
              <input
                type="text"
                aria-label={`Sheet for ${bookmark.name}`}
                inputMode="numeric"
                pattern="[0-9]*"
                value={editSheet}
                onChange={(event) =>
                  setEditSheet(
                    normalizeBookmarkSheetInput(event.target.value, entries.length),
                  )
                }
                onBlur={saveSheet}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    saveSheet();
                    event.currentTarget.blur();
                  }
                  if (event.key === "Escape") {
                    setEditSheet(
                      bookmark.sheetNumber ? String(bookmark.sheetNumber) : "",
                    );
                    event.currentTarget.blur();
                  }
                }}
                className="w-[4.5ch] rounded border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-[3px] py-[3px] text-center text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            ) : (
              <button
                type="button"
                onClick={() => onAddToGroup(bookmark.id)}
                aria-label={`Add bookmarks to ${bookmark.name}`}
                className="rounded px-1 py-[2px] text-[var(--accent)] hover:bg-[var(--bg-elev-2)]"
              >
                <RailIcon name="plus" size={12} color="currentColor" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    `Delete ${isFolder ? "group" : "bookmark"} "${bookmark.name}"?`,
                  )
                ) {
                  onDeleteBookmark(bookmark.id);
                }
              }}
              className="rounded px-1 py-[2px] hover:bg-[var(--destructive-bg)]"
              aria-label={`Delete ${isFolder ? "group" : "bookmark"} ${bookmark.name}`}
            >
              <RailIcon name="trash" size={12} color="#ff6b6b" />
            </button>
          </>
        ) : (
          <button
            type="button"
            aria-label={isFolder ? `Select ${bookmark.name}` : `Open ${bookmark.name}`}
            onClick={() => {
              onSelectBookmark(bookmark.id);
              if (isFolder) onToggleFolder(bookmark.id);
              else onNavigate(bookmark);
            }}
            className="flex min-w-0 flex-1 items-start text-left"
          >
            {isFolder ? (
              <span className="mr-2 mt-[1px] shrink-0">
                <RailIcon name="folder" size={14} color={RAIL_TEXT_MUTED} />
              </span>
            ) : null}
            <span className="min-w-0 flex-1 break-words leading-tight text-[var(--text-primary)]">
              {bookmark.name}
            </span>
            {!isFolder && bookmark.sheetNumber ? (
              <span className="ml-2 shrink-0 rounded bg-[var(--bg-elev-2)] px-[6px] py-[2px] text-[10px] font-semibold text-[var(--text-muted)]">
                {bookmark.sheetNumber}
              </span>
            ) : null}
          </button>
        )}
      </div>

      {isFolder && isExpanded ? (
        <div role="group">
          {children.map((child) => (
            <BookmarkRow
              key={child.id}
              bookmark={child}
              childrenByParent={childrenByParent}
              entries={entries}
              expandedFolders={expandedFolders}
              isEditMode={isEditMode}
              selectedBookmarkId={selectedBookmarkId}
              draggedBookmarkId={draggedBookmarkId}
              dropTarget={dropTarget}
              onToggleFolder={onToggleFolder}
              onSelectBookmark={onSelectBookmark}
              onNavigate={onNavigate}
              onUpdateBookmark={onUpdateBookmark}
              onDeleteBookmark={onDeleteBookmark}
              onAddToGroup={onAddToGroup}
              onDragStart={onDragStart}
              onKeyboardMove={onKeyboardMove}
              depth={depth + 1}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
