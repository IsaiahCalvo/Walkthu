import type { ReactNode } from "react";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import { NodePin } from "./node-pin";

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
  onDuplicateSelected?: () => void;
  onCopyMoveSelected?: () => void;
  onShareSelected?: () => void;
  onDeleteSelected?: () => void;
}) {
  const selectedCount = selectedNodeTypeIds.length;
  return (
    <div className="min-w-0">
      <p
        className="font-mono text-[10px] uppercase tracking-[0.12em]"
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
          ) : (
            <ToolbarButton
              disabled={nodeTypes.length === 0}
              onClick={onStartSelect}
            >
              Select
            </ToolbarButton>
          )
        ) : null}
      </div>

      {/* Create-category UI lives inside the "+ Add category" tile below; it
          transforms in place when clicked instead of adding a separate form. */}
      <div className="grid grid-cols-2 gap-2">
        {nodeTypes.map((nodeType) => (
          <TemplateCategoryTile
            key={nodeType.id}
            nodeType={nodeType}
            active={
              selectMode
                ? selectedNodeTypeIds.includes(nodeType.id)
                : nodeType.id === selectedTypeId
            }
            selectMode={selectMode}
            selected={selectedNodeTypeIds.includes(nodeType.id)}
            onSelect={() => {
              if (selectMode) onToggleCategory?.(nodeType.id);
              else onSelectType(nodeType.id);
            }}
          />
        ))}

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
            className="flex h-[58px] items-center justify-center gap-2 rounded-[2px] border border-dashed px-3 text-[13px]"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-muted)",
            }}
          >
            <span className="text-[16px] leading-none">+</span>
            Add category
          </button>
        )}
      </div>
    </div>
  );
}

function TemplateCategoryTile({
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
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex h-[58px] items-center gap-3 rounded-[2px] border px-3 text-left transition-colors"
      style={{
        borderColor: active ? "var(--ink)" : "var(--rule)",
        background: "var(--paper)",
      }}
    >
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
      <div className="min-w-0 flex-1">
        <div
          className="truncate text-[13px] font-medium"
          style={{ color: "var(--ink)" }}
        >
          {nodeType.name}
        </div>
      </div>
      {selectMode ? <SelectionMark selected={selected} /> : null}
    </button>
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
      className="flex h-[58px] flex-col justify-center gap-1 rounded-[2px] border px-3 py-1"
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
          borderBottom: "1px solid #d37c4b",
        }}
      />
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className="text-[10px] leading-none"
          style={{ color: "var(--ink-muted)" }}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={pending || !typeName.trim()}
          onClick={onCreate}
          className="rounded-[2px] px-2 py-0.5 text-[10px] font-medium leading-none disabled:opacity-40"
          style={{
            background: "var(--ink)",
            color: "var(--paper)",
          }}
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
  iconOnly = false,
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
      className={
        iconOnly
          ? "inline-flex h-[18px] min-w-[24px] items-center justify-center rounded-[2px] border px-[5px] py-[1px] text-[10px] leading-none disabled:opacity-35"
          : "rounded-[2px] border px-1.5 py-0.5 text-[10px] leading-[1.2] disabled:opacity-35"
      }
      style={{
        borderColor: danger ? "var(--accent)" : "var(--rule-strong)",
        color: danger ? "var(--accent)" : muted ? "var(--ink-muted)" : "var(--ink)",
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

function SelectionMark({ selected }: { selected: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[2px] border text-[10px] leading-none"
      style={{
        borderColor: selected ? "var(--ink)" : "var(--rule-strong)",
        background: selected ? "var(--ink)" : "transparent",
        color: selected ? "var(--paper)" : "transparent",
      }}
    >
      -
    </span>
  );
}
