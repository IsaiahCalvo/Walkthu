"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { SIDE_PANEL_CLOSE, SIDE_PANEL_HEAD, SIDE_PANEL_TITLE } from "./side-rail-look";
import "./survey-panels.css";

/**
 * The head of an open side panel, as Survey's: its name with the panel's own
 * small actions beside it, and a close button at the far end.
 */
export function SidePanelHead({
  title,
  onClose,
  closeLabel,
  actionsRef,
}: {
  title: string;
  onClose: () => void;
  closeLabel: string;
  /** Where a panel's `SidePanelActions` land. */
  actionsRef?: (element: HTMLDivElement | null) => void;
}) {
  return (
    <div className={`survey-panel survey-panel-head relative ${SIDE_PANEL_HEAD}`}>
      <div className="survey-panel-head__title flex min-w-0 items-center gap-1.5">
        <h2 className={SIDE_PANEL_TITLE}>{title}</h2>
        {actionsRef ? <div ref={actionsRef} className="survey-panel-head__actions flex min-w-0 items-center gap-0.5" /> : null}
      </div>
      <button type="button" onClick={onClose} aria-label={closeLabel} className={SIDE_PANEL_CLOSE}>
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

// undefined: no rail around the panel (a test, say), so actions stay inline.
// null: the panel is not the open one, so its actions show nowhere.
const SidePanelActionsTarget = createContext<HTMLElement | null | undefined>(undefined);

export const SidePanelActionsProvider = SidePanelActionsTarget.Provider;

/** Where a panel that draws its own head actions puts them (Survey's panels). */
export const useSidePanelActionsHost = () => useContext(SidePanelActionsTarget) ?? null;

/** A panel's own actions, carried up into the open panel's head. */
export function SidePanelActions({ children }: { children: ReactNode }) {
  const target = useContext(SidePanelActionsTarget);
  if (target === undefined) return <div className="flex items-center justify-end gap-1 px-3 pt-2">{children}</div>;
  if (target === null) return null;
  return createPortal(children, target);
}

/** A small text button in a panel head, such as Edit. */
export const SIDE_HEAD_BUTTON =
  "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-[6px] px-1.5 text-[12px] font-medium text-[var(--ink-soft)] [&_svg]:h-3 [&_svg]:w-3";
