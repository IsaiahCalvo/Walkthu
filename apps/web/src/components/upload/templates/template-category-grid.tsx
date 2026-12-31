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
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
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
import { GHOST } from "../home/home-control-classes";
import { SECTION_ICON_BUTTON, SelectCheckbox, SelectModeBar, SelectToggle } from "../home/select-mode-bar";
import { ACTION_ICONS } from "@/components/ui/action-icons";
import { ClearSearch } from "@/components/clear-search";
import { useListGlide } from "@/vendor/survey-viewer/src/utils/listGlide.js";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import type { CategoryType } from "@/lib/category-types";
import { HomeIcon } from "../home/home-icons";
import { CategoryTypesList } from "./category-types-list";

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
  query = "",
  onClearSearch,
  swipeActions,
  onExplain,
  onTypesChange,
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
  /** The phone's one card: Add sits in the section head, rows in one column. */
  phone?: boolean;
  /** The row being renamed in place. */
  renamingTypeId?: string | null;
  onStartRename?: (id: string) => void;
  /** Saves a new name; false keeps the field open (renameProblem says why). */
  onCommitRename?: (id: string, draft: string) => boolean | void;
  onCancelRename?: () => void;
  /** A row's ⋯ button or a right-click opens its actions. */
  onOpenMenu?: (nodeType: NodeTypeRecord, event: MouseEvent<HTMLElement>) => void;
  menuOpenId?: string | null;
  /** Why a name can't be saved (blank, too long, taken), or null. */
  renameProblem?: (id: string, draft: string) => string | null;
  /** A search narrows the list: no reordering a part of it. */
  filtered?: boolean;
  query?: string;
  onClearSearch?: () => void;
  /** A phone row slides left to show these (Survey's SwipeActionsRow). */
  swipeActions?: (nodeType: NodeTypeRecord) => SwipeAction[];
  /** Says why something can't be done, where a finger can read it. */
  onExplain?: (reason: string) => void;
  /** Saves a Category's Types, the whole list in its order. */
  onTypesChange?: (id: string, types: CategoryType[]) => void;
}) {
  // One Category open at a time, as Survey's.
  const [openId, setOpenId] = useState<string | null>(null);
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

  const categoryRows = nodeTypes.map((nodeType) => {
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
      <SortableTemplateCategoryRow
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
        open={openId === nodeType.id && !selectMode}
        onToggleOpen={nodeType.category_types && !selectMode ? () => setOpenId((id) => (id === nodeType.id ? null : nodeType.id)) : undefined}
        onTypesChange={canEdit && onTypesChange ? (types) => onTypesChange(nodeType.id, types) : undefined}
        menuOpen={menuOpenId === nodeType.id}
        onOpenMenu={
          canEdit && onOpenMenu && !selectMode
            ? (event) => onOpenMenu(nodeType, event)
            : undefined
        }
      />
    );
  });

  const addRow = !canEdit || selectMode ? null : creating ? (
    <CreateCategoryRow
      typeName={typeName}
      pending={pending}
      phone={phone}
      onTypeNameChange={onTypeNameChange}
      onCancel={onCancelCreate}
      onCreate={onCreate}
    />
  ) : null;

  const listRef = useRef<HTMLDivElement>(null);
  // Sorted, so only a Category that comes or goes counts: a dropped one has its own glide.
  useListGlide(listRef, `${[...nodeTypeIds].sort().join()} ${creating}`, `${nodeTypes[0]?.template_id} ${query}`);

  return (
    <div ref={listRef} className="min-w-0">
      {/* Survey's section head: the name and its count on the left; Select
          and Add on the right. In Select mode the actions take
          Select's place in the same row, which wraps on a phone instead of
          scrolling sideways. */}
      <div className={`flex min-h-[28px] flex-wrap items-center gap-1 ${phone ? "-mr-3 mb-1" : "mb-3"}`}>
        <p
          // A phone's one line holds the name or the Select bar, not both
          // (Survey's section head): the rows under it must not move.
          className={`mr-auto flex items-center gap-1.5 text-[11px] font-semibold ${phone && selectMode ? "sr-only" : ""}`}
          style={{ color: "var(--ink-quiet)" }}
        >
          Categories
          <span className="tabular-nums" style={{ color: "var(--ink-muted)" }}>
            {nodeTypes.length}
          </span>
        </p>
        <div className={`flex items-center ${phone ? "flex-wrap justify-end gap-1" : "gap-0.5 overflow-x-auto whitespace-nowrap"}`}>
          {canSelect ? (
            selectMode ? (
              <>
                {/* Survey's Entities head: Done where Select was, first,
                    then Home's Select bar (select-mode-bar.tsx). */}
                {doneToggle}
                <SelectModeBar
                  section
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
                      label: "Delete",
                      verb: "delete",
                      icon: ACTION_ICONS.delete,
                      danger: true,
                      run: () => onDeleteSelected?.(),
                    },
                  ]}
                />
              </>
            ) : (
              <SelectToggle look="icon" testId="category-select-toggle" active={false} disabled={nodeTypes.length === 0} onChange={() => onStartSelect?.()} />
            )
          ) : null}
          {canEdit && !selectMode ? (
            <button
              type="button"
              aria-label="Add category"
              data-tip="Add category"
              data-tip-side="below"
              data-section-action="add"
              data-plain-states=""
              onClick={onStartCreate}
              className={SECTION_ICON_BUTTON}
            >
              {ACTION_ICONS.add}
            </button>
          ) : null}
        </div>
      </div>

      {nodeTypes.length === 0 && !creating ? (
        <div
          className={phone ? "-mx-3 border-t border-[var(--rule)] px-3 py-3 text-center text-[13px]" : "mb-2 text-[12px]"}
          style={{ color: "var(--ink-muted)" }}
        >
          {filtered
            ? "No categories match your search."
            : readOnly
            ? "No categories in this template."
            : phone
            ? "No categories yet. Tap + to add one."
            : "No categories yet. Press + to add one."}
          {filtered && onClearSearch ? <ClearSearch query={query} onClear={onClearSearch} /> : null}
        </div>
      ) : null}

      {/* Add puts a new row at the end with its name open to type. */}
      <DndContext
        id="template-category-grid"
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={dragBoundaryModifiers}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={nodeTypeIds} strategy={verticalListSortingStrategy}>
          <div
            ref={setSortableGridElement}
            // Survey's Category list: one column, 6px apart. On a phone the
            // rows are lines in the card, from edge to edge.
            className={`grid grid-cols-[minmax(0,1fr)] ${phone ? "-mx-3" : "gap-1.5"}`}
          >
            {categoryRows}
            {addRow}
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

function SortableTemplateCategoryRow({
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
  open,
  onToggleOpen,
  onTypesChange,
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
  /** Its Types show under it. */
  open: boolean;
  /** Absent while the database can't hold Types: no arrow, no count. */
  onToggleOpen?: () => void;
  onTypesChange?: (types: CategoryType[]) => void;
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
    // Move only; a held row never grows (suite drag rule).
    transform: CSS.Translate.toString(transform),
    transition,
    position: "relative",
    zIndex: isDragging ? 2 : 0,
  };

  const types = nodeType.category_types;
  const row = (
    <TemplateCategoryRow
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
      open={open}
      onToggleOpen={onToggleOpen}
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
    <div
      ref={ref}
      // By name: a new Category's id changes when its save is answered.
      data-glide={nodeType.name}
      style={style}
      data-drag-lifted={isDragging ? "" : undefined}
      className={`overflow-hidden border-[var(--rule)] bg-[var(--paper)] ${phone ? "border-t" : "rounded-[6px] border"}`}
    >
      {/* The actions slide out from under the row's own corners. */}
      {swipeActions && !renaming ? <SwipeActionsRow actions={swipeActions} onExplain={onExplain}>{row}</SwipeActionsRow> : row}
      {types ? (
        <div
          inert={!open}
          className={`grid border-t transition-[grid-template-rows,opacity,border-color] duration-[var(--motion-collapse)] ease-[var(--ease-state)] ${open ? "grid-rows-[1fr] border-t-[var(--rule)] opacity-100" : "-mt-px grid-rows-[0fr] border-t-transparent opacity-0"}`}
        >
          <div className="min-h-0 overflow-hidden">
            <CategoryTypesList categoryName={nodeType.name} types={types} readOnly={!onTypesChange} onChange={(next) => onTypesChange?.(next)} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Survey's Category row (.tpl-cat-row): handle, arrow, the Node's look, the
 * name, how many Types, More. A press on the row picks it for the look
 * editor, on the arrow opens its Types, on the name renames it. */
function TemplateCategoryRow({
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
  open,
  onToggleOpen,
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
  open: boolean;
  onToggleOpen?: () => void;
  dragHandle?: ReactNode;
}) {
  const typeCount = nodeType.category_types?.length ?? 0;
  const pressRenames = Boolean(onStartRename) && !selectMode && !phone;
  return (
    <div
      className={`group relative flex min-w-0 items-center text-left transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] ${phone ? "min-h-11 pl-1.5 pr-1" : "min-h-10 gap-1.5 pl-2 pr-1.5 pointer-coarse:min-h-12 max-[480px]:gap-1 max-[480px]:pl-0 max-[480px]:pr-0"} ${renaming ? "py-1.5" : ""} ${
        active ? "bg-[var(--bg-elev-3)]" : "bg-[var(--paper)]"
      }`}
      data-held-menu=""
      onContextMenu={
        onOpenMenu && !renaming
          ? (event) => {
              event.preventDefault();
              onOpenMenu(event);
            }
          : undefined
      }
    >
      {renaming ? null : (
        // The whole row picks; the handle, arrow, name and More sit above it.
        <button
          type="button"
          onClick={onSelect}
          // In Select the whole row is the one checkbox: one tab stop.
          role={selectMode ? "checkbox" : undefined}
          aria-checked={selectMode ? selected : undefined}
          aria-label={selectMode ? `Select ${nodeType.name}` : nodeType.name}
          aria-current={!selectMode && active ? "true" : undefined}
          className={`absolute inset-0 border-0 bg-transparent p-0 ${active ? "cursor-default" : "cursor-pointer"}`}
        />
      )}
      {dragHandle ? <span className="relative flex">{dragHandle}</span> : null}
      {onToggleOpen ? (
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${open ? "Hide" : "Show"} the Types of ${nodeType.name}`}
          data-tip={open ? "Hide Types" : "Show Types"}
          data-tip-side="below"
          onClick={onToggleOpen}
          className={`home-icon-btn relative grid shrink-0 cursor-pointer place-items-center rounded-[6px] text-[var(--ink-soft)] hover:text-[var(--ink)] ${phone ? "h-11 w-[26px]" : "h-7 w-[22px] pointer-coarse:h-11 pointer-coarse:w-9"}`}
        >
          <span className={`flex transition-transform duration-[var(--motion-collapse)] ease-[var(--ease-state)] ${open ? "rotate-90" : ""}`}>
            <HomeIcon name="chevronRight" size={18} style={{ width: 18, height: 18 }} />
          </span>
        </button>
      ) : null}
      <span data-drag-keep-fill className={`pointer-events-none relative flex shrink-0 ${phone ? "mx-1" : ""}`}>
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
          size={22}
        />
      </span>
      {renaming ? (
        <CategoryNameInput
          nodeTypeId={nodeType.id}
          initialName={nodeType.name}
          onCommit={onCommitRename}
          problem={renameProblem}
          onCancel={onCancelRename}
        />
      ) : (
        <span className="pointer-events-none relative ml-1 flex min-w-0 flex-1">
          {pressRenames ? (
            <button
              type="button"
              data-plain-states=""
              aria-label={`Rename ${nodeType.name}`}
              data-tip="Rename"
              data-tip-side="below"
              onClick={() => {
                if (!active) onSelect();
                onStartRename?.();
              }}
              className="pointer-events-auto min-w-0 cursor-text truncate rounded-[2px] border-0 border-b border-transparent bg-transparent p-0 text-left text-[13px] font-medium leading-[1.4] text-[var(--ink)] hover:border-b-[var(--edge)]"
            >
              {nodeType.name}
            </button>
          ) : (
            <span className="min-w-0 truncate text-[13px] font-medium leading-[1.4] text-[var(--ink)]">{nodeType.name}</span>
          )}
        </span>
      )}
      {nodeType.category_types && !renaming ? (
        <span className="pointer-events-none relative shrink-0 text-[11px] tabular-nums text-[var(--ink-muted)] desk:max-[480px]:hidden phone:pl-3 phone:text-[13px]" data-category-type-count="">
          {countLabel(typeCount, "type")}
        </span>
      ) : null}
      {selectMode ? (
        <SelectionMark selected={selected} onSelect={onSelect} phone={phone} />
      ) : onOpenMenu && !renaming ? (
        <MoreButton
          menuId={nodeType.id}
          label={`More actions for ${nodeType.name}`}
          open={menuOpen}
          onOpen={onOpenMenu}
          className="relative"
        />
      ) : null}
    </div>
  );
}

/** Survey's refusal for an empty name: a short line under the field. */
export const CATEGORY_NAME_BLANK_HINT = NAME_BLANK_HINT;

/**
 * A Category's name, edited on its row. Enter or leaving saves; Escape keeps
 * the old name. A name that can't be saved (blank, too long, taken) keeps the
 * field open with the reason under it and the draft as typed: the one rule
 * for a template's and a Category's name (KAL-933). The line wraps inside
 * the row, never over the next one.
 */
function CategoryNameInput({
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
    <div className="min-w-0 flex-1 phone:ml-1 phone:mr-2">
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
          borderBottom: `1px solid ${hint ? "var(--danger-text)" : "var(--ink-muted)"}`,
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
      data-drag-handle=""
      // Survey's DragRearrangeHandle (its Entities and Categories rows): a
      // 24px grip box, text-2 ink that darkens on hover, grab / grabbing.
      className={`inline-flex shrink-0 items-center justify-center rounded-[6px] border-0 bg-transparent p-0 text-[var(--ink-soft)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--ink)] ${
        // Survey's phone grip: 32px wide, and faint beside the name.
        phone ? "h-11 w-8 opacity-45" : "h-7 w-6 pointer-coarse:h-11 pointer-coarse:w-11"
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
 * Select's tick on a row, Home's row check (SelectCheckbox). The row's own button is the checkbox for a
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
      className={`relative inline-flex shrink-0 cursor-pointer items-center justify-center ${phone ? "h-11 w-11" : "h-7 w-7"}`}
    >
      <SelectCheckbox checked={selected} />
    </span>
  );
}

function CreateCategoryRow({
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
  // Enter or Escape has answered already: the blur that follows must not.
  const answered = useRef(false);
  // On a phone the new field comes into view above the keyboard (KAL-933).
  useLayoutEffect(() => {
    if (phone) keepFieldInView(field.current);
  }, [phone]);
  return (
    <div
      className={`flex min-h-[42px] flex-col justify-center gap-1 bg-[var(--bg-elev-3)] px-3 ${phone ? "border-t py-2" : "rounded-[6px] border"}`}
      style={{ borderColor: "var(--rule)" }}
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
        onChange={(event) => {
          answered.current = false;
          onTypeNameChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && typeName.trim()) {
            event.preventDefault();
            answered.current = true;
            onCreate();
          } else if (event.key === "Escape") {
            answered.current = true;
            onCancel();
          }
        }}
        // As a rename: leaving saves what was typed, and an empty name leaves
        // nothing behind. A phone has Cancel and Add under the field instead.
        onBlur={phone ? undefined : () => {
          if (answered.current) return;
          answered.current = true;
          if (typeName.trim()) onCreate();
          else onCancel();
        }}
        // 16px on a phone, so iOS doesn't zoom into the field.
        className={`w-full min-w-0 bg-transparent p-0 pb-[2px] placeholder:text-[var(--ink-quiet)] focus:outline-none ${phone ? "text-[16px] leading-none" : "text-[13px] font-medium leading-tight"}`}
        style={{
          color: "var(--ink)",
          borderBottom: "1px solid var(--ink-muted)",
        }}
      />
      {phone ? (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={onCancel}
            className={`inline-flex min-h-[44px] items-center justify-center rounded-[6px] px-3 text-[12px] leading-none text-[var(--ink-muted)] hover:text-[var(--ink)] ${GHOST}`}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || !typeName.trim()}
            onClick={onCreate}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-[6px] bg-[var(--accent)] px-3 text-[12px] font-medium leading-none text-[var(--on-accent)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Add
          </button>
        </div>
      ) : null}
    </div>
  );
}
