"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { HTMLAttributes, ReactNode } from "react";
import { flushSync } from "react-dom";

const restrictToVerticalList: Modifier = ({
  transform,
  activeNodeRect,
  containerNodeRect,
}) => {
  if (!activeNodeRect || !containerNodeRect) return { ...transform, x: 0 };
  return {
    ...transform,
    x: 0,
    y: Math.min(
      containerNodeRect.bottom - activeNodeRect.bottom,
      Math.max(containerNodeRect.top - activeNodeRect.top, transform.y),
    ),
  };
};

export function ToolSetSortableList({
  ids,
  onReorder,
  children,
}: {
  ids: string[];
  onReorder: (activeId: string, overId: string) => void;
  children: ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    flushSync(() => onReorder(String(active.id), String(over.id)));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalList]}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col" data-testid="tool-set-sortable-list">
          {children}
        </div>
      </SortableContext>
    </DndContext>
  );
}

export function ToolSetSortableRow({
  id,
  children,
}: {
  id: string;
  children: (props: {
    dragHandleProps: HTMLAttributes<HTMLButtonElement>;
    isDragging: boolean;
  }) => ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  return (
    <div
      ref={setNodeRef}
      data-tool-set-row-id={id}
      data-dragging={isDragging ? "true" : "false"}
      style={{
        transform: CSS.Translate.toString(transform),
        transition: isDragging ? undefined : transition,
        opacity: isDragging ? 0.62 : 1,
        zIndex: isDragging ? 1 : 0,
        position: "relative",
        width: "100%",
        flexShrink: 0,
        willChange: transform ? "transform" : undefined,
      }}
    >
      {children({
        dragHandleProps: {
          ...attributes,
          ...listeners,
        } as HTMLAttributes<HTMLButtonElement>,
        isDragging,
      })}
    </div>
  );
}
