import { useEffect, useLayoutEffect, useRef, type MouseEvent, type ReactNode, type Ref } from "react";
import { useBackLayer } from "@/lib/back-layer";
import { useDialogFocus } from "@/lib/dialog-focus";
import { usePhoneLayout } from "@/lib/phone-layout";
import { MAX_TEMPLATE_NAME_LENGTH } from "@/lib/template-name-validation";
import type { TemplateRecord } from "@/lib/walkthroughs";
import { NodePin } from "./node-pin";
import { MoreButton } from "./template-item-menu";
import { SwipeActionsRow, type SwipeAction } from "../home/swipe-actions-row";
import { HomeSearchField } from "../home/home-search-field";
import { SelectCheckbox, SelectModeBar, SelectToggle } from "../home/select-mode-bar";
import { ACTION_ICONS } from "@/components/ui/action-icons";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_INPUT,
  DIALOG_LABEL,
  DIALOG_TITLE,
} from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { HomeIcon } from "../home/home-icons";
import { CountWords } from "../home/count-words";
import { PhoneHeaderRow } from "../home/phone-header";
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
  PHONE_CONTROL,
  PHONE_HEAD,
  PHONE_HEAD_ACTIONS,
  PICK_OFF,
  PICK_ON, buttonClass } from "../home/home-control-classes";

/** A description is one line under the template's name. */
export const MAX_TEMPLATE_DESCRIPTION_LENGTH = 200;

export function TemplatesPanelHeader({
  templateCount,
  matchCount,
  atTemplateLimit = false,
  query,
  onQueryChange,
  searchLabel = "Search templates",
  phone = false,
  phoneHeaderSlot = null,
  phoneActions = null,
  phoneSelect = null,
  phoneCount,
  back,
}: {
  templateCount: number;
  matchCount?: number;
  atTemplateLimit?: boolean;
  /** The page head's search, as Survey's Templates page has. */
  query?: string;
  onQueryChange?: (query: string) => void;
  searchLabel?: string;
  /** The phone layout (useHomePhone): the head wraps its search under the title. */
  phone?: boolean;
  /** A phone's header row (the rail's): the count and Select go beside its
   * title, and this head is the search and New template (Survey's phone). */
  phoneHeaderSlot?: HTMLElement | null;
  /** After the search on that phone row, or in its place in Select mode. */
  phoneActions?: { bar?: ReactNode; button?: ReactNode } | null;
  phoneSelect?: ReactNode;
  /** The words for the header row's count while they aren't the usual ones. */
  phoneCount?: string;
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
  const count = back
    ? back.countLine
    : `${matchCount !== undefined ? `${matchCount} of ` : ""}${templateCount} template${templateCount === 1 ? "" : "s"}`;
  if (phone && phoneHeaderSlot) {
    return (
      <>
        <PhoneHeaderRow slot={phoneHeaderSlot} count={phoneCount ?? count} countTestId="templates-count">
          {phoneSelect}
        </PhoneHeaderRow>
        <header className={`${PAGE_HEAD} ${PHONE_HEAD}`}>
          <div className={`${PAGE_HEAD_ACTIONS} ${PHONE_HEAD_ACTIONS}`}>
            {back ? (
              <button
                ref={back.buttonRef}
                type="button"
                onClick={back.onBack}
                aria-label="Back to Templates"
                className={`${buttonClass("ghost", "sm")} ${PHONE_CONTROL}`}
              >
                <HomeIcon name="chevronLeft" />
                Templates
              </button>
            ) : null}
            {phoneActions?.bar ?? (
              <>
                {onQueryChange ? <HomeSearchField shortcut label={searchLabel} value={query ?? ""} onChange={onQueryChange} /> : null}
                {phoneActions?.button}
              </>
            )}
          </div>
        </header>
      </>
    );
  }
  return (
    <header className={`${PAGE_HEAD} ${phone ? "flex-wrap gap-3 px-3" : ""}`}>
      <div className={`${PAGE_HEAD_TITLE} shrink`}>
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
        ) : phone ? null : (
          // A phone's header row already says Templates (the rail's).
          <h1 className={PAGE_TITLE}>Templates</h1>
        )}
        <p className={`${PAGE_HEAD_COUNT} truncate`}>
          <CountWords label={count} />
          {back ? null : (
            <span className="whitespace-pre">{atTemplateLimit ? " · Free plan limit reached" : " · reusable sets of Categories"}</span>
          )}
        </p>
      </div>
      {onQueryChange ? (
        <div className={`${PAGE_HEAD_ACTIONS} ${phone ? "w-full justify-start" : ""}`}>
          <HomeSearchField shortcut label={searchLabel} value={query ?? ""} onChange={onQueryChange} />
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
  // Back closes it, as Cancel does, so the back gesture never leaves
  // Templates from under it (KAL-931 P4); not while it is creating. On a
  // phone DialogScrim owns that layer: one layer, so one Back closes it.
  const phone = usePhoneLayout();
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);
  useBackLayer(!phone, () => {
    if (!pendingRef.current) onCancel();
  });
  // A dialog over the page, in Survey's dialog look, so naming a new template
  // never pushes the three cards down (KAL-917 tester note).
  return (
    <DialogScrim
      // Escape and back close it, never while it is creating.
      onClose={onCancel}
      busy={pending}
      className="z-[120]"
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
        onKeyDown={keepFocus}
      >
        <div className={DIALOG_HEAD}>
          <h2 id="new-template-title" className={DIALOG_TITLE}>New template</h2>
          <DialogCloseButton onClick={onCancel} disabled={pending} touchTarget />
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
    </DialogScrim>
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

/** The page's one coral button: New template, or Upgrade to Pro at the Free
 * plan's limit. In Select mode it sheds its noun so the actions fit. */
export function TemplateMainAction({
  atTemplateLimit,
  onUpgradeClick,
  onCreateClick,
  pending = false,
  short = false,
}: {
  atTemplateLimit: boolean;
  onUpgradeClick?: () => void;
  onCreateClick?: () => void;
  pending?: boolean;
  short?: boolean;
}) {
  if (atTemplateLimit) {
    return (
      <button type="button" onClick={onUpgradeClick} className={`${BUTTON_PRIMARY} ${PHONE_CONTROL}`}>
        Upgrade to Pro
      </button>
    );
  }
  if (!onCreateClick) return null;
  return (
    <button
      type="button"
      onClick={onCreateClick}
      disabled={pending}
      aria-label="New template"
      className={`${BUTTON_PRIMARY} ${PHONE_CONTROL}`}
    >
      <HomeIcon name="plus" />
      {/* One flex child, so the button's gap sits only after the icon. */}
      <span>
        New
        {short ? null : <span aria-hidden="true"> template</span>}
      </span>
    </button>
  );
}

/** Select mode's actions over the template list. */
export function NoTemplatesYet({ onCreate, disabled = false }: { onCreate?: () => void; disabled?: boolean }) {
  return (
    <TemplatesEmptyState
      line="No templates yet"
      description="A template is a reusable set of Categories for your Nodes."
      actionLabel={onCreate ? "New template" : undefined}
      actionDisabled={disabled}
      onAction={onCreate}
    />
  );
}

export function TemplateSelectBar({
  count,
  total,
  phone = false,
  rowBar = false,
  onSelectAll,
  allSelected = false,
  onDuplicateSelected,
  duplicateDisabled = false,
  duplicateDisabledReason,
  onShareSelected,
  onDeleteSelected,
  onExplain,
}: {
  count: number;
  /** How many rows All would pick (shared ones can't be). */
  total: number;
  phone?: boolean;
  /** The phone's second header row (select-mode-bar.tsx). */
  rowBar?: boolean;
  /** All flips every listed row on; None, shown when all are on, flips them off. */
  onSelectAll?: () => void;
  allSelected?: boolean;
  onDuplicateSelected?: () => void;
  duplicateDisabled?: boolean;
  /** Why Duplicate can't act now; a tap says it. */
  duplicateDisabledReason?: string;
  onShareSelected?: () => void;
  onDeleteSelected?: () => void;
  /** Says why something can't be done, where a finger can read it. */
  onExplain?: (reason: string) => void;
}) {
  return (
    <SelectModeBar
      testId="template-select-bar"
      label="Template actions"
      phone={phone}
      rowBar={rowBar}
      count={count}
      total={total}
      allSelected={allSelected}
      onToggleAll={onSelectAll}
      onExplain={onExplain}
      actions={[
        {
          key: "duplicate",
          label: "Duplicate",
          verb: "duplicate",
          icon: ACTION_ICONS.duplicate,
          can: duplicateDisabled ? duplicateDisabledReason ?? false : true,
          run: () => onDuplicateSelected?.(),
        },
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
  selectBar = null,
  headless = false,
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
  /** Select mode's actions (TemplateSelectBar), after Done. */
  selectBar?: ReactNode;
  /** A phone: New template and Select sit in the page's header rows, so the
   * card is the rows alone. */
  headless?: boolean;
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
  const doneToggle = <SelectToggle look="icon" testId="template-select-toggle" active onChange={() => onExitSelect?.()} />;
  const mainAction = (
    <TemplateMainAction
      atTemplateLimit={atTemplateLimit}
      onUpgradeClick={onUpgradeClick}
      onCreateClick={onCreateClick}
      pending={createPending}
      short={selectMode}
    />
  );
  return (
    <aside
      aria-label="Template list"
      className={`flex min-h-0 flex-col overflow-hidden ${headless ? "" : "p-2"} ${PAGE_CARD} ${className}`}
    >
      {/* Survey's list head (.hub-panel-head, KAL-907): one 28px line, 49px
          from the card's edge to the list's line under it. On a phone the
          Select bar wraps to a second line instead of scrolling sideways,
          so every action stays in reach; on a desk it stays one line. */}
      {headless ? null : <div
        className={`${LIST_CARD_HEAD} gap-1 ${phone ? "flex-wrap" : "overflow-x-auto whitespace-nowrap"}`}
        data-testid="template-list-head"
      >
        {/* Upgrade to Pro is too long to sit beside the Select actions. */}
        {selectMode && atTemplateLimit ? null : mainAction}
        <span aria-hidden="true" className="mr-auto" />
        {onStartSelect ? (
          selectMode ? (
            <>
              {/* Home's Select bar (select-mode-bar.tsx) behind Survey's
                  section-head toggle: Done stays where Select was, first in
                  the row, on a desk and a phone (Survey's TemplatesEditor). */}
              {doneToggle}
              {selectBar}
            </>
          ) : templates.length > 0 ? (
            // Nothing to pick: no Select at all, as Home's lists.
            <SelectToggle look="icon" testId="template-select-toggle" active={false} onChange={() => onStartSelect()} />
          ) : null
        ) : null}
      </div>}
      {/* Survey's side list: a line on top, full-width 50px rows each with a
          line under it, the picked one filled edge to edge. */}
      <div
        data-testid="template-list-rows"
        className={`${headless ? "" : `${LIST_CARD_LIST} -mb-2`} grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start overflow-y-auto`}
      >
        {templates.length === 0 ? (
          searching ? (
            <p className="px-4 py-3.5 text-[12px]" style={{ color: "var(--ink-muted)" }}>
              No templates match your search.
            </p>
          ) : (
            // A phone shows the list alone. Beside it, the pane on the right
            // says this, as Projects does, and the list stays quiet.
            headless ? (
              <NoTemplatesYet onCreate={atTemplateLimit ? undefined : onCreateClick} disabled={createPending} />
            ) : null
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
        // Survey's template row (KAL-907): a full-width row, 50px or as tall as its three lines, with a line
        // under it, the picked one filled edge to edge; the 13px/600 name on
        // top and the 14px swatches 3px under it, each line cut with "…".
        className={`${LIST_CARD_ROW} h-auto! min-h-[51px] py-1.5 relative ${showMenu ? (phone ? "pr-12" : "pr-9 pointer-coarse:pr-12") : ""} ${highlighted ? PICK_ON : PICK_OFF}`}
      >
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            {selectMode ? (
              <span className={`flex ${shared ? "opacity-40" : ""}`}>
                <SelectCheckbox checked={selected} />
              </span>
            ) : null}
            <span className={LIST_CARD_NAME}>
              {template.name}
            </span>
            {shared ? <SharedBadge /> : null}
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
      {showMenu ? (
        // On a mouse the ⋯ shows on the row under it, the open row and the
        // one with focus; a finger always sees it. It sits in the middle of
        // the 50px row.
        <MoreButton
          menuId={template.id}
          label={`More actions for ${template.name}`}
          open={menuOpen}
          onOpen={(event) => onOpenMenu?.(event)}
          className={`absolute right-1 top-1/2 -translate-y-1/2 focus-visible:opacity-100 ${
            menuOpen || active || phone ? "" : "pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"
          } transition-[color,opacity]`}
        />
      ) : null}
    </div>
  );
}
