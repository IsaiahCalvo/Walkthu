import { useCallback, useState } from "react";
import { FIELD_FOCUS } from "@/components/upload/home/home-control-classes";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { dragGlide, useDropGlide } from "@/lib/drag-motion";
import {
  BOOKMARK_INDENTATION_WIDTH,
  type BookmarkKeyboardMove,
  type FlattenedBookmark,
} from "./floor-rail-bookmark-reorder";
import {
  normalizeBookmarkSheetInput,
  type RailBookmark,
  type SheetEntry,
} from "./floor-rail-model";
import { RailIcon } from "./floor-rail-icons";
import {
  RAIL_PANEL_BG,
  RAIL_TEXT_MUTED,
} from "./floor-rail-bookmark-styles";

export function BookmarkRow({
  bookmark,
  entries,
  projectedDepth,
  isEditMode,
  isDraggingAny,
  isSelected,
  onToggleFolder,
  onSelectBookmark,
  onNavigate,
  onUpdateBookmark,
  onDeleteBookmark,
  onAddToGroup,
  onKeyboardMove,
}: {
  bookmark: FlattenedBookmark;
  entries: SheetEntry[];
  projectedDepth: number | null;
  isEditMode: boolean;
  isDraggingAny: boolean;
  isSelected: boolean;
  onToggleFolder: (id: string) => void;
  onSelectBookmark: (id: string) => void;
  onNavigate: (bookmark: RailBookmark) => void;
  onUpdateBookmark: (id: string, updates: Partial<RailBookmark>) => void;
  onDeleteBookmark: (id: string) => void;
  onAddToGroup: (id: string) => void;
  onKeyboardMove: (id: string, direction: BookmarkKeyboardMove) => void;
}) {
  const {
    attributes,
    listeners,
    setDraggableNodeRef,
    setDroppableNodeRef,
    transform,
    transition,
    isDragging,
    isSorting,
  } = useSortable({ id: bookmark.id, transition: dragGlide() });
  const dropRef = useDropGlide<HTMLDivElement>(isDragging);
  const setMovingRef = useCallback(
    (node: HTMLDivElement | null) => {
      setDraggableNodeRef(node);
      dropRef.current = node;
    },
    [setDraggableNodeRef, dropRef],
  );
  const [editName, setEditName] = useState(bookmark.name);
  const [editSheet, setEditSheet] = useState(
    bookmark.sheetNumber ? String(bookmark.sheetNumber) : "",
  );

  const isFolder = bookmark.type === "folder";
  const hasChildren = bookmark.children.length > 0;
  const isExpanded = isFolder && hasChildren && !bookmark.collapsed;
  const depth = projectedDepth ?? bookmark.depth;
  const rowInset = depth * BOOKMARK_INDENTATION_WIDTH;
  const translateY = transform?.y ?? 0;
  const sortableTransform = isDragging
    ? CSS.Translate.toString({ x: 0, y: translateY, scaleX: 1, scaleY: 1 })
    : CSS.Translate.toString(transform);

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

  const { confirm, dialog: confirmDialog } = useConfirmDialog();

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
    <>
    {confirmDialog}
    <div
      ref={setDroppableNodeRef}
      role="treeitem"
      aria-level={depth + 1}
      aria-expanded={isFolder ? isExpanded : undefined}
      aria-selected={isSelected}
      data-bookmark-row-id={bookmark.id}
      data-bookmark-type={bookmark.type}
      className="bookmark-tree-item relative py-px"
      style={{
        marginLeft: isDragging ? undefined : rowInset,
      }}
    >
      <div
        ref={setMovingRef}
        data-drag-lifted={isDragging ? "" : undefined}
        className="flex h-[31px] items-center gap-[3px] rounded-[5px] border border-[var(--border-1)] px-1 py-[3px] text-[var(--text-primary)]"
        style={{
          transform: sortableTransform,
          transition,
          marginLeft: isDragging ? rowInset : undefined,
          width: isDragging ? `calc(100% - ${rowInset}px)` : "100%",
          background: isSelected ? "var(--bg-elev-3)" : "var(--bg-chrome)",
          pointerEvents: isSorting ? "none" : undefined,
          zIndex: isDragging ? 2 : undefined,
          position: "relative",
        }}
        onMouseEnter={(event) => {
          if (!isSelected && !isDragging) event.currentTarget.style.background = RAIL_PANEL_BG;
        }}
        onMouseLeave={(event) => {
          if (!isSelected && !isDragging) event.currentTarget.style.background = "var(--bg-chrome)";
        }}
      >
        <button
          type="button"
          {...attributes}
          {...listeners}
          data-bookmark-reorder-id={bookmark.id}
          aria-label={`Reorder ${bookmark.name}`}
          aria-describedby="bookmark-reorder-instructions"
          className="flex h-[22px] w-[18px] shrink-0 touch-none cursor-grab items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] active:cursor-grabbing"
          title="Drag to reorder"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            const directionByKey: Partial<Record<string, BookmarkKeyboardMove>> = {
              ArrowUp: "up",
              ArrowDown: "down",
              ArrowRight: "in",
              ArrowLeft: "out",
            };
            const direction = directionByKey[event.key];
            if (!direction) {
              listeners?.onKeyDown?.(event);
              return;
            }
            event.preventDefault();
            moveFromKeyboard(direction);
          }}
        >
          <RailIcon name="grip" size={14} color="currentColor" />
        </button>

        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            if (isFolder && hasChildren) onToggleFolder(bookmark.id);
          }}
          disabled={!isFolder || !hasChildren}
          aria-label={
            isFolder && hasChildren
              ? `${isExpanded ? "Collapse" : "Expand"} ${bookmark.name}`
              : undefined
          }
          className="flex h-[18px] w-4 shrink-0 items-center justify-center rounded text-[var(--text-muted)] disabled:text-transparent"
        >
          <span
            className="flex transition-transform duration-[var(--motion-panel)] ease-[var(--ease-out)]"
            style={{ transform: isExpanded ? "rotate(90deg)" : "rotate(0deg)" }}
          >
            <RailIcon name="chevronRight" size={11} color="currentColor" />
          </span>
        </button>

        <RailIcon
          name={isFolder ? "folder" : "bookmark"}
          size={12}
          color={isFolder ? "var(--accent)" : RAIL_TEXT_MUTED}
        />

        {isEditMode ? (
          <input
            type="text"
            aria-label={`Name for ${bookmark.name}`}
            value={editName}
            onChange={(event) => setEditName(event.target.value)}
            onBlur={saveName}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                saveName();
                event.currentTarget.blur();
              } else if (event.key === "Escape") {
                setEditName(bookmark.name);
                event.currentTarget.blur();
              }
            }}
            className={`h-[22px] min-w-0 flex-1 rounded-[5px] border border-[var(--border-1)] bg-[var(--bg-well)] px-[6px] text-[11px] text-[var(--text-primary)] outline-none ${FIELD_FOCUS}`}
          />
        ) : (
          <button
            type="button"
            aria-label={isFolder ? `Select ${bookmark.name}` : `Open ${bookmark.name}`}
            className="min-w-0 flex-1 truncate text-left text-[12px] select-none hover:bg-transparent active:bg-transparent"
            onClick={(event) => {
              event.stopPropagation();
              if (isDraggingAny) return;
              onSelectBookmark(bookmark.id);
              if (!isFolder) onNavigate(bookmark);
            }}
          >
            {bookmark.name}
          </button>
        )}

        {!isFolder && isEditMode ? (
          <input
            type="text"
            aria-label={`Page for ${bookmark.name}`}
            inputMode="numeric"
            pattern="[0-9]*"
            value={editSheet}
            onChange={(event) =>
              setEditSheet(
                normalizeBookmarkSheetInput(event.target.value, entries.length),
              )
            }
            onBlur={saveSheet}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                saveSheet();
                event.currentTarget.blur();
              } else if (event.key === "Escape") {
                setEditSheet(
                  bookmark.sheetNumber ? String(bookmark.sheetNumber) : "",
                );
                event.currentTarget.blur();
              }
            }}
            className={`h-[22px] w-[34px] rounded-[5px] border border-[var(--border-1)] bg-[var(--bg-well)] px-[5px] text-center text-[11px] text-[var(--text-primary)] outline-none ${FIELD_FOCUS}`}
          />
        ) : !isFolder && bookmark.sheetNumber ? (
          <span className="w-9 shrink-0 text-right text-[10px] text-[var(--text-muted)] select-none">
            P {bookmark.sheetNumber}
          </span>
        ) : null}

        {isFolder ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onAddToGroup(bookmark.id);
            }}
            aria-label={`Add bookmarks to ${bookmark.name}`}
            className="flex h-[22px] w-6 shrink-0 items-center justify-center rounded-[5px] border border-[var(--border-1)] bg-[var(--bg-well)] text-[var(--accent)] hover:bg-[var(--bg-elev-2)]"
          >
            <RailIcon name="plus" size={11} color="currentColor" />
          </button>
        ) : null}

        {isEditMode ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              void confirm({
                title: `Delete ${isFolder ? "group" : "bookmark"} "${bookmark.name}"?`,
                confirmLabel: "Delete",
                danger: true,
              }).then((ok) => {
                if (ok) onDeleteBookmark(bookmark.id);
              });
            }}
            className="flex h-[22px] w-5 shrink-0 items-center justify-center rounded hover:bg-[var(--destructive-bg)]"
            aria-label={`Delete ${isFolder ? "group" : "bookmark"} ${bookmark.name}`}
          >
            <RailIcon name="trash" size={12} color="var(--danger-text)" />
          </button>
        ) : null}
      </div>
    </div>
    </>
  );
}
