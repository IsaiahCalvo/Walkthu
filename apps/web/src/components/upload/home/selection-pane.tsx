"use client";

import { useEffect, useRef } from "react";
import type { SelectAction } from "./select-mode-bar";
import { selectModeActionState } from "./document-selection";
import { HomeIcon } from "./home-icons";
import type { Walkthrough } from "./home-types";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";

/** Survey's order here; the bar over the list keeps its own. */
const PANE_ORDER = ["download", "move", "copy", "duplicate", "labels", "share", "delete"];

const ICON_BUTTON =
  "touch-hit relative inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)] phone:h-11 phone:w-11";

/**
 * The Preview pane while two or more documents are picked, Survey's
 * "N selected" pane (DocumentsLedger, KAL-932): how many, their first pages
 * stacked, their names, and what can be done to all of them, as menu rows. Beside the list on a
 * desktop only.
 */
export function SelectionPane({
  docs,
  actions: given,
  onClear,
  onExplain,
  onLeaveFocus,
}: {
  docs: readonly Walkthrough[];
  actions: SelectAction[];
  onClear: () => void;
  onExplain?: (reason: string) => void;
  /** The pane is going away with focus in it (an action ran, or the picks
   * were cleared): put focus back in the list, never on the page body. */
  onLeaveFocus?: () => void;
}) {
  const count = docs.length;
  const actions = PANE_ORDER.flatMap((key) => given.filter((action) => action.key === key));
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
      className="relative box-border flex h-full min-h-0 flex-col overflow-hidden p-[18px] phone:hidden"
    >
      <div className="flex flex-none items-center justify-between">
        <h2 className="text-[15px] font-bold" style={{ color: "var(--ink)" }}>{count} documents selected</h2>
        <button type="button" onClick={onClear} aria-label="Clear selection" data-tip="Clear selection" data-plain-states="" className={`home-icon-btn ${ICON_BUTTON}`}>
          <HomeIcon name="close" size={13} style={{ width: 13, height: 13 }} />
        </button>
      </div>
      <div aria-hidden="true" data-testid="selection-pane-stack" className="relative mr-5 mt-6 h-[220px] min-h-0 flex-[0_1_auto]">
        {docs.slice(0, 3).reverse().map((doc, index, shown) => {
          const back = shown.length - 1 - index;
          return (
            <div
              key={doc.id}
              className="absolute inset-0 overflow-hidden rounded-[4px] border border-[var(--rule)] bg-[var(--paper-deep)] shadow-[var(--drag-lift-shadow)]"
              style={{ transform: `translate(${back * 10}px, ${back * -10}px)` }}
            >
              <WalkthroughThumbnail walkthroughId={doc.id} thumbnail={doc.thumbnail} variant="fill" />
            </div>
          );
        })}
      </div>
      <ul className="mt-[18px] grid flex-none gap-1 text-[12px]" style={{ color: "var(--ink)" }}>
        {docs.slice(0, 4).map((doc) => (
          <li key={doc.id} className="truncate">{doc.name}</li>
        ))}
        {count > 4 ? <li style={{ color: "var(--ink-muted)" }}>and {count - 4} more</li> : null}
      </ul>
      <div className="min-h-0 flex-1" />
      <div role="group" aria-label="Selection actions" className="-mx-1.5 mt-3.5 grid flex-none gap-0.5">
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
              data-tip-side="above"
              onClick={(event) => {
                if (state.enabled) action.run(event.currentTarget);
                else if (state.reason) onExplain?.(state.reason);
              }}
              className="menu-row flex h-8 w-full cursor-pointer items-center rounded-[4px] aria-disabled:cursor-not-allowed text-left text-[13px] [&_svg]:h-[15px] [&_svg]:w-[15px] pointer-coarse:min-h-11"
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
