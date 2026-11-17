import type { ReactNode } from "react";
import type { TemplateRecord } from "@/lib/walkthroughs";
import { NodePin } from "./node-pin";
import { GHOST, PICK_OFF, PICK_ON } from "../home/home-control-classes";

export function TemplatesPanelHeader({
  templateCount,
  onCreateClick,
}: {
  templateCount: number;
  onCreateClick: () => void;
}) {
  return (
    <header
      className="flex items-end justify-between gap-6 border-b pb-8 max-sm:flex-wrap max-sm:gap-4 max-sm:pb-6"
      style={{ borderColor: "var(--rule)" }}
    >
      <div>
        <p
          className="font-mono text-[11px] uppercase tracking-[0.14em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          Templates · {templateCount}
        </p>
        <h1
          className="mt-2 text-[44px] font-medium leading-[1.05] tracking-[-0.025em] max-sm:text-[32px] [@media(max-height:500px)]:text-[28px]"
          style={{ color: "var(--ink)" }}
        >
          Templates
        </h1>
        <p
          className="mt-3 max-w-[52ch] text-[14px]"
          style={{ color: "var(--ink-muted)" }}
        >
          Reusable sets of Categories. Pick one before a walkthrough to keep
          your nodes consistent.
        </p>
      </div>
      <button
        type="button"
        onClick={onCreateClick}
        className="shrink-0 whitespace-nowrap rounded-[2px] px-4 py-2 text-[13px] font-medium cursor-pointer bg-[var(--ink)] text-[var(--paper)] hover:bg-[var(--ink-hover)] active:bg-[var(--ink-pressed)] disabled:cursor-not-allowed disabled:hover:bg-[var(--ink)]"
      >
        New template
      </button>
    </header>
  );
}

export function CreateTemplateForm({
  name,
  pending,
  onNameChange,
  onCancel,
  onCreate,
}: {
  name: string;
  pending: boolean;
  onNameChange: (name: string) => void;
  onCancel: () => void;
  onCreate: () => void;
}) {
  return (
    <div
      className="mt-6 flex items-end gap-3 rounded-[2px] border p-5"
      style={{
        background: "var(--paper)",
        borderColor: "var(--ink)",
      }}
    >
      <div className="flex-1">
        <p
          className="font-mono text-[10px] uppercase tracking-[0.12em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          Name your template
        </p>
        <input
          autoFocus
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          placeholder="e.g. Lighting plan"
          className="mt-2 w-full border-b bg-transparent py-1 text-[18px] focus:outline-none"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink)",
          }}
        />
      </div>
      <button
        type="button"
        onClick={onCancel}
        className={`rounded-[2px] px-3 py-2 text-[13px] text-[var(--ink-muted)] hover:text-[var(--ink)] ${GHOST}`}
      >
        Cancel
      </button>
      <button
        type="button"
        disabled={pending || !name.trim()}
        onClick={onCreate}
        className="rounded-[2px] px-4 py-2 text-[13px] font-medium disabled:opacity-40 cursor-pointer bg-[var(--ink)] text-[var(--paper)] hover:bg-[var(--ink-hover)] active:bg-[var(--ink-pressed)] disabled:cursor-not-allowed disabled:hover:bg-[var(--ink)]"
      >
        Create
      </button>
    </div>
  );
}

export function TemplateListSidebar({
  templates,
  selectedTemplateId,
  onSelectTemplate,
  selectMode = false,
  selectedTemplateIds = [],
  onStartSelect,
  onExitSelect,
  onToggleTemplate,
  onSelectAll,
  onDuplicateSelected,
  onShareSelected,
  onDeleteSelected,
}: {
  templates: TemplateRecord[];
  selectedTemplateId: string;
  onSelectTemplate: (template: TemplateRecord) => void;
  selectMode?: boolean;
  selectedTemplateIds?: string[];
  onStartSelect?: () => void;
  onExitSelect?: () => void;
  onToggleTemplate?: (id: string) => void;
  onSelectAll?: () => void;
  onDuplicateSelected?: () => void;
  onShareSelected?: () => void;
  onDeleteSelected?: () => void;
}) {
  const selectedCount = selectedTemplateIds.length;
  return (
    <aside>
      <p
        className="font-mono text-[10px] uppercase tracking-[0.12em]"
        style={{ color: "var(--ink-quiet)" }}
      >
        Templates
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
          ) : templates.length > 0 ? (
            <ToolbarButton onClick={onStartSelect}>Select</ToolbarButton>
          ) : null
        ) : null}
      </div>
      <div className="grid gap-1">
        {templates.length === 0 ? (
          <p className="text-[13px]" style={{ color: "var(--ink-muted)" }}>
            No templates yet.
          </p>
        ) : (
          templates.map((template) => (
            <TemplateListItem
              key={template.id}
              template={template}
              active={template.id === selectedTemplateId}
              selectMode={selectMode}
              selected={selectedTemplateIds.includes(template.id)}
              onSelect={() => {
                if (selectMode) onToggleTemplate?.(template.id);
                else onSelectTemplate(template);
              }}
            />
          ))
        )}
      </div>
    </aside>
  );
}

function TemplateListItem({
  template,
  active,
  selectMode,
  selected,
  onSelect,
}: {
  template: TemplateRecord;
  active: boolean;
  selectMode: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const highlighted = selectMode ? selected : active;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={!selectMode && active ? "true" : undefined}
      aria-pressed={selectMode ? selected : undefined}
      className={`group relative rounded-[2px] px-3 py-3 text-left ${highlighted ? PICK_ON : PICK_OFF}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {selectMode ? <SelectionMark selected={selected} /> : null}
          <span
            className={`truncate text-[14px] ${highlighted ? "font-medium" : ""}`}
            style={{ color: "var(--ink)" }}
          >
            {template.name}
          </span>
        </div>
        <span
          className="shrink-0 font-mono text-[10px] uppercase tracking-[0.08em] tabular-nums"
          style={{ color: "var(--ink-quiet)" }}
        >
          {String(template.nodeTypes.length).padStart(2, "0")}
        </span>
      </div>
      {template.description ? (
        <p
          className="mt-1 truncate text-[12px]"
          style={{ color: "var(--ink-muted)" }}
        >
          {template.description}
        </p>
      ) : null}
      <div className="mt-2.5 flex items-center gap-1">
        {template.nodeTypes.slice(0, 5).map((nodeType) => (
          <NodePin
            key={nodeType.id}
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
            size={16}
          />
        ))}
        {template.nodeTypes.length > 5 ? (
          <span className="font-mono text-[10px]" style={{ color: "var(--ink-quiet)" }}>
            +{template.nodeTypes.length - 5}
          </span>
        ) : null}
      </div>
    </button>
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
      className={`${
        iconOnly
          ? "inline-flex h-[18px] min-w-[24px] items-center justify-center rounded-[2px] border px-[5px] py-[1px] text-[10px] leading-none disabled:opacity-35"
          : "rounded-[2px] border px-1.5 py-0.5 text-[10px] leading-[1.2] disabled:opacity-35"
      } ${GHOST}`}
      style={{
        borderColor: danger ? "var(--danger-text)" : "var(--rule-strong)",
        color: danger ? "var(--danger-text)" : muted ? "var(--ink-muted)" : "var(--ink)",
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
        borderColor: selected ? "var(--accent)" : "var(--edge)",
        background: selected ? "var(--accent)" : "transparent",
        color: selected ? "var(--on-accent)" : "transparent",
      }}
    >
      ✓
    </span>
  );
}
