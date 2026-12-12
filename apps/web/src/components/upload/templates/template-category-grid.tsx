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
  type MouseEvent,
  type ReactNode,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import { MAX_TEMPLATE_NAME_LENGTH } from "@/lib/template-name-validation";
import { dragGlide, useDropGlide } from "@/lib/drag-motion";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import { NodePin } from "./node-pin";
import { MoreButton } from "./template-item-menu";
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
  readOnly = false,
  phone = false,
  renamingTypeId = null,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onOpenMenu,
  menuOpenId = null,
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
  /** A template someone else owns: its Categories show, nothing changes them. */
  readOnly?: boolean;
  /** The phone's one card: Add sits in the section head, tiles in one column. */
  phone?: boolean;
  /** The tile being renamed in place. */
  renamingTypeId?: string | null;
  onStartRename?: (id: string) => void;
  onCommitRename?: (id: string, draft: string) => void;
  onCancelRename?: () => void;
  /** A tile's ⋯ button or a right-click opens its actions. */
  onOpenMenu?: (nodeType: NodeTypeRecord, event: MouseEvent<HTMLElement>) => void;
  menuOpenId?: string | null;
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
  const canEdit = !readOnly;
  const canSelect = Boolean(onStartSelect) && canEdit;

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
        draggable={canEdit}
        renaming={canEdit && renamingTypeId === nodeType.id}
        onStartRename={
          canEdit && onStartRename && !nodeType.id.startsWith("temp-")
            ? () => onStartRename(nodeType.id)
            : undefined
        }
        onCommitRename={(draft) => onCommitRename?.(nodeType.id, draft)}
        onCancelRename={() => onCancelRename?.()}
        menuOpen={menuOpenId === nodeType.id}
        onOpenMenu={
          canEdit && onOpenMenu && !selectMode
            ? (event) => onOpenMenu(nodeType, event)
            : undefined
        }
      />
    );
  });

  const addTile = !canEdit || selectMode ? null : creating ? (
    <CreateCategoryTile
      typeName={typeName}
      pending={pending}
      onTypeNameChange={onTypeNameChange}
      onCancel={onCancelCreate}
      onCreate={onCreate}
    />
  ) : phone ? null : (
    <button
      type="button"
      onClick={onStartCreate}
      className={`flex h-[58px] items-center justify-center gap-2 rounded-[6px] border border-dashed px-3 text-[13px] text-[var(--ink-muted)] hover:text-[var(--ink)] ${GHOST}`}
      style={{ borderColor: "var(--rule-strong)" }}
    >
      <span className="text-[16px] leading-none">+</span>
      Add category
    </button>
  );

  return (
    <div className="min-w-0">
      {/* Survey's section head: the name and its count on the left; Select
          (and on a phone, Add) on the right. In Select mode the actions take
          Select's place in the same row, which wraps on a phone instead of
          scrolling sideways. */}
      <div className="mb-3 flex min-h-[28px] flex-wrap items-center gap-1">
        <p
          className="mr-auto flex items-center gap-1.5 text-[11px] font-semibold"
          style={{ color: "var(--ink-quiet)" }}
        >
          Categories
          <span className="tabular-nums" style={{ color: "var(--ink-muted)" }}>
            {nodeTypes.length}
          </span>
        </p>
        <div className="flex items-center gap-1 overflow-x-auto whitespace-nowrap max-sm:flex-wrap max-sm:justify-end max-sm:overflow-visible max-sm:whitespace-normal">
          {canSelect ? (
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
              phone ? (
                <ToolbarButton iconOnly label="Select" onClick={onStartSelect}>
                  <ToolbarIcon name="select" />
                </ToolbarButton>
              ) : (
                <ToolbarButton onClick={onStartSelect}>Select</ToolbarButton>
              )
            ) : null
          ) : null}
          {phone && canEdit && !selectMode ? (
            <ToolbarButton
              iconOnly
              label="Add category"
              disabled={creating}
              onClick={onStartCreate}
            >
              <ToolbarIcon name="add" />
            </ToolbarButton>
          ) : null}
        </div>
      </div>

      {nodeTypes.length === 0 && !creating ? (
        <p className="mb-2 text-[12px]" style={{ color: "var(--ink-muted)" }}>
          {readOnly
            ? "No categories in this template."
            : phone
              ? "No categories yet. Add one to set how its Nodes look."
              : "No categories yet."}
        </p>
      ) : null}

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
          <div
            ref={setSortableGridElement}
            className={`grid gap-2 ${phone ? "grid-cols-1" : "grid-cols-[repeat(auto-fill,minmax(160px,1fr))] max-sm:grid-cols-1"}`}
          >
            {categoryTiles}
            {addTile}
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
  draggable,
  renaming,
  onStartRename,
  onCommitRename,
  onCancelRename,
  menuOpen,
  onOpenMenu,
}: {
  nodeType: NodeTypeRecord;
  active: boolean;
  selectMode: boolean;
  selected: boolean;
  onSelect: () => void;
  draggable: boolean;
  renaming: boolean;
  onStartRename?: () => void;
  onCommitRename: (draft: string) => void;
  onCancelRename: () => void;
  menuOpen: boolean;
  onOpenMenu?: (event: MouseEvent<HTMLElement>) => void;
}) {
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: nodeType.id, transition: dragGlide(), disabled: !draggable || renaming });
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
        renaming={renaming}
        onStartRename={onStartRename}
        onCommitRename={onCommitRename}
        onCancelRename={onCancelRename}
        menuOpen={menuOpen}
        onOpenMenu={onOpenMenu}
        dragHandle={
          draggable ? (
            <DragHandleButton
              nodeTypeName={nodeType.name}
              attributes={attributes}
              listeners={listeners}
              setActivatorNodeRef={setActivatorNodeRef}
              isDragging={isDragging}
            />
          ) : null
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
  renaming,
  onStartRename,
  onCommitRename,
  onCancelRename,
  menuOpen,
  onOpenMenu,
  dragHandle,
}: {
  nodeType: NodeTypeRecord;
  active: boolean;
  selectMode: boolean;
  selected: boolean;
  onSelect: () => void;
  renaming: boolean;
  onStartRename?: () => void;
  onCommitRename: (draft: string) => void;
  onCancelRename: () => void;
  menuOpen: boolean;
  onOpenMenu?: (event: MouseEvent<HTMLElement>) => void;
  dragHandle?: ReactNode;
}) {
  const pin = (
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
  );
  return (
    <div
      // The chosen Category takes the one selected fill. Its button hovers and
      // presses with the shared rule in globals.css.
      className={`group flex h-[58px] min-w-0 items-center gap-2 rounded-[6px] border px-2 text-left transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] ${
        active
          ? "bg-[var(--bg-elev-3)]"
          : "bg-[var(--paper)]"
      }`}
      style={{ borderColor: "var(--rule)" }}
      onContextMenu={
        onOpenMenu && !renaming
          ? (event) => {
              event.preventDefault();
              onOpenMenu(event);
            }
          : undefined
      }
    >
      {dragHandle}
      {renaming ? (
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {pin}
          <TileRenameInput
            initialName={nodeType.name}
            onCommit={onCommitRename}
            onCancel={onCancelRename}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={onSelect}
          onDoubleClick={selectMode ? undefined : onStartRename}
          aria-current={!selectMode && active ? "true" : undefined}
          data-tip={onStartRename && !selectMode ? `${nodeType.name} — Double-click to rename` : undefined}
          data-tip-side="below"
          className={`flex min-w-0 flex-1 items-center gap-3 self-stretch border-0 bg-transparent p-0 text-left ${active ? "cursor-default" : "cursor-pointer"}`}
        >
          {pin}
          <span
            className="min-w-0 flex-1 truncate text-[13px] font-medium"
            style={{ color: "var(--ink)" }}
          >
            {nodeType.name}
          </span>
        </button>
      )}
      {selectMode ? (
        <SelectionCheckbox
          nodeTypeName={nodeType.name}
          selected={selected}
          onSelect={onSelect}
        />
      ) : onOpenMenu && !renaming ? (
        <MoreButton
          label={`More for ${nodeType.name}`}
          open={menuOpen}
          onOpen={onOpenMenu}
          className={`focus-visible:opacity-100 ${
            menuOpen || active ? "" : "pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 max-sm:opacity-100"
          } transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)]`}
        />
      ) : null}
    </div>
  );
}

/** Survey's refusal for an empty name: a short line under the field. */
export const CATEGORY_NAME_BLANK_HINT = "Can\u2019t be empty \u2014 type a name.";

/**
 * A Category's name, edited on its tile. Enter or leaving saves; Escape keeps
 * the old name. Enter on an empty field is refused out loud (Survey's
 * requiredInput); leaving an empty field quietly keeps the old name, so
 * blanking a name is never a way to lose it.
 */
function TileRenameInput({
  initialName,
  onCommit,
  onCancel,
}: {
  initialName: string;
  onCommit: (draft: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initialName);
  const [hint, setHint] = useState<string | null>(null);
  const done = useRef(false);
  const tooLong = draft.trim().length > MAX_TEMPLATE_NAME_LENGTH;
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    if (save && draft.trim()) onCommit(draft);
    else onCancel();
  };
  return (
    <div className="relative min-w-0 flex-1">
      <input
        autoFocus
        aria-label="Category name"
        aria-invalid={Boolean(hint) || tooLong || undefined}
        aria-describedby={hint || tooLong ? "category-rename-hint" : undefined}
        value={draft}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          setDraft(event.target.value);
          if (hint) setHint(null);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") {
            event.preventDefault();
            if (!draft.trim()) {
              setHint(CATEGORY_NAME_BLANK_HINT);
              return;
            }
            if (tooLong) return;
            finish(true);
          } else if (event.key === "Escape") {
            event.preventDefault();
            finish(false);
          }
        }}
        onBlur={() => finish(!tooLong)}
        className="block w-full min-w-0 bg-transparent p-0 pb-[2px] text-[13px] font-medium leading-tight outline-none"
        style={{
          color: "var(--ink)",
          borderBottom: `1px solid ${hint || tooLong ? "var(--danger-text)" : "var(--accent)"}`,
        }}
      />
      {hint || tooLong ? (
        <span
          id="category-rename-hint"
          role="status"
          className="absolute left-0 top-full mt-0.5 whitespace-nowrap text-[11px]"
          style={{ color: "var(--danger-text)" }}
        >
          {hint ?? `Category name is too long (${draft.trim().length}/${MAX_TEMPLATE_NAME_LENGTH} chars).`}
        </span>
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
      data-tip={`Drag ${nodeTypeName}`}
      data-tip-side="below"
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
        aria-label="New category name"
        placeholder="Category name"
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
        className="w-full min-w-0 bg-transparent pb-[2px] text-[12px] leading-none placeholder:text-[var(--ink-quiet)] focus:outline-none pointer-coarse:text-[14px] max-sm:text-[14px]"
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
      data-tip={label}
      data-tip-side="below"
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

function ToolbarIcon({ name }: { name: "share" | "trash" | "select" | "add" }) {
  if (name === "select") {
    return (
      <svg aria-hidden="true" className="h-[11px] w-[11px]" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2.5" y="2.5" width="11" height="11" rx="2" />
        <path d="m5.5 8 1.8 1.8L10.8 6" />
      </svg>
    );
  }
  if (name === "add") {
    return (
      <svg aria-hidden="true" className="h-[11px] w-[11px]" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <path d="M8 3v10M3 8h10" />
      </svg>
    );
  }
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
