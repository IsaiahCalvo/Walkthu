"use client";

import { useRef, useState, type ReactNode } from "react";
import { buttonClass } from "./home-control-classes";
import { selectAllCheckState, selectAllState, selectModeActionState } from "./document-selection";
import { HomeRowMenu, menuAtButton, type RowMenuAt } from "./home-row-menu";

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
  /** The verb in "Select something to …". */
  verb: string;
  icon: ReactNode;
  danger?: boolean;
  /** True (default), false, or the reason in words why these picks can't. */
  can?: boolean | string | null;
  run: () => void;
  testId?: string;
};

const ICON_BUTTON =
  "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] [&_svg]:h-4 [&_svg]:w-4 pointer-coarse:h-11 pointer-coarse:w-11";
const PHONE_ICON_BUTTON = "h-11 w-11 [&_svg]:!h-[18px] [&_svg]:!w-[18px]";

/** On a phone this many actions show; the rest fold into More, so the bar
 * never scrolls sideways (Survey's "⋯ More actions"). */
export const PHONE_INLINE_ACTIONS = 2;

/** Which actions show and which fold into More. The red one stays out on a
 * phone only if it fits; desktop shows every one. */
export function splitBarActions<T>(actions: readonly T[], phone: boolean): { inline: T[]; more: T[] } {
  if (!phone || actions.length <= PHONE_INLINE_ACTIONS + 1) return { inline: [...actions], more: [] };
  return { inline: actions.slice(0, PHONE_INLINE_ACTIONS), more: actions.slice(PHONE_INLINE_ACTIONS) };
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
}) {
  const all = selectAllState(total, allSelected);
  const { inline, more } = splitBarActions(actions, phone);
  const [moreAt, setMoreAt] = useState<RowMenuAt | null>(null);
  const touch = useRef(false);
  return (
    <div
      role="toolbar"
      aria-label={label}
      data-testid="select-mode-bar"
      className={`flex min-w-0 items-center gap-0.5 ${phone ? "flex-wrap" : ""}`}
    >
      {/* How many are picked: shown on a phone, read out everywhere. */}
      <span
        aria-live="polite"
        data-testid="select-count"
        className={phone ? "mr-1 whitespace-nowrap text-[13px] tabular-nums text-[var(--ink-soft)]" : "sr-only"}
      >
        {selectedCountLabel(count)}
      </span>
      {onToggleAll ? (
        <button
          type="button"
          data-testid="select-all-toggle"
          data-home-control="all"
          aria-label={allSelected ? "Select none" : "Select all"}
          aria-disabled={all.enabled ? undefined : true}
          data-tip={all.tooltip}
          data-tip-side="below"
          onClick={() => { if (all.enabled) onToggleAll(); }}
          className={`${buttonClass("word")} ${phone ? "min-h-11 px-3 text-[13px]" : ""}`}
        >
          {allSelected ? "None" : "All"}
        </button>
      ) : null}
      {inline.map((action) => {
        const state = selectModeActionState(action.verb, action.label, { count, can: action.can });
        const ink = !state.enabled
          ? "text-[var(--disabled-ink)]"
          : action.danger
            ? "text-[var(--danger-text)]"
            : "text-[var(--ink-soft)] hover:text-[var(--ink)]";
        return (
          <button
            key={action.key}
            type="button"
            data-testid={action.testId ?? `select-action-${action.key}`}
            data-select-action={action.key}
            data-home-control={action.key}
            aria-label={action.label}
            aria-disabled={state.enabled ? undefined : true}
            data-tip={state.tooltip}
            data-tip-side="below"
            data-danger={action.danger ? "true" : undefined}
            onClick={() => {
              if (state.enabled) action.run();
              else if (state.reason) onExplain?.(state.reason);
            }}
            className={`${ICON_BUTTON} ${phone ? PHONE_ICON_BUTTON : ""} ${ink}`}
          >
            {action.icon}
          </button>
        );
      })}
      {more.length ? (
        <>
          <button
            type="button"
            data-testid="select-action-more"
            aria-label="More actions"
            aria-haspopup="menu"
            aria-expanded={moreAt !== null}
            data-tip="More actions"
            data-tip-side="below"
            onPointerDown={(event) => { touch.current = event.pointerType === "touch"; }}
            onClick={(event) => {
              const button = event.currentTarget;
              setMoreAt((open) => (open ? null : menuAtButton(button, touch.current || phone)));
            }}
            className={`${ICON_BUTTON} ${phone ? PHONE_ICON_BUTTON : ""} text-[var(--ink-soft)] hover:text-[var(--ink)]`}
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor">
              <circle cx="3.5" cy="8" r="1.4" />
              <circle cx="8" cy="8" r="1.4" />
              <circle cx="12.5" cy="8" r="1.4" />
            </svg>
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
            onPick={(key) => more.find((action) => action.key === key)?.run()}
          />
        </>
      ) : null}
    </div>
  );
}

/** Select, and Done in its place while Select mode is on. */
export function SelectToggle({
  active,
  onChange,
  disabled = false,
  testId = "select-mode-toggle",
}: {
  active: boolean;
  onChange: (next: boolean) => void;
  /** Nothing to pick: Select is off and says so. Done always works. */
  disabled?: boolean;
  testId?: string;
}) {
  const off = disabled && !active;
  return (
    <button
      type="button"
      data-testid={testId}
      data-home-control="select"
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

/** Survey's row check (KAL-851): a 14px box, a 1.4px edge, 3px corners, a
 * short bar when picked, and a dash in a header box when some are. */
export function SelectCheckbox({ checked, mixed = false }: { checked: boolean; mixed?: boolean }) {
  const on = checked || mixed;
  return (
    <span
      data-testid="walkthrough-card-checkbox"
      data-checked={checked ? "true" : mixed ? "mixed" : "false"}
      aria-hidden="true"
      className="inline-flex h-[14px] w-[14px] items-center justify-center rounded-[3px] border-[1.4px]"
      style={{
        borderColor: on ? "var(--accent)" : "var(--edge)",
        background: on ? "var(--accent)" : "var(--paper)",
      }}
    >
      {on ? (
        <span className={`block h-[1.6px] rounded-[1px] ${mixed && !checked ? "w-1.5" : "w-2"}`} style={{ background: "var(--on-accent)" }} />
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
      className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] pointer-coarse:h-11 pointer-coarse:w-11"
    >
      <SelectCheckbox checked={state === "true"} mixed={state === "mixed"} />
    </button>
  );
}

// Survey's select-row glyphs (Icons.jsx: duplicate, moveTo, copy, share,
// trash), Lucide shapes at the house 1.5 stroke.
const GLYPH = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const SELECT_ICONS = {
  duplicate: (
    <svg {...GLYPH}>
      <path d="M15 12v6M12 15h6" />
      <rect width="14" height="14" x="8" y="8" rx="1.56" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  ),
  move: (
    <svg {...GLYPH}>
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" strokeDasharray="1.5 3" />
      <rect width="14" height="14" x="8" y="8" rx="1.56" />
      <path d="M11.5 15h6.5M15.5 12l3 3-3 3" />
    </svg>
  ),
  copy: (
    <svg {...GLYPH}>
      <rect width="14" height="14" x="8" y="8" rx="1.56" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  ),
  share: (
    <svg {...GLYPH}>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="M8.6 13.5 15.4 17.5M15.4 6.5 8.6 10.5" />
    </svg>
  ),
  delete: (
    <svg {...GLYPH}>
      <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6" />
    </svg>
  ),
  /** Out of a project: a folder with a minus. */
  remove: (
    <svg {...GLYPH}>
      <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.5L10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Z" />
      <path d="M9 13h6" />
    </svg>
  ),
  /** Back out of Archive: an arrow turning back. */
  restore: (
    <svg {...GLYPH}>
      <path d="M3 7v6h6" />
      <path d="M21 17a9 9 0 0 0-15-6.7L3 13" />
    </svg>
  ),
  rename: (
    <svg {...GLYPH}>
      <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    </svg>
  ),
};
