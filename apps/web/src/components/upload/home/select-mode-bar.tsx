"use client";

import { useRef, useState, type ReactNode } from "react";
import { buttonClass } from "./home-control-classes";
import { selectAllCheckState, selectAllState, selectModeActionState } from "./document-selection";
import { HomeRowMenu, menuAtButton, type RowMenuAt } from "./home-row-menu";
import { ACTION_ICONS, MoreDots } from "@/components/ui/action-icons";
import { HomeIcon } from "./home-icons";
import { useSelectLoadout } from "./use-select-loadout";

/**
 * Home's Select mode, one control set for Documents, Projects and Archive,
 * copied from Survey's SelectModeButtons (KAL-932):
 *
 *   [All] [Duplicate] [Move] [Copy] [Share] [Delete] ... then Done
 *
 * Each action is a 28px icon button (44px on a phone) whose words are its
 * name and tooltip. With nothing picked every action is off and its tooltip
 * says what is missing; an action the picks can't take says why, and on a
 * tap (a phone has no hover) the reason shows as a toast through `onExplain`.
 * "All" is a word and reads "None" once everything is picked.
 */
export type SelectAction = {
  key: string;
  label: string;
  /** The bar's own shorter name, where the menus say more ("Move" on the
   * bar, "Move to project…" in the pane), as Survey's. */
  barLabel?: string;
  /** The verb in "Select something to …". */
  verb: string;
  icon: ReactNode;
  danger?: boolean;
  /** True (default), false, or the reason in words why these picks can't. */
  can?: boolean | string | null;
  /** `trigger`: the control pressed, for an action that opens a popover there. */
  run: (trigger?: HTMLElement) => void;
  testId?: string;
  /** Survey keeps it in the bar's More menu, never on the bar itself
   * (Download, Add labels…). */
  more?: boolean;
};

const ICON_BUTTON =
  "home-count-btn inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] [&_svg]:h-4 [&_svg]:w-4 relative pointer-coarse:after:absolute pointer-coarse:after:-inset-y-2 pointer-coarse:after:-inset-x-0.5 pointer-coarse:after:content-['']";
const PHONE_ICON_BUTTON = "h-11 w-11 [&_svg]:!h-[18px] [&_svg]:!w-[18px]";
/** The phone bar's buttons: Survey's 36px boxes with an 18px glyph and a
 * see-through pad to 44px (hub.css .section-icon-btn.is-phone). */
const ROW_BAR_BUTTON =
  "home-count-btn relative inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[6px] [&_svg]:h-[18px] [&_svg]:w-[18px] after:absolute after:-inset-1 after:content-[''] aria-disabled:cursor-not-allowed";

/** The desktop ⋯ is Survey's .hub-icon-btn: a quiet 24px box, a 14px glyph. */
const MORE_BUTTON =
  "home-icon-btn inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] pointer-coarse:h-11 pointer-coarse:w-11 [&_svg]:h-[14px] [&_svg]:w-[14px]";

/** On a phone this many actions show; the rest fold into More, so the bar
 * never scrolls sideways (Survey's "⋯ More actions"). */
export const PHONE_INLINE_ACTIONS = 2;

/** Which actions show and which fold into More. The red one stays out on a
 * phone only if it fits; desktop shows every one. */
export function splitBarActions<T>(actions: readonly T[], phone: boolean): { inline: T[]; more: T[] } {
  const inMore = (action: T) => typeof action === "object" && action !== null && (action as { more?: boolean }).more === true;
  const bar = actions.filter((action) => !inMore(action));
  const kept = actions.filter(inMore);
  if (!phone || bar.length <= PHONE_INLINE_ACTIONS + 1) return { inline: bar, more: kept };
  return { inline: bar.slice(0, PHONE_INLINE_ACTIONS), more: [...bar.slice(PHONE_INLINE_ACTIONS), ...kept] };
}

/** "3 selected", or what to do when nothing is. */
export function selectedCountLabel(count: number): string {
  return count ? `${count} selected` : "None selected";
}

export function SelectModeBar({
  count,
  total,
  allSelected,
  onToggleAll,
  actions,
  phone = false,
  onExplain,
  label = "Selection actions",
  testId = "select-mode-bar",
  rowBar = false,
  section = false,
}: {
  count: number;
  total: number;
  allSelected: boolean;
  onToggleAll?: () => void;
  actions: SelectAction[];
  phone?: boolean;
  /** Shows a reason in words, for a tap on an action that can't run. */
  onExplain?: (reason: string) => void;
  label?: string;
  /** Two bars on one screen (Templates: the list's and the Categories') need two ids. */
  testId?: string;
  /** Survey's phone Documents bar (hub.css .documents-select-actions,
   * KAL-907 round 5): it takes the header's second row whole and scrolls
   * sideways, every action shown (36px boxes 10px apart, a 44px pad each),
   * the count up in the first row. */
  rowBar?: boolean;
  /** In a card's own head, beside its icon toggle (Survey's
   * .hub-section-actions): every button 2px apart. */
  section?: boolean;
}) {
  const all = selectAllState(total, allSelected);
  const { inline, more } = rowBar ? splitBarActions(actions, false) : splitBarActions(actions, phone);
  const iconButton = rowBar ? ROW_BAR_BUTTON : `${ICON_BUTTON} ${phone ? PHONE_ICON_BUTTON : ""}`;
  const [moreAt, setMoreAt] = useState<RowMenuAt | null>(null);
  const touch = useRef(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  return (
    <div
      role="toolbar"
      aria-label={label}
      data-testid={testId}
      // The phone's bar pulls its 44px into the row, so the list under it
      // stays put when Select mode starts.
      // Survey's .documents-select-actions: 4px between the word and glyphs.
      className={rowBar
        ? "-my-2 flex h-11 min-w-0 flex-1 items-center gap-2.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none]"
        : `flex min-w-0 items-center ${phone ? "flex-wrap gap-1" : section ? "gap-0.5" : "ml-2 gap-1"}`}
    >
      {/* How many are picked: shown on a phone, read out everywhere. */}
      <span
        aria-live="polite"
        data-testid="select-count"
        className={phone && !rowBar ? "mr-1 whitespace-nowrap text-[13px] tabular-nums text-[var(--ink-soft)]" : "sr-only"}
      >
        {selectedCountLabel(count)}
      </span>
      {onToggleAll ? (
        <button
          type="button"
          data-testid="select-all-toggle"
          data-section-action="all"
          aria-label={allSelected ? "Select none" : "Select all"}
          aria-disabled={all.enabled ? undefined : true}
          data-tip={all.tooltip}
          data-tip-side="below"
          onClick={() => { if (all.enabled) onToggleAll(); }}
          data-plain-states=""
          // Survey's select-mode word (SectionIconButton word): 13px/500 in a
          // 28px box, 0 4px, the same 108% / 92% as the glyphs.
          className={`home-count-btn inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[6px] font-medium leading-none text-[var(--ink-soft)] hover:text-[var(--ink)] aria-disabled:cursor-not-allowed aria-disabled:text-[var(--disabled-ink)] ${rowBar
            // On a phone, 15px in a 36px box, 0 6px, with a pad to 44px.
            ? "relative h-9 min-w-9 px-1.5 text-[15px] after:absolute after:-inset-1 after:content-['']"
            : `h-7 min-w-7 text-[13px] ${phone ? "min-h-11 px-3" : "px-1"}`}`}
        >
          <span className="home-count-btn__word">{allSelected ? "None" : "All"}</span>
        </button>
      ) : null}
      {inline.map((action) => {
        const name = action.barLabel ?? action.label;
        const state = selectModeActionState(action.verb, name, { count, can: action.can });
        const ink = !state.enabled
          ? "text-[var(--disabled-ink)]"
          : action.danger
            ? "text-[var(--destructive)]"
            : "text-[var(--ink-soft)] hover:text-[var(--ink)]";
        return (
          <button
            key={action.key}
            type="button"
            data-testid={action.testId ?? `select-action-${action.key}`}
            data-select-action={action.key}
            data-section-action={action.key}
            aria-label={name}
            aria-disabled={state.enabled ? undefined : true}
            data-tip={state.tooltip}
            data-tip-side="below"
            data-danger={action.danger ? "true" : undefined}
            data-plain-states=""
            onClick={(event) => {
              if (state.enabled) action.run(event.currentTarget);
              else if (state.reason) onExplain?.(state.reason);
            }}
            className={`${iconButton} ${ink}`}
          >
            {action.icon}
          </button>
        );
      })}
      {/* Survey's ⋯: it comes with the first pick, never before. */}
      {more.length && (count > 0 || moreAt || (phone && !rowBar)) ? (
        <>
          <button
            ref={moreRef}
            type="button"
            data-testid="select-action-more"
            data-section-action="more"
            data-plain-states=""
            aria-label="More actions"
            aria-disabled={count > 0 ? undefined : true}
            aria-haspopup="menu"
            aria-expanded={moreAt !== null}
            data-tip="More actions"
            data-tip-side="below"
            onPointerDown={(event) => { touch.current = event.pointerType === "touch"; }}
            onClick={(event) => {
              if (!(count > 0)) return;
              const button = event.currentTarget;
              setMoreAt((open) => (open ? null : menuAtButton(button, touch.current || phone)));
            }}
            className={`${phone ? iconButton : MORE_BUTTON} ${count > 0 ? "hover:text-[var(--ink)]" : "text-[var(--disabled-ink)]"} ${phone && count > 0 ? "text-[var(--ink-soft)]" : ""}`}
          >
            <MoreDots />
          </button>
          <HomeRowMenu
            at={moreAt}
            label="More actions"
            items={more.map((action) => {
              const state = selectModeActionState(action.verb, action.label, { count, can: action.can });
              return {
                key: action.key,
                label: action.label,
                icon: action.icon,
                danger: action.danger,
                reason: state.enabled ? null : state.tooltip,
              };
            })}
            onClose={() => setMoreAt(null)}
            onExplain={onExplain}
            onPick={(key) => more.find((action) => action.key === key)?.run(moreRef.current ?? undefined)}
          />
        </>
      ) : null}
    </div>
  );
}

/** A section head's icon button (Survey's SectionIconButton): 28px, 44px
 * for a finger, a 16px glyph (18px on a phone) that grows under the mouse with
 * no plate behind it. Goes with data-plain-states. */
export const SECTION_ICON_BUTTON =
  "home-count-btn inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-soft)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--ink)] [&_svg]:h-4 [&_svg]:w-4 pointer-coarse:h-11 pointer-coarse:min-h-[44px] pointer-coarse:w-11 phone:h-11 phone:min-h-[44px] phone:w-11 phone:[&_svg]:h-[18px] phone:[&_svg]:w-[18px] aria-disabled:cursor-not-allowed aria-disabled:text-[var(--disabled-ink)]";

/** The count row's Select (Survey's .mobile-header-select-button on the
 * count row, hub.css): a 24px box centred on the count's line with Survey's
 * 16px glyph in --text-2, which brightens and grows to 108% under the mouse
 * (92% on a press), never a plate. A finger gets 44px round it without
 * moving the row. */
const COUNT_SELECT_BUTTON =
  "home-count-btn relative inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-soft)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--ink)] aria-disabled:cursor-not-allowed aria-disabled:text-[var(--disabled-ink)] [&>svg]:h-4 [&>svg]:w-4 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 phone:after:inset-0! phone:min-h-[44px] phone:min-w-[44px] phone:[&>svg]:h-[18px] phone:[&>svg]:w-[18px]";

/** Select, and Done in its place while Select mode is on. `look="icon"` is
 * Survey's section-head toggle (Templates, its Categories): listChecks, and
 * editListDone while on. */
export function SelectToggle({
  active,
  onChange,
  disabled = false,
  testId = "select-mode-toggle",
  look = "word",
}: {
  active: boolean;
  onChange: (next: boolean) => void;
  /** Nothing to pick: Select is off and says so. Done always works. */
  disabled?: boolean;
  testId?: string;
  look?: "word" | "icon" | "document" | "count";
}) {
  const off = disabled && !active;
  const toggleRef = useRef<HTMLButtonElement>(null);
  useSelectLoadout(toggleRef);
  if (look !== "word") {
    const word = active ? "Done" : "Select";
    return (
      <button
        type="button"
        data-testid={testId}
        ref={toggleRef}
        data-section-action="select"
        data-morph-icon={active ? "editListDone" : "listChecks"}
        aria-label={word}
        aria-pressed={active}
        aria-disabled={off || undefined}
        data-tip={off ? "Nothing to select" : word}
        data-tip-side="below"
        onClick={() => { if (!off) onChange(!active); }}
        data-plain-states=""
        className={look === "count" ? COUNT_SELECT_BUTTON : SECTION_ICON_BUTTON}
      >
        {(look === "document" || look === "count") && <span className="sr-only">{word}</span>}
        {active ? ACTION_ICONS.done : ACTION_ICONS.select}
      </button>
    );
  }
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={active}
      aria-disabled={off || undefined}
      data-tip={off ? "Nothing to select" : undefined}
      onClick={() => { if (!off) onChange(!active); }}
      className={buttonClass("ghost")}
    >
      {active ? "Done" : "Select"}
    </button>
  );
}

/** Survey's row check (KAL-851, hub.css .documents-row-check): a 14px box,
 * a 1.4px edge in --border-strong with no fill, which turns --text-2 under
 * the mouse (its row or button is a `group`); picked, the box fills with the
 * accent and shows Survey's 10px check; a header box with some picked shows
 * the 8px dash. A phone's box is 18px, its check 11px, as Survey's. */
export function SelectCheckbox({ checked, mixed = false }: { checked: boolean; mixed?: boolean }) {
  const on = checked || mixed;
  return (
    <span
      data-testid="walkthrough-card-checkbox"
      data-checked={checked ? "true" : mixed ? "mixed" : "false"}
      aria-hidden="true"
      className={`inline-grid h-[14px] w-[14px] shrink-0 place-items-center phone:h-[18px] phone:w-[18px] phone:[&>svg]:h-[11px]! phone:[&>svg]:w-[11px]! rounded-[var(--radius-check,3px)] border-[1.4px] transition-[background-color,border-color] duration-[var(--motion-state)] ease-[var(--ease-state)] ${
        on
          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
          : "border-[var(--border-strong)] bg-transparent [@media(hover:hover)_and_(pointer:fine)]:group-hover:border-[var(--text-2)]"
      }`}
    >
      {checked ? (
        <HomeIcon name="check" size={10} />
      ) : mixed ? (
        <span className="block h-[1.6px] w-2 rounded-[1px] bg-current" />
      ) : null}
    </span>
  );
}

/** The column head's box: picks every shown row, or none. */
export function SelectAllBox({
  count,
  total,
  onToggleAll,
}: {
  count: number;
  total: number;
  onToggleAll: () => void;
}) {
  const state = selectAllCheckState(count, total);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state}
      aria-label={state === "true" ? "Select none" : "Select all"}
      data-testid="select-all-box"
      data-plain-states=""
      disabled={total === 0}
      onClick={onToggleAll}
      className="group inline-flex h-7 w-7 items-center justify-center rounded-[6px] pointer-coarse:h-11 pointer-coarse:w-11"
    >
      <SelectCheckbox checked={state === "true"} mixed={state === "mixed"} />
    </button>
  );
}

// One icon set for every action (components/ui/action-icons.tsx); kept here
// under its old name so Home's imports read as before.
export const SELECT_ICONS = ACTION_ICONS;
