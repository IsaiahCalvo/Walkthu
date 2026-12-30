"use client";

import { useCallback, useId, type ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type Modifier } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { dragGlide, useDropGlide } from "@/lib/drag-motion";
import { HomeIcon } from "./home-icons";

const upAndDown: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/** A list whose rows change places by their handle (Survey's
 * SortableRearrangeList): the rows it passes slide apart, the held one
 * glides into the gap, and Escape puts it back. */
export function SortableRows({ ids, onReorder, children }: { ids: string[]; onReorder: (ids: string[]) => void; children: ReactNode }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  return (
    <DndContext
      id={useId()}
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[upAndDown]}
      onDragEnd={({ active, over }) => {
        const from = ids.indexOf(String(active.id));
        const to = over ? ids.indexOf(String(over.id)) : -1;
        if (from >= 0 && to >= 0 && from !== to) onReorder(arrayMove(ids, from, to));
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>{children}</SortableContext>
    </DndContext>
  );
}

/** One row in SortableRows. `children` gets the handle to place in it, or
 * null when this row stays where it is. */
export function SortableRow({ id, name, disabled = false, children }: {
  id: string;
  name: string;
  disabled?: boolean;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } =
    useSortable({ id, transition: dragGlide(), disabled });
  const dropRef = useDropGlide<HTMLDivElement>(isDragging);
  const ref = useCallback((node: HTMLDivElement | null) => {
    setNodeRef(node);
    dropRef.current = node;
  }, [setNodeRef, dropRef]);
  return (
    <div
      ref={ref}
      data-glide={id}
      data-drag-lifted={isDragging ? "" : undefined}
      style={{ transform: CSS.Translate.toString(transform), transition, position: "relative", zIndex: isDragging ? 2 : undefined }}
    >
      {children(disabled ? null : (
        <button
          ref={setActivatorNodeRef}
          type="button"
          aria-label={`Drag ${name}`}
          data-tip="Drag to reorder"
          data-tip-side="below"
          data-drag-handle=""
          data-plain-states=""
          className={`home-icon-btn touch-hit relative grid h-7 w-6 shrink-0 touch-none place-items-center rounded-[6px] text-[var(--ink-soft)] hover:text-[var(--ink)] phone:h-11 phone:w-8 ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
          onClick={(event) => event.stopPropagation()}
          {...attributes}
          {...listeners}
        ><HomeIcon name="grip" size={11} /></button>
      ))}
    </div>
  );
}

/** `rows` in the order the person left them; ones it has never seen come
 * first, as they arrive. */
export function inStoredOrder<T extends { id: string }>(rows: readonly T[], stored: readonly string[]): T[] {
  const place = new Map(stored.map((id, at) => [id, at]));
  return rows.map((row, at) => ({ row, at })).sort((a, b) =>
    (place.get(a.row.id) ?? -1) - (place.get(b.row.id) ?? -1) || a.at - b.at).map(({ row }) => row);
}
