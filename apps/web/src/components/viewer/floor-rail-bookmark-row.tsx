"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  BOOKMARK_INDENTATION_WIDTH,
  type FlattenedBookmarkItem,
} from "./floor-rail-bookmark-reorder";
import {
  FONT_FAMILY,
  RAIL_ACCENT,
  RAIL_ACCENT_BG,
  RAIL_BORDER,
  RAIL_BORDER_STRONG,
  RAIL_DANGER,
  RAIL_HOVER_BG,
  RAIL_INPUT_BG,
  RAIL_PANEL_BG,
  RAIL_TEXT,
  RAIL_TEXT_MUTED,
} from "./floor-rail-bookmark-styles";
import { RailIcon } from "./floor-rail-icons";

export const GROUP_COLLAPSE_ANIMATION_MS = 240;

export type BookmarkGroupAnimationState = "expanding" | "collapsing" | null;

// Port of Survey's BookmarkTreeRow: one flattened sortable row of the
// bookmark tree. The active drag row translates vertically only; its
// horizontal position previews the projected nesting depth via inset.
export function BookmarkTreeRow({
  item,
  depth,
  projectedDepth,
  isEditMode,
  isDraggingAny,
  isVisuallyCollapsed,
  groupAnimationState,
  isGroupAnimationActive,
  childCount,
  isSelected,
  maxSheetNumber,
  onToggle,
  onNavigate,
  onSelect,
  onRename,
  onPageChange,
  onAddChild,
  onDelete,
}: {
  item: FlattenedBookmarkItem;
  depth: number;
  projectedDepth: number | null;
  isEditMode: boolean;
  isDraggingAny: boolean;
  isVisuallyCollapsed: boolean;
  groupAnimationState: BookmarkGroupAnimationState;
  isGroupAnimationActive: boolean;
  childCount: number;
  isSelected: boolean;
  maxSheetNumber: number;
  onToggle: (id: string) => void;
  onNavigate: (item: FlattenedBookmarkItem) => void;
  onSelect: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onPageChange: (id: string, sheetNumber: number) => boolean;
  onAddChild: (id: string) => void;
  onDelete: (id: string) => void;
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
  } = useSortable({
    id: item.id,
    animateLayoutChanges: ({ isSorting: sorting, wasDragging }) =>
      sorting || wasDragging || groupAnimationState || isGroupAnimationActive
        ? false
        : true,
  });

  const [editName, setEditName] = useState(item.name);
  const [editPage, setEditPage] = useState(
    item.sheetNumber ? String(item.sheetNumber) : "",
  );

  // Reset the draft inputs during render when the record changes underneath
  // them (rename/page committed elsewhere), instead of Survey's post-render
  // effect sync.
  const [lastSyncedName, setLastSyncedName] = useState(item.name);
  if (lastSyncedName !== item.name) {
    setLastSyncedName(item.name);
    setEditName(item.name);
  }
  const [lastSyncedSheet, setLastSyncedSheet] = useState(item.sheetNumber);
  if (lastSyncedSheet !== item.sheetNumber) {
    setLastSyncedSheet(item.sheetNumber);
    setEditPage(item.sheetNumber ? String(item.sheetNumber) : "");
  }

  const rowDepth = projectedDepth ?? depth;
  const isFolder = item.type === "folder";
  const hasChildren = (item.children?.length ?? 0) > 0;
  const isCollapsed = isFolder && item.collapsed === true && hasChildren;
  const rowInset = rowDepth * BOOKMARK_INDENTATION_WIDTH;
  const dragTranslateY = transform?.y ?? 0;
  const isActiveRow = isDragging;
  const sortableTransform = isActiveRow
    ? CSS.Translate.toString({ x: 0, y: dragTranslateY, scaleX: 1, scaleY: 1 })
    : isGroupAnimationActive
      ? undefined
      : CSS.Translate.toString(transform);

  const commitName = () => {
    const nextName = editName.trim();
    if (nextName && nextName !== item.name) {
      onRename(item.id, nextName);
    } else {
      setEditName(item.name);
    }
  };

  const handlePageInputChange = (value: string) => {
    const sanitized = value.replace(/[^\d]/g, "");
    if (!sanitized) {
      setEditPage("");
      return;
    }
    const numericValue = Number.parseInt(sanitized, 10);
    if (Number.isNaN(numericValue) || numericValue < 1) {
      setEditPage("");
      return;
    }
    setEditPage(
      maxSheetNumber && numericValue > maxSheetNumber
        ? String(maxSheetNumber)
        : String(numericValue),
    );
  };

  const commitPage = () => {
    const originalPage = item.sheetNumber ? String(item.sheetNumber) : "";
    const trimmedValue = editPage.trim();
    if (!trimmedValue) {
      setEditPage(originalPage);
      return;
    }

    const pageNumber = Number.parseInt(trimmedValue, 10);
    if (
      Number.isNaN(pageNumber) ||
      pageNumber < 1 ||
      (maxSheetNumber && pageNumber > maxSheetNumber)
    ) {
      setEditPage(originalPage);
      return;
    }

    if (item.sheetNumber !== pageNumber && !onPageChange(item.id, pageNumber)) {
      setEditPage(originalPage);
    }
  };

  return (
    <div
      ref={setDroppableNodeRef}
      data-bookmark-row-id={item.id}
      data-bookmark-type={item.type}
      style={{
        listStyle: "none",
        margin: 0,
        padding: "1px 0",
        opacity: isDragging ? 0.92 : 1,
        position: "relative",
        width: "auto",
        boxSizing: "border-box",
        marginLeft: isActiveRow ? undefined : `${rowInset}px`,
        paddingLeft: 0,
        overflow: groupAnimationState ? "hidden" : undefined,
        transformOrigin: "top center",
        animation:
          groupAnimationState === "expanding"
            ? `bookmarkGroupExpand ${GROUP_COLLAPSE_ANIMATION_MS}ms ease-out both`
            : groupAnimationState === "collapsing"
              ? `bookmarkGroupCollapse ${GROUP_COLLAPSE_ANIMATION_MS}ms ease-in both`
              : undefined,
      }}
    >
      <div
        ref={setDraggableNodeRef}
        onClick={() => {
          if (isEditMode) return;
          onSelect(item.id);
          if (!isFolder) onNavigate(item);
        }}
        style={{
          transform: sortableTransform,
          transition:
            groupAnimationState || isGroupAnimationActive ? undefined : transition,
          display: "flex",
          alignItems: "center",
          gap: 3,
          height: 31,
          padding: "3px 4px",
          borderRadius: 5,
          background: isSelected ? RAIL_ACCENT_BG : RAIL_PANEL_BG,
          border: `1px solid ${RAIL_BORDER}`,
          color: RAIL_TEXT,
          boxShadow: isActiveRow ? "0 12px 24px rgba(0,0,0,0.32)" : "none",
          cursor: isEditMode ? "default" : "pointer",
          pointerEvents: isSorting ? "none" : undefined,
          marginLeft: isActiveRow ? `${rowInset}px` : undefined,
          width: isActiveRow ? `calc(100% - ${rowInset}px)` : "100%",
          boxSizing: "border-box",
          fontFamily: FONT_FAMILY,
        }}
        onMouseEnter={(event) => {
          if (!isSelected) event.currentTarget.style.background = RAIL_HOVER_BG;
        }}
        onMouseLeave={(event) => {
          if (!isSelected) event.currentTarget.style.background = RAIL_PANEL_BG;
        }}
      >
        <div
          {...attributes}
          {...listeners}
          title="Drag to reorder"
          style={{
            width: 18,
            height: 22,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: RAIL_TEXT_MUTED,
            cursor: isDraggingAny ? "grabbing" : "grab",
            userSelect: "none",
            touchAction: "none",
            flexShrink: 0,
          }}
          onClick={(event) => event.stopPropagation()}
        >
          ☰
        </div>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggle(item.id);
          }}
          disabled={!isFolder || !hasChildren}
          title={isCollapsed || isVisuallyCollapsed ? "Expand group" : "Collapse group"}
          style={{
            width: 16,
            height: 18,
            border: 0,
            padding: 0,
            background: "transparent",
            color: isFolder && hasChildren ? RAIL_TEXT_MUTED : "transparent",
            cursor: isFolder && hasChildren ? "pointer" : "default",
            transform:
              isCollapsed || isVisuallyCollapsed ? "rotate(-90deg)" : "rotate(0deg)",
            transition: `transform ${GROUP_COLLAPSE_ANIMATION_MS}ms ease`,
            flexShrink: 0,
          }}
        >
          ▾
        </button>
        <RailIcon
          name={isFolder ? "folder" : "bookmark"}
          size={11}
          color={isFolder ? RAIL_ACCENT : RAIL_TEXT_MUTED}
        />
        {isEditMode ? (
          <input
            value={editName}
            onChange={(event) => setEditName(event.target.value)}
            onBlur={commitName}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                commitName();
                event.currentTarget.blur();
              } else if (event.key === "Escape") {
                setEditName(item.name);
                event.currentTarget.blur();
              }
            }}
            onClick={(event) => event.stopPropagation()}
            aria-label="Bookmark name"
            style={{
              flex: 1,
              minWidth: 0,
              background: RAIL_INPUT_BG,
              border: `1px solid ${RAIL_BORDER_STRONG}`,
              color: RAIL_TEXT,
              borderRadius: 5,
              height: 22,
              padding: "0 6px",
              fontSize: 11,
              outline: "none",
              fontFamily: FONT_FAMILY,
            }}
          />
        ) : (
          <span
            style={{
              flex: 1,
              minWidth: 0,
              color: RAIL_TEXT,
              fontSize: 12,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              userSelect: "none",
            }}
          >
            {item.name}
          </span>
        )}
        {!isFolder &&
          (isEditMode ? (
            <input
              value={editPage}
              onChange={(event) => handlePageInputChange(event.target.value)}
              onBlur={commitPage}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  commitPage();
                  event.currentTarget.blur();
                } else if (event.key === "Escape") {
                  setEditPage(item.sheetNumber ? String(item.sheetNumber) : "");
                  event.currentTarget.blur();
                }
              }}
              onClick={(event) => event.stopPropagation()}
              inputMode="numeric"
              pattern="[0-9]*"
              aria-label="Bookmark page"
              style={{
                width: 34,
                background: RAIL_INPUT_BG,
                border: `1px solid ${RAIL_BORDER_STRONG}`,
                color: RAIL_TEXT,
                borderRadius: 5,
                height: 22,
                padding: "0 5px",
                fontSize: 11,
                textAlign: "center",
                outline: "none",
                fontFamily: FONT_FAMILY,
              }}
            />
          ) : item.sheetNumber ? (
            <span
              style={{
                width: 36,
                color: RAIL_TEXT_MUTED,
                fontSize: 10,
                textAlign: "right",
                flexShrink: 0,
                userSelect: "none",
              }}
            >
              P {item.sheetNumber}
            </span>
          ) : null)}
        {isFolder && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onAddChild(item.id);
            }}
            title="Add bookmark to group"
            style={{
              width: 24,
              height: 22,
              background: RAIL_INPUT_BG,
              border: `1px solid ${RAIL_BORDER_STRONG}`,
              color: RAIL_ACCENT,
              borderRadius: 5,
              padding: 0,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <RailIcon name="plus" size={11} color={RAIL_ACCENT} />
          </button>
        )}
        {isEditMode && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              if (
                window.confirm(
                  `Delete ${isFolder ? "group" : "bookmark"} "${item.name}"?`,
                )
              ) {
                onDelete(item.id);
              }
            }}
            title="Delete"
            style={{
              background: "transparent",
              border: "none",
              padding: "2px 4px",
              cursor: "pointer",
              borderRadius: 4,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <RailIcon name="trash" size={12} color={RAIL_DANGER} />
          </button>
        )}
        {isActiveRow && isFolder && childCount > 1 && (
          <span
            style={{
              minWidth: 20,
              height: 20,
              borderRadius: 999,
              background: RAIL_ACCENT,
              color: "#fff",
              fontSize: 11,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "0 6px",
            }}
          >
            {childCount}
          </span>
        )}
      </div>
    </div>
  );
}
