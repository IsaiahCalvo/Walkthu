import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
  type Modifier,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useMemo,
  useState,
} from "react";
import { dragGlide, useDropGlide } from "@/lib/drag-motion";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import { NodePin } from "./node-pin";
import { GHOST, buttonClass } from "../home/home-control-classes";

export function TemplateCategoryGrid({
  nodeTypes,
  selectedTypeId,
  creating,
  typeName,
  pending,
  selectMode = false,
  selectedNodeTypeIds = [],
  onSelectType,
  onStartCreate,
  onTypeNameChange,
  onCancelCreate,
  onCreate,
  onStartSelect,
  onExitSelect,
  onToggleCategory,
  onSelectAll,
  onReorderNodeTypes,
  onDuplicateSelected,
  onCopyMoveSelected,
  onShareSelected,
  onDeleteSelected,
}: {
  nodeTypes: NodeTypeRecord[];
  selectedTypeId: string | null;
  creating: boolean;
  typeName: string;
  pending: boolean;
  selectMode?: boolean;
  selectedNodeTypeIds?: string[];
  onSelectType: (id: string) => void;
  onStartCreate: () => void;
  onTypeNameChange: (name: string) => void;
  onCancelCreate: () => void;
  onCreate: () => void;
  onStartSelect?: () => void;
  onExitSelect?: () => void;
  onToggleCategory?: (id: string) => void;
  onSelectAll?: () => void;
  onReorderNodeTypes?: (orderedIds: string[]) => void;
  onDuplicateSelected?: () => void;
  onCopyMoveSelected?: () => void;
  onShareSelected?: () => void;
  onDeleteSelected?: () => void;
}) {
  const selectedCount = selectedNodeTypeIds.length;
  const nodeTypeIds = nodeTypes.map((nodeType) => nodeType.id);
  const [sortableGridElement, setSortableGridElement] =
    useState<HTMLDivElement | null>(null);
  const dragBoundaryModifiers = useMemo<Modifier[]>(
    () => [restrictToElement(sortableGridElement)],
    [sortableGridElement],
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = nodeTypeIds.indexOf(String(active.id));
    const newIndex = nodeTypeIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;

    onReorderNodeTypes?.(arrayMove(nodeTypeIds, oldIndex, newIndex));
  }

  const categoryTiles = nodeTypes.map((nodeType) => {
    const active =
      selectMode
        ? selectedNodeTypeIds.includes(nodeType.id)
        : nodeType.id === selectedTypeId;
    const selected = selectedNodeTypeIds.includes(nodeType.id);
    const onSelect = () => {
      if (selectMode) onToggleCategory?.(nodeType.id);
      else onSelectType(nodeType.id);
    };

    return (
      <SortableTemplateCategoryTile
        key={nodeType.id}
        nodeType={nodeType}
        active={active}
        selectMode={selectMode}
        selected={selected}
        onSelect={onSelect}
      />
    );
  });

  return (
    <div className="min-w-0">
      <p
        className="text-[11px] font-semibold"
        style={{ color: "var(--ink-quiet)" }}
      >
        Categories
      </p>
      <div className="mb-3 mt-1 flex min-h-[22px] items-center gap-1 overflow-x-auto whitespace-nowrap">
        {onStartSelect ? (
          selectMode ? (
            <>
              <ToolbarButton muted onClick={onExitSelect}>
                Done
              </ToolbarButton>
              <ToolbarButton onClick={onSelectAll}>All</ToolbarButton>
              <ToolbarButton
                disabled={selectedCount === 0}
                onClick={onDuplicateSelected}
              >
                Duplicate
              </ToolbarButton>
              <ToolbarButton disabled={selectedCount === 0} onClick={onCopyMoveSelected}>
                Copy/Move
              </ToolbarButton>
              <ToolbarButton
                iconOnly
                label="Share"
                disabled={selectedCount === 0}
                onClick={onShareSelected}
              >
                <ToolbarIcon name="share" />
              </ToolbarButton>
              <ToolbarButton
                danger
                iconOnly
                label="Delete"
                disabled={selectedCount === 0}
                onClick={onDeleteSelected}
              >
                <ToolbarIcon name="trash" />
              </ToolbarButton>
            </>
          ) : nodeTypes.length > 0 ? (
            <ToolbarButton onClick={onStartSelect}>Select</ToolbarButton>
          ) : null
        ) : null}
      </div>

      {/* Create-category UI lives inside the "+ Add category" tile below; it
          transforms in place when clicked instead of adding a separate form. */}
      <DndContext
        id="template-category-grid"
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={dragBoundaryModifiers}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={nodeTypeIds} strategy={rectSortingStrategy}>
          <div ref={setSortableGridElement} className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-2">
            {categoryTiles}

            {selectMode ? null : creating ? (
              <CreateCategoryTile
                typeName={typeName}
                pending={pending}
                onTypeNameChange={onTypeNameChange}
                onCancel={onCancelCreate}
                onCreate={onCreate}
              />
            ) : (
              <button
                type="button"
                onClick={onStartCreate}
                className={`flex h-[58px] items-center justify-center gap-2 rounded-[6px] border border-dashed px-3 text-[13px] text-[var(--ink-muted)] hover:text-[var(--ink)] ${GHOST}`}
                style={{ borderColor: "var(--rule-strong)" }}
              >
                <span className="text-[16px] leading-none">+</span>
                Add category
              </button>
            )}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}

export function restrictToElement(element: HTMLElement | null): Modifier {
  return ({ activeNodeRect, draggingNodeRect, transform }) => {
    const nodeRect = draggingNodeRect ?? activeNodeRect;
    if (!element || !nodeRect) return transform;

    const bounds = element.getBoundingClientRect();
    return {
      ...transform,
      x: clamp(transform.x, bounds.left - nodeRect.left, bounds.right - nodeRect.right),
      y: clamp(transform.y, bounds.top - nodeRect.top, bounds.bottom - nodeRect.bottom),
    };
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function SortableTemplateCategoryTile({
  nodeType,
  active,
  selectMode,
  selected,
  onSelect,
}: {
  nodeType: NodeTypeRecord;
  active: boolean;
  selectMode: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: nodeType.id, transition: dragGlide() });
  const dropRef = useDropGlide<HTMLDivElement>(isDragging);
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      setNodeRef(node);
      dropRef.current = node;
    },
    [setNodeRef, dropRef],
  );
  const style: CSSProperties = {
    // Move only; a held tile never grows (suite drag rule).
    transform: CSS.Translate.toString(transform),
    transition,
    position: "relative",
    zIndex: isDragging ? 2 : 0,
  };

  return (
    <div ref={ref} style={style} data-drag-lifted={isDragging ? "" : undefined}>
      <TemplateCategoryTile
        nodeType={nodeType}
        active={active}
        selectMode={selectMode}
        selected={selected}
        onSelect={onSelect}
        dragHandle={
          <DragHandleButton
            nodeTypeName={nodeType.name}
            attributes={attributes}
            listeners={listeners}
            setActivatorNodeRef={setActivatorNodeRef}
            isDragging={isDragging}
          />
        }
      />
    </div>
  );
}

function TemplateCategoryTile({
  nodeType,
  active,
  selectMode,
  selected,
  onSelect,
  dragHandle,
}: {
  nodeType: NodeTypeRecord;
  active: boolean;
  selectMode: boolean;
  selected: boolean;
  onSelect: () => void;
  dragHandle?: ReactNode;
}) {
  return (
    <div
      // The chosen Category takes the one selected fill. Its button hovers and
      // presses with the shared rule in globals.css.
      className={`flex h-[58px] min-w-0 items-center gap-2 rounded-[6px] border px-2 text-left transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] ${
        active
          ? "bg-[var(--bg-elev-3)]"
          : "bg-[var(--paper)]"
      }`}
      style={{ borderColor: "var(--rule)" }}
    >
      {dragHandle}
      <button
        type="button"
        onClick={onSelect}
        aria-current={!selectMode && active ? "true" : undefined}
        className={`flex min-w-0 flex-1 items-center gap-3 self-stretch border-0 bg-transparent p-0 text-left ${active ? "cursor-default" : "cursor-pointer"}`}
      >
        <span data-drag-keep-fill className="contents">
        <NodePin
          type={{
            color: nodeType.color,
            fill: nodeType.fill_color,
            textColor: nodeType.text_color,
            glyph: nodeType.glyph,
            iconUrl: nodeType.iconSignedUrl ?? null,
            name: nodeType.name,
            iconMode: nodeType.icon_mode,
            iconOffsetX: nodeType.icon_offset_x,
            iconOffsetY: nodeType.icon_offset_y,
            iconScale: nodeType.icon_scale,
          }}
          size={26}
        />
        </span>
        <span
          className="min-w-0 flex-1 truncate text-[13px] font-medium"
          style={{ color: "var(--ink)" }}
        >
          {nodeType.name}
        </span>
      </button>
      {selectMode ? (
        <SelectionCheckbox
          nodeTypeName={nodeType.name}
          selected={selected}
          onSelect={onSelect}
        />
      ) : null}
    </div>
  );
}

function DragHandleButton({
  nodeTypeName,
  attributes,
  listeners,
  setActivatorNodeRef,
  isDragging,
}: {
  nodeTypeName: string;
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners;
  setActivatorNodeRef: (element: HTMLElement | null) => void;
  isDragging: boolean;
}) {
  return (
    <button
      ref={setActivatorNodeRef}
      type="button"
      aria-label={`Drag ${nodeTypeName}`}
      title={`Drag ${nodeTypeName}`}
      className="inline-flex h-7 w-5 shrink-0 items-center justify-center rounded-[6px] border-0 bg-transparent p-0 pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] max-md:h-11 max-md:w-11 max-md:min-h-[44px] max-md:min-w-[44px]"
      style={{
        color: "var(--ink-muted)",
        cursor: isDragging ? "grabbing" : "grab",
        touchAction: "none",
      }}
      {...attributes}
      {...listeners}
    >
      <svg
        aria-hidden="true"
        className="h-[15px] w-[10px]"
        viewBox="0 0 10 15"
        fill="currentColor"
      >
        <circle cx="2" cy="2" r="1.1" />
        <circle cx="8" cy="2" r="1.1" />
        <circle cx="2" cy="7.5" r="1.1" />
        <circle cx="8" cy="7.5" r="1.1" />
        <circle cx="2" cy="13" r="1.1" />
        <circle cx="8" cy="13" r="1.1" />
      </svg>
    </button>
  );
}

function SelectionCheckbox({
  nodeTypeName,
  selected,
  onSelect,
}: {
  nodeTypeName: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label={`Select ${nodeTypeName}`}
      checked={selected}
      onChange={onSelect}
      className="h-[14px] w-[14px] shrink-0"
    />
  );
}

function CreateCategoryTile({
  typeName,
  pending,
  onTypeNameChange,
  onCancel,
  onCreate,
}: {
  typeName: string;
  pending: boolean;
  onTypeNameChange: (name: string) => void;
  onCancel: () => void;
  onCreate: () => void;
}) {
  return (
    <div
      className="flex min-h-[58px] flex-col justify-center gap-1 rounded-[6px] border px-3 py-1 pointer-coarse:h-auto pointer-coarse:py-2 max-md:h-auto max-md:py-2"
      style={{
        borderColor: "var(--ink)",
        background: "var(--paper)",
      }}
    >
      <input
        autoFocus
        value={typeName}
        onChange={(event) => onTypeNameChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && typeName.trim()) {
            event.preventDefault();
            onCreate();
          } else if (event.key === "Escape") {
            onCancel();
          }
        }}
        className="w-full min-w-0 bg-transparent pb-[2px] text-[12px] leading-none focus:outline-none"
        style={{
          color: "var(--ink)",
          borderBottom: "1px solid var(--accent)",
        }}
      />
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className={`inline-flex items-center justify-center rounded-[6px] px-1 py-0.5 text-[10px] leading-none text-[var(--ink-muted)] hover:text-[var(--ink)] pointer-coarse:min-h-[44px] pointer-coarse:px-3 pointer-coarse:text-[12px] max-md:min-h-[44px] max-md:px-3 max-md:text-[12px] ${GHOST}`}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={pending || !typeName.trim()}
          onClick={onCreate}
          className="inline-flex items-center justify-center rounded-[6px] px-2 py-0.5 text-[10px] font-medium leading-none disabled:opacity-40 cursor-pointer bg-[var(--accent)] text-[var(--on-accent)] disabled:cursor-not-allowed pointer-coarse:min-h-[44px] pointer-coarse:px-3 pointer-coarse:text-[12px] max-md:min-h-[44px] max-md:px-3 max-md:text-[12px]"
        >
          Add
        </button>
      </div>
    </div>
  );
}

function ToolbarButton({
  children,
  danger = false,
  label,
  muted = false,
  disabled = false,
  onClick,
}: {
  children: ReactNode;
  danger?: boolean;
  iconOnly?: boolean;
  label?: string;
  muted?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={buttonClass("ghost", "xs")}
      style={{
        // A delete is red, never coral (suite rules).
        borderColor: danger ? "var(--danger-text)" : undefined,
        color: danger ? "var(--danger-text)" : muted ? "var(--ink-muted)" : undefined,
      }}
    >
      {children}
    </button>
  );
}

function ToolbarIcon({ name }: { name: "share" | "trash" }) {
  if (name === "share") {
    return (
      <svg
        aria-hidden="true"
        className="h-[11px] w-[11px]"
        viewBox="0 0 24 24"
        fill="none"
      >
        <circle cx="18" cy="5" r="3" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="6" cy="12" r="3" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="18" cy="19" r="3" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="M8.6 10.5 15.4 6.5M8.6 13.5l6.8 4"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      className="h-[11px] w-[11px]"
      viewBox="0 0 24 24"
      fill="none"
    >
      <path
        d="M3 6h18"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8 6V4c0-.53.21-1.04.59-1.41C8.96 2.21 9.47 2 10 2h4c.53 0 1.04.21 1.41.59.38.37.59.88.59 1.41v2m3 0v14c0 .53-.21 1.04-.59 1.41-.37.38-.88.59-1.41.59H7c-.53 0-1.04-.21-1.41-.59C5.21 20.96 5 20.53 5 20V6h14Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M10 11v6M14 11v6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
