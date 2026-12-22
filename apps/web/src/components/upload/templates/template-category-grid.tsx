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
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { dragGlide, useDropGlide } from "@/lib/drag-motion";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import { NodePin } from "./node-pin";
import { MoreButton } from "./template-item-menu";
import { SwipeActionsRow, type SwipeAction } from "../home/swipe-actions-row";
import { keepFieldInView } from "./keep-field-in-view";
import { NAME_BLANK_HINT } from "./template-panel-model";
import { GHOST, buttonClass } from "../home/home-control-classes";
import { SelectCheckbox, SelectModeBar, SelectToggle } from "../home/select-mode-bar";
import { ACTION_ICONS } from "@/components/ui/action-icons";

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
  allSelected = false,
  onReorderNodeTypes,
  onDuplicateSelected,
  onMoveSelected,
  onCopySelected,
  moveCopyDisabledReason,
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
  renameProblem,
  filtered = false,
  swipeActions,
  onExplain,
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
  /** All ticks every shown Category; None, shown when all are ticked, unticks them. */
  onSelectAll?: () => void;
  allSelected?: boolean;
  onReorderNodeTypes?: (orderedIds: string[]) => void;
  onDuplicateSelected?: () => void;
  onMoveSelected?: () => void;
  onCopySelected?: () => void;
  /** Why Move and Copy can't act now (no other template); a tap says it. */
  moveCopyDisabledReason?: string;
  onShareSelected?: () => void;
  onDeleteSelected?: () => void;
  /** A template someone else owns: its Categories show, nothing changes them. */
  readOnly?: boolean;
  /** The phone's one card: Add sits in the section head, tiles in one column. */
  phone?: boolean;
  /** The tile being renamed in place. */
  renamingTypeId?: string | null;
  onStartRename?: (id: string) => void;
  /** Saves a new name; false keeps the field open (renameProblem says why). */
  onCommitRename?: (id: string, draft: string) => boolean | void;
  onCancelRename?: () => void;
  /** A tile's ⋯ button or a right-click opens its actions. */
  onOpenMenu?: (nodeType: NodeTypeRecord, event: MouseEvent<HTMLElement>) => void;
  menuOpenId?: string | null;
  /** Why a name can't be saved (blank, too long, taken), or null. */
  renameProblem?: (id: string, draft: string) => string | null;
  /** A search narrows the list: no reordering a part of it. */
  filtered?: boolean;
  /** A phone tile slides left to show these (Survey's SwipeActionsRow). */
  swipeActions?: (nodeType: NodeTypeRecord) => SwipeAction[];
  /** Says why something can't be done, where a finger can read it. */
  onExplain?: (reason: string) => void;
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
  const doneToggle = <SelectToggle look="icon" testId="category-select-toggle" active onChange={() => onExitSelect?.()} />;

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
        draggable={canEdit && !filtered}
        phone={phone}
        renaming={canEdit && renamingTypeId === nodeType.id}
        onStartRename={
          canEdit && onStartRename && !nodeType.id.startsWith("temp-")
            ? () => onStartRename(nodeType.id)
            : undefined
        }
        onCommitRename={(draft) => onCommitRename?.(nodeType.id, draft)}
        renameProblem={(draft) => renameProblem?.(nodeType.id, draft) ?? null}
        onCancelRename={() => onCancelRename?.()}
        swipeActions={
          phone && canEdit && swipeActions && !selectMode ? swipeActions(nodeType) : undefined
        }
        onExplain={onExplain}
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
      phone={phone}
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
        <div className={`flex items-center gap-1 ${phone ? "flex-wrap justify-end" : "overflow-x-auto whitespace-nowrap"}`}>
          {canSelect ? (
            selectMode ? (
              <>
                {/* Survey's Entities head: Done where Select was, first,
                    then Home's Select bar (select-mode-bar.tsx). */}
                {doneToggle}
                <SelectModeBar
                  testId="category-select-bar"
                  label="Category actions"
                  phone={phone}
                  count={selectedCount}
                  total={nodeTypes.length}
                  allSelected={allSelected}
                  onToggleAll={onSelectAll}
                  onExplain={onExplain}
                  actions={[
                    { key: "duplicate", label: "Duplicate", verb: "duplicate", icon: ACTION_ICONS.duplicate, run: () => onDuplicateSelected?.() },
                    { key: "move", label: "Move", verb: "move", icon: ACTION_ICONS.move, can: moveCopyDisabledReason ?? true, run: () => onMoveSelected?.() },
                    { key: "copy", label: "Copy", verb: "copy", icon: ACTION_ICONS.copy, can: moveCopyDisabledReason ?? true, run: () => onCopySelected?.() },
                    { key: "share", label: "Share", verb: "share", icon: ACTION_ICONS.share, run: () => onShareSelected?.() },
                    {
                      key: "delete",
                      label: "Delete forever",
                      verb: "delete",
                      icon: ACTION_ICONS.delete,
                      danger: true,
                      run: () => onDeleteSelected?.(),
                    },
                  ]}
                />
              </>
            ) : nodeTypes.length > 0 ? (
              <SelectToggle look="icon" testId="category-select-toggle" active={false} onChange={() => onStartSelect?.()} />
            ) : null
          ) : null}
          {phone && canEdit && !selectMode ? (
            <button
              type="button"
              aria-label="Add category"
              data-tip="Add category"
              data-tip-side="below"
              disabled={creating}
              onClick={onStartCreate}
              className={`${buttonClass("ghost", "xs")} [&_svg]:h-[14px] [&_svg]:w-[14px]`}
            >
              {ACTION_ICONS.add}
            </button>
          ) : null}
        </div>
      </div>

      {nodeTypes.length === 0 && !creating ? (
        <p className="mb-2 text-[12px]" style={{ color: "var(--ink-muted)" }}>
          {filtered
            ? "No categories match your search."
            : readOnly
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
            className={`grid gap-2 ${phone ? "grid-cols-1" : "grid-cols-[repeat(auto-fill,minmax(160px,1fr))] pointer-coarse:grid-cols-[repeat(auto-fill,minmax(210px,1fr))]"}`}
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
  phone,
  renaming,
  onStartRename,
  onCommitRename,
  renameProblem,
  onCancelRename,
  menuOpen,
  onOpenMenu,
  swipeActions,
  onExplain,
}: {
  nodeType: NodeTypeRecord;
  active: boolean;
  selectMode: boolean;
  selected: boolean;
  onSelect: () => void;
  draggable: boolean;
  phone: boolean;
  renaming: boolean;
  onStartRename?: () => void;
  onCommitRename: (draft: string) => boolean | void;
  renameProblem: (draft: string) => string | null;
  onCancelRename: () => void;
  menuOpen: boolean;
  onOpenMenu?: (event: MouseEvent<HTMLElement>) => void;
  swipeActions?: SwipeAction[];
  onExplain?: (reason: string) => void;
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

  const tile = (
      <TemplateCategoryTile
        nodeType={nodeType}
        active={active}
        selectMode={selectMode}
        selected={selected}
        onSelect={onSelect}
        phone={phone}
        renaming={renaming}
        onStartRename={onStartRename}
        onCommitRename={onCommitRename}
        renameProblem={renameProblem}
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
              phone={phone}
            />
          ) : null
        }
      />
  );
  return (
    <div ref={ref} style={style} data-drag-lifted={isDragging ? "" : undefined}>
      {swipeActions && !renaming ? (
        // The actions slide out from under the tile's own corners.
        <div className="overflow-hidden rounded-[6px]">
          <SwipeActionsRow actions={swipeActions} onExplain={onExplain}>
            {tile}
          </SwipeActionsRow>
        </div>
      ) : (
        tile
      )}
    </div>
  );
}

function TemplateCategoryTile({
  nodeType,
  active,
  selectMode,
  selected,
  onSelect,
  phone,
  renaming,
  onStartRename,
  onCommitRename,
  renameProblem,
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
  phone: boolean;
  renaming: boolean;
  onStartRename?: () => void;
  onCommitRename: (draft: string) => boolean | void;
  renameProblem: (draft: string) => string | null;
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
      // At least 58px; a rename's hint line makes it taller instead of
      // spilling over the next tile.
      className={`group flex min-h-[58px] min-w-0 items-center gap-2 rounded-[6px] border px-2 text-left transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] ${renaming ? "py-2" : ""} ${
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
            nodeTypeId={nodeType.id}
            initialName={nodeType.name}
            onCommit={onCommitRename}
            problem={renameProblem}
            onCancel={onCancelRename}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={onSelect}
          onDoubleClick={selectMode ? undefined : onStartRename}
          // In Select the whole tile is the one checkbox: one tab stop, and a
          // finger-sized target (the tile is 58px tall).
          role={selectMode ? "checkbox" : undefined}
          aria-checked={selectMode ? selected : undefined}
          aria-label={selectMode ? `Select ${nodeType.name}` : undefined}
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
        <SelectionMark selected={selected} onSelect={onSelect} phone={phone} />
      ) : onOpenMenu && !renaming ? (
        <MoreButton
          menuId={nodeType.id}
          label={`More actions for ${nodeType.name}`}
          open={menuOpen}
          onOpen={onOpenMenu}
          className={`focus-visible:opacity-100 ${
            menuOpen || active || phone ? "" : "pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"
          } transition-[color,opacity]`}
        />
      ) : null}
    </div>
  );
}

/** Survey's refusal for an empty name: a short line under the field. */
export const CATEGORY_NAME_BLANK_HINT = NAME_BLANK_HINT;

/**
 * A Category's name, edited on its tile. Enter or leaving saves; Escape keeps
 * the old name. A name that can't be saved (blank, too long, taken) keeps the
 * field open with the reason under it and the draft as typed: the one rule
 * for a template's and a Category's name (KAL-933). The line wraps inside
 * the tile, never over the next one.
 */
function TileRenameInput({
  nodeTypeId,
  initialName,
  onCommit,
  problem,
  onCancel,
}: {
  nodeTypeId: string;
  initialName: string;
  onCommit: (draft: string) => boolean | void;
  problem: (draft: string) => string | null;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initialName);
  const [hint, setHint] = useState<string | null>(null);
  const done = useRef(false);
  const hintId = `category-rename-hint-${nodeTypeId}`;
  const tryCommit = () => {
    if (done.current) return;
    if (draft.trim() === initialName.trim()) {
      done.current = true;
      onCancel();
      return;
    }
    const reason = problem(draft);
    if (reason) {
      setHint(reason);
      return;
    }
    if (onCommit(draft) === false) {
      setHint(problem(draft) ?? CATEGORY_NAME_BLANK_HINT);
      return;
    }
    done.current = true;
  };
  return (
    <div className="min-w-0 flex-1">
      <input
        autoFocus
        aria-label="Category name"
        aria-invalid={Boolean(hint) || undefined}
        aria-describedby={hint ? hintId : undefined}
        value={draft}
        onFocus={(event) => {
          event.currentTarget.select();
          keepFieldInView(event.currentTarget);
        }}
        onChange={(event) => {
          setDraft(event.target.value);
          if (hint) setHint(null);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") {
            event.preventDefault();
            tryCommit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            done.current = true;
            onCancel();
          }
        }}
        onBlur={tryCommit}
        // 16px on a phone, so iOS doesn't zoom into the field.
        className="block w-full min-w-0 bg-transparent p-0 pb-[2px] text-[13px] font-medium leading-tight outline-none phone:text-[16px]"
        style={{
          color: "var(--ink)",
          borderBottom: `1px solid ${hint ? "var(--danger-text)" : "var(--accent)"}`,
        }}
      />
      {hint ? (
        <span
          id={hintId}
          role="status"
          className="mt-1 block whitespace-normal break-words text-[12px] leading-[1.35]"
          style={{ color: "var(--danger-text)" }}
        >
          {hint}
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
  phone,
}: {
  nodeTypeName: string;
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners;
  setActivatorNodeRef: (element: HTMLElement | null) => void;
  isDragging: boolean;
  phone: boolean;
}) {
  return (
    <button
      ref={setActivatorNodeRef}
      type="button"
      aria-label={`Drag ${nodeTypeName}`}
      data-tip={`Drag ${nodeTypeName}`}
      data-tip-side="below"
      // A swipe never starts on the handle: it drags.
      data-no-swipe=""
      // Survey's DragRearrangeHandle (its Entities and Categories rows): a
      // 24px grip box, text-2 ink that darkens on hover, grab / grabbing.
      className={`inline-flex shrink-0 items-center justify-center rounded-[6px] border-0 bg-transparent p-0 text-[var(--ink-soft)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--ink)] ${
        phone ? "h-11 w-11" : "h-7 w-6 pointer-coarse:h-11 pointer-coarse:w-11"
      }`}
      style={{
        cursor: isDragging ? "grabbing" : "grab",
        touchAction: "none",
      }}
      {...attributes}
      {...listeners}
    >
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
        <circle cx="9" cy="5" r="1.5" />
        <circle cx="9" cy="12" r="1.5" />
        <circle cx="9" cy="19" r="1.5" />
        <circle cx="15" cy="5" r="1.5" />
        <circle cx="15" cy="12" r="1.5" />
        <circle cx="15" cy="19" r="1.5" />
      </svg>
    </button>
  );
}

/**
 * Select's tick on a tile, Home's row check (SelectCheckbox). The tile's own button is the checkbox for a
 * keyboard and a screen reader, so this mark is not a second tab stop; a
 * press on it ticks too, over a 44px area on a phone.
 */
function SelectionMark({
  selected,
  onSelect,
  phone,
}: {
  selected: boolean;
  onSelect: () => void;
  phone: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      onClick={onSelect}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center ${phone ? "h-11 w-11" : "h-7 w-7"}`}
    >
      <SelectCheckbox checked={selected} />
    </span>
  );
}

function CreateCategoryTile({
  typeName,
  pending,
  phone,
  onTypeNameChange,
  onCancel,
  onCreate,
}: {
  typeName: string;
  pending: boolean;
  phone: boolean;
  onTypeNameChange: (name: string) => void;
  onCancel: () => void;
  onCreate: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  // On a phone the new field comes into view above the keyboard (KAL-933).
  useLayoutEffect(() => {
    if (phone) keepFieldInView(field.current);
  }, [phone]);
  return (
    <div
      className={`flex min-h-[58px] flex-col justify-center gap-1 rounded-[6px] border px-3 ${phone ? "py-2" : "py-1 pointer-coarse:py-2"}`}
      style={{
        borderColor: "var(--ink)",
        background: "var(--paper)",
      }}
    >
      <input
        ref={field}
        autoFocus
        onFocus={(event) => {
          if (phone) keepFieldInView(event.currentTarget);
        }}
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
        // 16px on a phone, so iOS doesn't zoom into the field.
        className={`w-full min-w-0 bg-transparent pb-[2px] leading-none placeholder:text-[var(--ink-quiet)] focus:outline-none ${phone ? "text-[16px]" : "text-[12px] pointer-coarse:text-[14px]"}`}
        style={{
          color: "var(--ink)",
          borderBottom: "1px solid var(--accent)",
        }}
      />
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className={`inline-flex items-center justify-center rounded-[6px] leading-none text-[var(--ink-muted)] hover:text-[var(--ink)] ${phone ? "min-h-[44px] px-3 text-[12px]" : "px-1 py-0.5 text-[12px] pointer-coarse:min-h-[44px] pointer-coarse:px-3"} ${GHOST}`}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={pending || !typeName.trim()}
          onClick={onCreate}
          className={`inline-flex items-center justify-center rounded-[6px] font-medium leading-none disabled:opacity-40 cursor-pointer bg-[var(--accent)] text-[var(--on-accent)] disabled:cursor-not-allowed ${phone ? "min-h-[44px] px-3 text-[12px]" : "px-2 py-0.5 text-[12px] pointer-coarse:min-h-[44px] pointer-coarse:px-3"}`}
        >
          Add
        </button>
      </div>
    </div>
  );
}
