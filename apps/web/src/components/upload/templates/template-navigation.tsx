import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useDialogFocus } from "@/lib/dialog-focus";
import { MAX_TEMPLATE_NAME_LENGTH } from "@/lib/template-name-validation";
import type { TemplateRecord } from "@/lib/walkthroughs";
import { NodePin } from "./node-pin";
import { HomeSearchField } from "../home/home-search-field";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_INPUT,
  DIALOG_LABEL,
  DIALOG_SCRIM,
  DIALOG_TITLE,
} from "@/components/dialog-look";
import {
  BUTTON_PRIMARY,
  LIST_CARD_HEAD,
  LIST_CARD_LIST,
  LIST_CARD_NAME,
  LIST_CARD_ROW,
  PAGE_CARD,
  PAGE_HEAD,
  PAGE_HEAD_ACTIONS,
  PAGE_HEAD_COUNT,
  PAGE_HEAD_TITLE,
  PAGE_TITLE,
  PICK_OFF,
  PICK_ON, buttonClass } from "../home/home-control-classes";

export function TemplatesPanelHeader({
  templateCount,
  atTemplateLimit = false,
  query,
  onQueryChange,
}: {
  templateCount: number;
  atTemplateLimit?: boolean;
  /** The page head's search, as Survey's Templates page has. */
  query?: string;
  onQueryChange?: (query: string) => void;
}) {
  // Survey's page head (KAL-789, KAL-907): the title and its count on the
  // left, search on the right. New template sits at the head of the list,
  // where Survey puts it.
  return (
    <header className={`${PAGE_HEAD} max-sm:flex-wrap max-sm:gap-3 max-sm:px-3`}>
      <div className={`${PAGE_HEAD_TITLE} shrink`}>
        <h1 className={PAGE_TITLE}>Templates</h1>
        <p className={`${PAGE_HEAD_COUNT} truncate`}>
          {atTemplateLimit
            ? `${templateCount} template${templateCount === 1 ? "" : "s"} · Free plan limit reached`
            : `${templateCount} template${templateCount === 1 ? "" : "s"} · reusable sets of Categories`}
        </p>
      </div>
      {onQueryChange ? (
        <div className={`${PAGE_HEAD_ACTIONS} max-sm:w-full max-sm:justify-start`}>
          <HomeSearchField label="Search templates" value={query ?? ""} onChange={onQueryChange} />
        </div>
      ) : null}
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
  const trimmedLength = name.trim().length;
  const tooLong = trimmedLength > MAX_TEMPLATE_NAME_LENGTH;
  const card = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // Walkthru's dialog focus rule (#951): Tab stays inside, and closing gives
  // focus back to New template. Focus the field only after the hook has noted
  // the opener; autoFocus would run first and leave nothing to give back to.
  const keepFocus = useDialogFocus(card);
  useLayoutEffect(() => field.current?.focus({ preventScroll: true }), []);
  // A dialog over the page, in Survey's dialog look, so naming a new template
  // never pushes the three cards down (KAL-917 tester note).
  return (
    <div
      className={`${DIALOG_SCRIM} z-[120]`}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget || pending) return;
        // Keep the browser's mousedown focus step from undoing the hand-back
        // to New template.
        event.preventDefault();
        onCancel();
      }}
    >
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-template-title"
        className={`${DIALOG_CARD} max-w-[420px]`}
        onKeyDown={(event) => {
          keepFocus(event);
          if (event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            onCancel();
          }
        }}
      >
        <div className={DIALOG_HEAD}>
          <h2 id="new-template-title" className={DIALOG_TITLE}>New template</h2>
        </div>
        <div className={DIALOG_BODY}>
          <label className="block">
            <span className={DIALOG_LABEL}>Name your template</span>
            <input
              ref={field}
              value={name}
              onChange={(event) => onNameChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && name.trim() && !pending) onCreate();
              }}
              aria-invalid={tooLong || undefined}
              placeholder="e.g. Lighting plan"
              className={`mt-1.5 ${DIALOG_INPUT}`}
            />
            {tooLong ? (
              <span
                role="status"
                className="mt-1 block text-[11px]"
                style={{ color: "var(--danger-text)" }}
              >
                Template name is too long ({trimmedLength}/{MAX_TEMPLATE_NAME_LENGTH} chars).
              </span>
            ) : null}
          </label>
        </div>
        <div className={DIALOG_FOOT}>
          <button type="button" onClick={onCancel} className={buttonClass("ghost", "md")}>
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || !name.trim()}
            onClick={onCreate}
            className={buttonClass("primary", "md")}
          >
            Create
          </button>
        </div>
      </div>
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
  duplicateDisabled = false,
  onShareSelected,
  onDeleteSelected,
  onCreateClick,
  atTemplateLimit = false,
  onUpgradeClick,
  searching = false,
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
  duplicateDisabled?: boolean;
  onShareSelected?: () => void;
  onDeleteSelected?: () => void;
  /** The page's one coral action, at the head of the list as in Survey. */
  onCreateClick?: () => void;
  atTemplateLimit?: boolean;
  onUpgradeClick?: () => void;
  /** A search is narrowing the list. */
  searching?: boolean;
}) {
  const selectedCount = selectedTemplateIds.length;
  // Survey's list head: the coral button on the left, the quiet Select on the
  // right. In Select mode the button sheds its noun so the actions fit.
  const mainAction = atTemplateLimit ? (
    <button type="button" onClick={onUpgradeClick} className={BUTTON_PRIMARY}>
      Upgrade to Pro
    </button>
  ) : onCreateClick ? (
    <button type="button" onClick={onCreateClick} aria-label="New template" className={BUTTON_PRIMARY}>
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <path d="M8 3v10M3 8h10" />
      </svg>
      {/* One flex child, so the button's gap sits only after the icon. */}
      <span>
        New
        {selectMode ? null : <span aria-hidden="true"> template</span>}
      </span>
    </button>
  ) : null;
  return (
    <aside aria-label="Template list" className={`flex min-h-0 flex-col overflow-hidden p-2 ${PAGE_CARD}`}>
      {/* Survey's list head (.hub-panel-head, KAL-907): one 28px line, 49px
          from the card's edge to the list's line under it. */}
      <div className={`${LIST_CARD_HEAD} gap-1 overflow-x-auto whitespace-nowrap`} data-testid="template-list-head">
        {mainAction}
        <span aria-hidden="true" className="mr-auto" />
        {onStartSelect ? (
          selectMode ? (
            <>
              <ToolbarButton muted onClick={onExitSelect}>
                Done
              </ToolbarButton>
              <ToolbarButton onClick={onSelectAll}>All</ToolbarButton>
              <ToolbarButton
                disabled={selectedCount === 0 || duplicateDisabled}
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
      {/* Survey's side list: a line on top, full-width 50px rows each with a
          line under it, the picked one filled edge to edge. */}
      <div
        data-testid="template-list-rows"
        className={`${LIST_CARD_LIST} -mb-2 grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start overflow-y-auto`}
      >
        {templates.length === 0 ? (
          <p className="px-4 py-3.5 text-[12px]" style={{ color: "var(--ink-muted)" }}>
            {searching ? "No templates match your search." : "No templates yet."}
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
      // A long name is cut with "…" in the narrow list; hover shows it whole (#467).
      data-tip={template.name}
      data-tip-side="right"
      // Survey's template row (KAL-907): a full-width 50px row with a line
      // under it, the picked one filled edge to edge; the 13px/600 name on
      // top and the 14px swatches 3px under it, each line cut with "…".
      className={`${LIST_CARD_ROW} group relative ${highlighted ? PICK_ON : PICK_OFF}`}
    >
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {selectMode ? <SelectionMark selected={selected} /> : null}
          <span className={LIST_CARD_NAME}>
            {template.name}
          </span>
        </div>
        <span
          className="shrink-0 text-[11px] leading-[1.2] tabular-nums"
          style={{ color: "var(--ink-muted)" }}
        >
          {template.nodeTypes.length}
        </span>
      </div>
      {template.description ? (
        <p
          className="mt-px truncate text-[11px] leading-[1.2]"
          style={{ color: "var(--ink-muted)" }}
        >
          {template.description}
        </p>
      ) : null}
      <div className={`mt-[3px] flex items-center gap-[3px] ${template.nodeTypes.length ? "" : "hidden"}`}>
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
            size={14}
          />
        ))}
        {template.nodeTypes.length > 5 ? (
          <span className="text-[11px] leading-none" style={{ color: "var(--ink-quiet)" }}>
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
        className="h-3 w-3"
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
      className="h-3 w-3"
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
      className="inline-flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[4px] border text-[10px] leading-none"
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
