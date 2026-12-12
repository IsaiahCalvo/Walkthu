import { useLayoutEffect, useRef, type MouseEvent, type ReactNode, type Ref } from "react";
import { useDialogFocus } from "@/lib/dialog-focus";
import { MAX_TEMPLATE_NAME_LENGTH } from "@/lib/template-name-validation";
import type { TemplateRecord } from "@/lib/walkthroughs";
import { NodePin } from "./node-pin";
import { MoreButton } from "./template-item-menu";
import { SwipeActionsRow, type SwipeAction } from "../home/swipe-actions-row";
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
  PAGE_CARD,
  PAGE_HEAD,
  PAGE_HEAD_ACTIONS,
  PAGE_HEAD_COUNT,
  PAGE_TITLE,
  PICK_OFF,
  PICK_ON, buttonClass } from "../home/home-control-classes";

/** A description is one line under the template's name. */
export const MAX_TEMPLATE_DESCRIPTION_LENGTH = 200;

export function TemplatesPanelHeader({
  templateCount,
  atTemplateLimit = false,
  query,
  onQueryChange,
  searchLabel = "Search templates",
  phone = false,
  back,
}: {
  templateCount: number;
  atTemplateLimit?: boolean;
  /** The page head's search, as Survey's Templates page has. */
  query?: string;
  onQueryChange?: (query: string) => void;
  searchLabel?: string;
  /** The phone layout (useHomePhone): the head wraps its search under the title. */
  phone?: boolean;
  /**
   * A template open on a phone: the head row holds the way back to the list
   * and the open template's own count, where Survey's phone puts them.
   */
  back?: {
    onBack: () => void;
    countLine: string;
    buttonRef?: Ref<HTMLButtonElement>;
  };
}) {
  // Survey's page head (KAL-789, KAL-907): the title and its count on the
  // left, search on the right. New template sits at the head of the list,
  // where Survey puts it.
  return (
    <header className={`${PAGE_HEAD} ${phone ? "flex-wrap gap-3 px-3" : ""}`}>
      <div className="min-w-0 shrink">
        {back ? (
          <button
            ref={back.buttonRef}
            type="button"
            onClick={back.onBack}
            aria-label="Back to Templates"
            className={`${buttonClass("word", "sm")} -ml-3 gap-1 [&_svg]:h-4 [&_svg]:w-4`}
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 3.5 5.5 8l4.5 4.5" />
            </svg>
            Templates
          </button>
        ) : (
          <h1 className={PAGE_TITLE}>Templates</h1>
        )}
        <p className={`${PAGE_HEAD_COUNT} truncate`}>
          {back
            ? back.countLine
            : atTemplateLimit
              ? `${templateCount} template${templateCount === 1 ? "" : "s"} · Free plan limit reached`
              : `${templateCount} template${templateCount === 1 ? "" : "s"} · reusable sets of Categories`}
        </p>
      </div>
      {onQueryChange ? (
        <div className={`${PAGE_HEAD_ACTIONS} ${phone ? "w-full justify-start" : ""}`}>
          <HomeSearchField label={searchLabel} value={query ?? ""} onChange={onQueryChange} />
        </div>
      ) : null}
    </header>
  );
}

export function CreateTemplateForm({
  name,
  description,
  pending,
  onNameChange,
  onDescriptionChange,
  onCancel,
  onCreate,
}: {
  name: string;
  /** An optional line under the name; shown when onDescriptionChange is given. */
  description?: string;
  pending: boolean;
  onNameChange: (name: string) => void;
  onDescriptionChange?: (description: string) => void;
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
          {onDescriptionChange ? (
            <label className="mt-3 block">
              <span className={DIALOG_LABEL}>Description (optional)</span>
              <input
                value={description ?? ""}
                maxLength={MAX_TEMPLATE_DESCRIPTION_LENGTH}
                onChange={(event) => onDescriptionChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && name.trim() && !pending) onCreate();
                }}
                placeholder="What this template is for"
                className={`mt-1.5 ${DIALOG_INPUT}`}
              />
            </label>
          ) : null}
        </div>
        <div className={DIALOG_FOOT}>
          <button type="button" onClick={onCancel} className={buttonClass("ghost", "md")}>
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || !name.trim()}
            aria-busy={pending || undefined}
            onClick={onCreate}
            // Busy keeps the button's size: the spinner takes the icon's place.
            className={buttonClass("primary", "md")}
          >
            {pending ? <BusySpinner /> : null}
            {pending ? "Creating\u2026" : "Create"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** A small turning ring for a button that is working (suite Busy state). */
function BusySpinner() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="animate-spin motion-reduce:animate-none">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
      <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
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
  allSelected = false,
  onDuplicateSelected,
  duplicateDisabled = false,
  duplicateDisabledReason,
  onShareSelected,
  onDeleteSelected,
  onCreateClick,
  createPending = false,
  atTemplateLimit = false,
  onUpgradeClick,
  searching = false,
  onOpenMenu,
  menuOpenId = null,
  isReadOnly,
  phone = false,
  swipeActions,
  onExplain,
  className = "",
}: {
  templates: TemplateRecord[];
  selectedTemplateId: string;
  onSelectTemplate: (template: TemplateRecord) => void;
  selectMode?: boolean;
  selectedTemplateIds?: string[];
  onStartSelect?: () => void;
  onExitSelect?: () => void;
  onToggleTemplate?: (id: string) => void;
  /** All flips every listed row on; None, shown when all are on, flips them off. */
  onSelectAll?: () => void;
  allSelected?: boolean;
  onDuplicateSelected?: () => void;
  duplicateDisabled?: boolean;
  /** Why Duplicate can't act now; a tap says it. */
  duplicateDisabledReason?: string;
  onShareSelected?: () => void;
  onDeleteSelected?: () => void;
  /** The page's one coral action, at the head of the list as in Survey. */
  onCreateClick?: () => void;
  createPending?: boolean;
  atTemplateLimit?: boolean;
  onUpgradeClick?: () => void;
  /** A search is narrowing the list. */
  searching?: boolean;
  /** A row's ⋯ button or a right-click opens its actions. */
  onOpenMenu?: (template: TemplateRecord, event: MouseEvent<HTMLElement>) => void;
  menuOpenId?: string | null;
  /** A template someone else owns: it carries a Shared badge. */
  isReadOnly?: (template: TemplateRecord) => boolean;
  /** The phone's list fills the screen: no card around it. */
  phone?: boolean;
  /** A phone row slides left to show these (Survey's SwipeActionsRow). */
  swipeActions?: (template: TemplateRecord) => SwipeAction[];
  /** Says why something can't be done, where a finger can read it. */
  onExplain?: (reason: string) => void;
  className?: string;
}) {
  const selectedCount = selectedTemplateIds.length;
  const emptyList = templates.length === 0 && !searching && !atTemplateLimit && Boolean(onCreateClick);
  // Survey's list head: the coral button on the left, the quiet Select on the
  // right. In Select mode the button sheds its noun so the actions fit.
  const mainAction = atTemplateLimit ? (
    <button type="button" onClick={onUpgradeClick} className={BUTTON_PRIMARY}>
      Upgrade to Pro
    </button>
  ) : onCreateClick ? (
    <button
      type="button"
      onClick={onCreateClick}
      disabled={createPending}
      aria-label="New template"
      className={BUTTON_PRIMARY}
    >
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
    <aside
      aria-label="Template list"
      className={`flex min-h-0 flex-col overflow-hidden p-2 ${PAGE_CARD} ${phone ? "rounded-none border-x-0" : ""} ${className}`}
    >
      {/* On a phone the Select bar wraps to a second line instead of
          scrolling sideways, so every action stays in reach. */}
      <div className={`flex min-h-9 shrink-0 items-center gap-1 pb-2 ${phone ? "flex-wrap" : "overflow-x-auto whitespace-nowrap"}`}>
        {/* With no templates at all, the empty state below holds the one
            New template, so the page never shows it twice. */}
        {emptyList ? null : mainAction}
        <span aria-hidden="true" className="mr-auto" />
        {onStartSelect ? (
          selectMode ? (
            <>
              <ToolbarButton muted onClick={onExitSelect}>
                Done
              </ToolbarButton>
              <ToolbarButton onClick={onSelectAll}>{allSelected ? "None" : "All"}</ToolbarButton>
              <ToolbarButton
                disabled={selectedCount === 0 || (duplicateDisabled && !duplicateDisabledReason)}
                disabledReason={selectedCount > 0 && duplicateDisabled ? duplicateDisabledReason : undefined}
                onExplain={onExplain}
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
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-0.5 overflow-y-auto">
        {templates.length === 0 ? (
          searching ? (
            <p className="px-2 py-3.5 text-[12px]" style={{ color: "var(--ink-muted)" }}>
              No templates match your search.
            </p>
          ) : (
            <TemplatesEmptyState
              line="No templates yet"
              description="A template is a reusable set of Categories for your Nodes."
              actionLabel={onCreateClick && !atTemplateLimit ? "New template" : undefined}
              actionDisabled={createPending}
              onAction={onCreateClick}
            />
          )
        ) : (
          templates.map((template) => {
            const shared = isReadOnly?.(template) ?? false;
            const row = (
              <TemplateListItem
                key={template.id}
                template={template}
                active={template.id === selectedTemplateId}
                selectMode={selectMode}
                selected={selectedTemplateIds.includes(template.id)}
                shared={shared}
                phone={phone}
                menuOpen={menuOpenId === template.id}
                onOpenMenu={
                  onOpenMenu ? (event) => onOpenMenu(template, event) : undefined
                }
                onSelect={() => {
                  if (!selectMode) onSelectTemplate(template);
                  // A shared template can't be picked for Duplicate, Share
                  // or Delete in Select: the server would skip it. Say so.
                  else if (shared) onExplain?.(SHARED_NOT_SELECTABLE);
                  else onToggleTemplate?.(template.id);
                }}
              />
            );
            return phone && swipeActions && !selectMode ? (
              <SwipeActionsRow key={template.id} actions={swipeActions(template)} onExplain={onExplain}>
                {row}
              </SwipeActionsRow>
            ) : (
              row
            );
          })
        )}
      </div>
    </aside>
  );
}

/** Survey's EmptyState (KAL-851): an icon plate, a line, a sentence, one button. */
export function TemplatesEmptyState({
  line,
  description,
  actionLabel,
  actionDisabled = false,
  onAction,
}: {
  line: string;
  description?: string;
  actionLabel?: string;
  actionDisabled?: boolean;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
      <span
        aria-hidden="true"
        className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border"
        style={{ background: "var(--bg-elev-3)", borderColor: "var(--border-1)", color: "var(--ink-soft)" }}
      >
        <svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
          <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" />
          <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
          <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" />
          <rect x="9" y="9" width="4.5" height="4.5" rx="1" />
        </svg>
      </span>
      <p className="text-[13px] font-semibold" style={{ color: "var(--ink)" }}>
        {line}
      </p>
      {description ? (
        <p className="max-w-[280px] text-[12px] leading-[1.5]" style={{ color: "var(--ink-muted)" }}>
          {description}
        </p>
      ) : null}
      {actionLabel && onAction ? (
        <button type="button" disabled={actionDisabled} onClick={onAction} className={BUTTON_PRIMARY}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

/** Why a shared template can't be ticked in Select. */
export const SHARED_NOT_SELECTABLE =
  "Shared templates can\u2019t be picked here. Only their owner can change them; Duplicate makes you a copy.";

export const SHARED_BADGE_REASON = "Shared with you. Only its owner can change it.";

/**
 * Survey's SharedTemplateBadge: a template someone else owns. Given
 * onExplain it is a button, so a finger can read why (hover only showed it).
 */
export function SharedBadge({ onExplain }: { onExplain?: (reason: string) => void } = {}) {
  const look =
    "inline-flex h-[18px] shrink-0 items-center rounded-[4px] border px-1.5 text-[11px] font-semibold leading-none";
  const style = { borderColor: "var(--rule-strong)", color: "var(--ink-muted)" };
  if (onExplain) {
    return (
      <button
        type="button"
        data-tip={SHARED_BADGE_REASON}
        data-tip-side="below"
        aria-label={`Shared. ${SHARED_BADGE_REASON}`}
        onClick={() => onExplain(SHARED_BADGE_REASON)}
        // A 44px target around the small badge on a touch screen.
        className={`${look} relative cursor-pointer before:absolute before:-inset-x-2 before:-inset-y-3 before:content-['']`}
        style={style}
      >
        Shared
      </button>
    );
  }
  return (
    <span data-tip={SHARED_BADGE_REASON} data-tip-side="below" className={look} style={style}>
      Shared
      <span className="sr-only">. {SHARED_BADGE_REASON}</span>
    </span>
  );
}

function TemplateListItem({
  template,
  active,
  selectMode,
  selected,
  shared,
  phone,
  menuOpen,
  onOpenMenu,
  onSelect,
}: {
  template: TemplateRecord;
  active: boolean;
  selectMode: boolean;
  selected: boolean;
  shared: boolean;
  phone: boolean;
  menuOpen: boolean;
  onOpenMenu?: (event: MouseEvent<HTMLElement>) => void;
  onSelect: () => void;
}) {
  const highlighted = selectMode ? selected : active;
  const showMenu = Boolean(onOpenMenu) && !selectMode;
  return (
    <div
      className="group relative min-w-0"
      onContextMenu={
        showMenu
          ? (event) => {
              event.preventDefault();
              onOpenMenu?.(event);
            }
          : undefined
      }
    >
      <button
        type="button"
        onClick={onSelect}
        aria-current={!selectMode && active ? "true" : undefined}
        aria-pressed={selectMode && !shared ? selected : undefined}
        aria-disabled={selectMode && shared ? true : undefined}
        data-template-row={template.id}
        // A long name is cut with "…" in the narrow list; hover shows it whole (#467).
        data-tip={template.name}
        data-tip-side="right"
        // Survey's template row: a rounded row in the padded card, no rule
        // between rows, the picked one in the selected fill.
        className={`relative min-h-[50px] w-full min-w-0 rounded-[6px] px-2.5 py-2 text-left ${showMenu ? (phone ? "pr-12" : "pr-9 pointer-coarse:pr-12") : ""} ${highlighted ? PICK_ON : PICK_OFF}`}
      >
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            {selectMode ? <SelectionMark selected={selected} off={shared} /> : null}
            <span
              className="truncate text-[13px] font-semibold"
              style={{ color: "var(--ink)" }}
            >
              {template.name}
            </span>
            {shared ? <SharedBadge /> : null}
          </div>
          <span
            className="shrink-0 text-[12px] tabular-nums"
            style={{ color: "var(--ink-muted)" }}
          >
            {template.nodeTypes.length}
          </span>
        </div>
        {template.description ? (
          <p
            className="truncate text-[12px] leading-[1.4]"
            style={{ color: "var(--ink-muted)" }}
          >
            {template.description}
          </p>
        ) : null}
        <div className="mt-1.5 flex items-center gap-1">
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
            <span className="text-[12px]" style={{ color: "var(--ink-quiet)" }}>
              +{template.nodeTypes.length - 5}
            </span>
          ) : null}
        </div>
      </button>
      {showMenu ? (
        // On a mouse the ⋯ shows on the row under it, the open row and the
        // one with focus; a finger always sees it.
        <MoreButton
          menuId={template.id}
          label={`More for ${template.name}`}
          open={menuOpen}
          onOpen={(event) => onOpenMenu?.(event)}
          className={`absolute right-1 ${phone ? "top-0.5" : "top-1.5 pointer-coarse:top-0.5"} focus-visible:opacity-100 ${
            menuOpen || active || phone ? "" : "pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"
          } transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)]`}
        />
      ) : null}
    </div>
  );
}

function ToolbarButton({
  children,
  danger = false,
  label,
  muted = false,
  disabled = false,
  disabledReason,
  onExplain,
  onClick,
}: {
  children: ReactNode;
  danger?: boolean;
  iconOnly?: boolean;
  label?: string;
  muted?: boolean;
  disabled?: boolean;
  /** Set: the button can't act now. It stays reachable and a tap says why. */
  disabledReason?: string;
  onExplain?: (reason: string) => void;
  onClick?: () => void;
}) {
  const off = Boolean(disabledReason);
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={off || undefined}
      data-tip={disabledReason ?? label}
      data-tip-side="below"
      disabled={disabled}
      onClick={() => {
        if (off) onExplain?.(disabledReason as string);
        else onClick?.();
      }}
      className={`${buttonClass("ghost", "xs")} ${off ? "cursor-not-allowed" : ""}`}
      style={{
        borderColor: danger ? "var(--danger-text)" : undefined,
        color: off ? "var(--disabled-ink)" : danger ? "var(--danger-text)" : muted ? "var(--ink-muted)" : undefined,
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

function SelectionMark({ selected, off = false }: { selected: boolean; off?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[4px] border text-[10px] leading-none"
      style={{
        opacity: off ? 0.4 : undefined,
        borderColor: selected ? "var(--accent)" : "var(--edge)",
        background: selected ? "var(--accent)" : "transparent",
        color: selected ? "var(--on-accent)" : "transparent",
      }}
    >
      ✓
    </span>
  );
}
