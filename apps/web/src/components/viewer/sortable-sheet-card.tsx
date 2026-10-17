"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import type { SheetEntry } from "./floor-rail-model";

export function SortableSheetCard({
  entry,
  children,
  disabled,
  active,
  selected,
  onClick,
  onContextMenu,
}: {
  entry: SheetEntry;
  children: ReactNode;
  disabled: boolean;
  active: boolean;
  selected: boolean;
  onClick: (event: MouseEvent<HTMLDivElement>) => void;
  onContextMenu: (
    event: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>,
    point?: { x: number; y: number },
  ) => void;
}) {
  const {
    setNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: entry.key,
    disabled,
    attributes: { roleDescription: "page" },
    transition: { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    animateLayoutChanges: () => false,
  });
  return (
    <div
      {...attributes}
      {...listeners}
      ref={setNodeRef}
      aria-disabled={undefined}
      aria-label={`Page ${entry.sheetNumber}`}
      aria-current={active ? "page" : undefined}
      aria-pressed={selected}
      data-sheet-key={entry.key}
      data-drag-placeholder={isDragging ? "" : undefined}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onMouseDown={(event) => {
        listeners?.onMouseDown?.(event);
        if (event.button === 0) event.preventDefault();
      }}
      onKeyDown={(event) => {
        if (
          event.key === "ContextMenu" ||
          (event.shiftKey && event.key === "F10")
        ) {
          event.preventDefault();
          const bounds = event.currentTarget.getBoundingClientRect();
          onContextMenu(event, {
            x: bounds.left + bounds.width / 2,
            y: bounds.top + 24,
          });
        } else if (disabled && event.key === "Enter")
          event.currentTarget.click();
        else listeners?.onKeyDown?.(event);
      }}
      className="relative rounded border border-transparent p-1 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      style={{
        cursor: disabled ? "pointer" : isDragging ? "grabbing" : "grab",
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.25 : 1,
        touchAction: "pan-y",
        userSelect: "none",
        WebkitTouchCallout: "none",
      }}
    >
      {children}
    </div>
  );
}
