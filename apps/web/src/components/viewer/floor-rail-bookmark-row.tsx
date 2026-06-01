import { useState, type DragEvent, type MouseEvent as ReactMouseEvent } from "react";
import {
  getBookmarkDropPositionFromRect,
  normalizeBookmarkSheetInput,
  type BookmarkDropPosition,
  type BookmarkDropTarget,
  type RailBookmark,
  type SheetEntry,
} from "./floor-rail-model";
import { RailIcon } from "./floor-rail-icons";
import {
  RAIL_ACCENT,
  RAIL_ACCENT_BG,
  RAIL_PANEL_BG,
  RAIL_TEXT_MUTED,
} from "./floor-rail-bookmark-styles";

function getBookmarkDropPosition(
  event: DragEvent<HTMLElement>,
  isFolder: boolean,
): BookmarkDropPosition {
  const rect = event.currentTarget.getBoundingClientRect();
  return getBookmarkDropPositionFromRect(rect, event.clientY, isFolder);
}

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
  onDragStart,
  onDragOverBookmark,
  onDropBookmark,
  onClearDropTarget,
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
  onDragStart: (id: string, event: ReactMouseEvent<HTMLElement>) => void;
  onDragOverBookmark: (id: string, position: BookmarkDropPosition) => void;
  onDropBookmark: (targetId: string, position: BookmarkDropPosition) => void;
  onClearDropTarget: () => void;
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

  function saveSheet() {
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
  }

  return (
    <div>
      <div
        onDragOver={(event) => {
          if (isEditMode && draggedBookmarkId && draggedBookmarkId !== bookmark.id) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            onDragOverBookmark(bookmark.id, getBookmarkDropPosition(event, isFolder));
          }
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            onClearDropTarget();
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          if (draggedBookmarkId && draggedBookmarkId !== bookmark.id) {
            onDropBookmark(bookmark.id, getBookmarkDropPosition(event, isFolder));
          }
        }}
        data-bookmark-row-id={bookmark.id}
        data-bookmark-type={bookmark.type}
        className="relative mb-px flex items-center rounded-md border border-transparent text-[13px] text-[var(--text-primary)] transition-colors"
        style={{
          padding: isEditMode ? "3px 6px" : "5px 8px",
          background:
            activeDropPosition === "inside"
              ? RAIL_ACCENT_BG
              : isSelected
                ? RAIL_ACCENT_BG
                : "transparent",
          borderColor: activeDropPosition === "inside" ? RAIL_ACCENT : "transparent",
          opacity: draggedBookmarkId === bookmark.id ? 0.4 : 1,
          marginLeft: depth > 0 ? "16px" : "0",
          gap: isEditMode ? "6px" : "4px",
        }}
        onMouseEnter={(event) => {
          if (!isSelected && !isEditMode) event.currentTarget.style.background = RAIL_PANEL_BG;
        }}
        onMouseLeave={(event) => {
          if (!isSelected && !isEditMode) event.currentTarget.style.background = "transparent";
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
            onMouseDown={(event) => onDragStart(bookmark.id, event)}
            className="flex h-7 w-5 shrink-0 cursor-grab items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] active:cursor-grabbing"
            aria-label={`Drag ${bookmark.name}`}
            title="Drag to reorder"
          >
            <RailIcon name="grip" size={15} color="currentColor" />
          </button>
        ) : null}

        {isFolder ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onToggleFolder(bookmark.id);
            }}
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
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              onBlur={() => {
                const name = editName.trim();
                if (name && name !== bookmark.name) onUpdateBookmark(bookmark.id, { name });
                else setEditName(bookmark.name);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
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
                inputMode="numeric"
                pattern="[0-9]*"
                value={editSheet}
                onChange={(event) =>
                  setEditSheet(normalizeBookmarkSheetInput(event.target.value, entries.length))
                }
                onBlur={saveSheet}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                  if (event.key === "Escape") {
                    setEditSheet(bookmark.sheetNumber ? String(bookmark.sheetNumber) : "");
                    event.currentTarget.blur();
                  }
                }}
                className="w-[4.5ch] rounded border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-[3px] py-[3px] text-center text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            ) : (
              <span className="w-[4.5ch]" />
            )}
            <button
              type="button"
              onClick={() => onDeleteBookmark(bookmark.id)}
              className="rounded px-1 py-[2px] hover:bg-[var(--destructive-bg)]"
              aria-label="Delete bookmark"
            >
              <RailIcon name="trash" size={12} color="#ff6b6b" />
            </button>
          </>
        ) : (
          <button
            type="button"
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

      {isFolder && isExpanded
        ? children.map((child) => (
            <BookmarkRow
              key={`${child.id}:${child.name}:${child.sheetNumber ?? ""}`}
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
              onDragStart={onDragStart}
              onDragOverBookmark={onDragOverBookmark}
              onDropBookmark={onDropBookmark}
              onClearDropTarget={onClearDropTarget}
              depth={depth + 1}
            />
          ))
        : null}
    </div>
  );
}
