"use client";

import { useEffect, useRef } from "react";
import { LABEL } from "./home-control-classes";
import type { SelectAction } from "./select-mode-bar";
import { selectModeActionState } from "./document-selection";

const ICON_BUTTON =
  "inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)] pointer-coarse:h-11 pointer-coarse:w-11";

/**
 * The Preview pane while two or more documents are picked, Survey's
 * "N selected" pane (DocumentsLedger, KAL-932): how many, their names, and
 * what can be done to all of them, as menu rows. Beside the list on a
 * desktop only.
 */
export function SelectionPane({
  names,
  actions,
  onClear,
  onExplain,
  onLeaveFocus,
}: {
  names: string[];
  actions: SelectAction[];
  onClear: () => void;
  onExplain?: (reason: string) => void;
  /** The pane is going away with focus in it (an action ran, or the picks
   * were cleared): put focus back in the list, never on the page body. */
  onLeaveFocus?: () => void;
}) {
  const count = names.length;
  const focusInside = useRef(false);
  const onLeaveFocusRef = useRef(onLeaveFocus);
  useEffect(() => {
    onLeaveFocusRef.current = onLeaveFocus;
  }, [onLeaveFocus]);
  useEffect(() => () => {
    if (!focusInside.current) return;
    // After the pane's own nodes are gone, so focus has nowhere else to be.
    queueMicrotask(() => {
      const active = document.activeElement;
      if (!active || active === document.body || !active.isConnected) onLeaveFocusRef.current?.();
    });
  }, []);
  return (
    <aside
      onFocus={() => {
        focusInside.current = true;
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) focusInside.current = false;
      }}
      aria-label={`${count} documents selected`}
      data-testid="selection-pane"
      data-home-pane=""
      className="relative box-border flex h-full min-h-0 flex-col overflow-hidden border-l p-[18px] phone:hidden"
      style={{ borderColor: "var(--rule)" }}
    >
      <div className="flex flex-none items-center justify-between">
        <span className={LABEL}>Selection</span>
        <button type="button" onClick={onClear} aria-label="Clear selection" data-plain-states="" className={ICON_BUTTON}>
          <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
      <h2 className="mt-2.5 flex-none text-[15px] font-bold" style={{ color: "var(--ink)" }}>
        {count} documents selected
      </h2>
      <ul className="mt-3 flex-none space-y-1 text-[12px]" style={{ color: "var(--ink-soft)" }}>
        {names.slice(0, 4).map((name, index) => (
          <li key={`${index}-${name}`} className="truncate">{name}</li>
        ))}
        {count > 4 ? <li style={{ color: "var(--ink-muted)" }}>and {count - 4} more</li> : null}
      </ul>
      <div className="min-h-0 flex-1" />
      <div role="group" aria-label="Selection actions" className="flex flex-none flex-col gap-0.5 border-t pt-2" style={{ borderColor: "var(--rule)" }}>
        {actions.map((action) => {
          const state = selectModeActionState(action.verb, action.label, { count, can: action.can });
          const ink = !state.enabled ? "var(--disabled-ink)" : action.danger ? "var(--danger-text)" : "var(--ink)";
          return (
            <button
              key={action.key}
              type="button"
              data-pane-action={action.key}
              aria-disabled={state.enabled ? undefined : true}
              data-tip={state.enabled ? undefined : state.tooltip}
              data-tip-side="left"
              onClick={(event) => {
                if (state.enabled) action.run(event.currentTarget);
                else if (state.reason) onExplain?.(state.reason);
              }}
              className="menu-row flex h-8 w-full items-center rounded-[6px] text-left text-[13px] [&_svg]:h-[15px] [&_svg]:w-[15px] pointer-coarse:min-h-11"
              style={{ color: ink }}
            >
              <span className="inline-flex shrink-0" style={{ color: state.enabled && !action.danger ? "var(--ink-muted)" : ink }}>
                {action.icon}
              </span>
              {action.label}
            </button>
          );
        })}
      </div>
    </aside>
  );
}
