"use client";

import { cloneElement, useCallback, useRef, type ReactElement, type ReactNode } from "react";
import { MediaIcon } from "./popup-icon-row";
import { SidePanelHead } from "../side-panel-head";
import { PANEL_EXIT_MS, useExitPresence } from "../use-exit-presence";
import { railHoldsOpenWidth, useRailEdgeGlide } from "../use-rail-edge-glide";
import { usePhoneSheetEscape } from "../use-phone-sheet-escape";
import { phoneDockSelector } from "../phone-dock-store";
import { usePhoneWidth } from "../use-phone-width";
import { useBackLayer } from "@/lib/back-layer";
import {
  SIDE_OPEN_WIDTH,
  SIDE_STRIP_BUTTON,
  SIDE_STRIP_SHORT_SCREEN,
  SIDE_STRIP_TABS,
  SIDE_STRIP_WIDTH,
} from "../side-rail-look";
import { PHONE_RAIL_WIDTH } from "../phone-rail-look";

export const RAIL_OPEN_WIDTH = `${SIDE_OPEN_WIDTH}px`;
export const RAIL_CLOSED_WIDTH = `${SIDE_STRIP_WIDTH}px`;
/**
 * The open rail stops at the left tool strip, so the strip never covers the
 * start of the panel's lines on a narrow screen (#1096): 48px on a desk, the
 * phone strip's 44px on a phone.
 */
export const RAIL_MAX_WIDTH_DESK = `calc(100vw - ${SIDE_STRIP_WIDTH}px)`;
export const RAIL_MAX_WIDTH_PHONE = `calc(100vw - ${PHONE_RAIL_WIDTH}px)`;

const RAIL_ACCENT = "var(--accent)";

export type WorkspaceTab = "notes" | "media" | "audio" | "actions";

type WorkspaceIconName =
  | "notes"
  | "media"
  | "audio"
  | "actions";

const TABS: Array<{ id: WorkspaceTab; label: string; icon: WorkspaceIconName }> = [
  { id: "notes", label: "Notes", icon: "notes" },
  { id: "media", label: "Media", icon: "media" },
  { id: "audio", label: "Audio", icon: "audio" },
  { id: "actions", label: "Summary", icon: "actions" },
];

export function WorkspaceIcon({
  name,
  size = 16,
  color = "currentColor",
}: {
  name: WorkspaceIconName;
  size?: number;
  color?: string;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    xmlns: "http://www.w3.org/2000/svg",
    "aria-hidden": true,
  };

  switch (name) {
    case "notes":
      return (
        <svg {...common}>
          <path
            d="M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2Z"
            stroke={color}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M14 3v5h5M8 13h8M8 17h6" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "audio":
      return (
        <svg {...common}>
          <path d="M4 13v-2M8 17V7M12 20V4M16 17V7M20 13v-2" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case "media":
      return <MediaIcon size={size} color={color} />;
    case "actions":
      // Summary: lines of text with a spark, for the summary written from
      // the recording. The suite's one Summary glyph (SUITE-RULES).
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 7h8M4 12h16M4 17h11" />
            <path d="M18 2.8l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z" />
          </g>
        </svg>
      );
  }
}

export function GlobalWorkspaceRail({
  open,
  activeTab,
  onOpenChange,
  onSelectTab,
  railControls,
  phoneDockShown = false,
  walkthroughId,
  children,
}: {
  open: boolean;
  /** This rail's walk: its Escape looks in that walk's dock for the opener. */
  walkthroughId?: string;
  /** A phone dock is on screen: its right button opens this rail. */
  phoneDockShown?: boolean;
  activeTab: WorkspaceTab;
  onOpenChange: (open: boolean) => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  railControls?: ReactElement<{ railOpen?: boolean }> | null;
  children: ReactNode;
}) {
  const activeLabel = TABS.find((tab) => tab.id === activeTab)?.label ?? "";
  // The open tab's body stays drawn (and inert) while the panel closes, so
  // the rail folds shut over it instead of cutting to an empty frame. The
  // phone toggle stays under the rail while the rail slides in over it.
  const [bodyShown, leaving] = useExitPresence(open, PANEL_EXIT_MS);
  const [toggleShown] = useExitPresence(!open, PANEL_EXIT_MS);
  // The width never animates: it changes at once (closing, once the fold
  // ends) and the rail's left edge glides on a clip (use-rail-edge-glide).
  const asideRef = useRef<HTMLElement | null>(null);
  useRailEdgeGlide(asideRef, open, leaving, "left", SIDE_OPEN_WIDTH - SIDE_STRIP_WIDTH);
  const closeSheet = useCallback(() => onOpenChange(false), [onOpenChange]);
  usePhoneSheetEscape({
    open,
    sheetRef: asideRef,
    onClose: closeSheet,
    reopenTestId: "phone-right-rail-toggle",
    reopenWithin: walkthroughId ? phoneDockSelector(walkthroughId) : undefined,
  });
  // On a phone the open rail covers the page: back closes it first.
  const isPhone = usePhoneWidth();
  useBackLayer(isPhone && open, closeSheet);
  const wide = railHoldsOpenWidth(open, leaving);
  return (
    <>
      {toggleShown && !phoneDockShown ? (
        <button
          type="button"
          data-testid="phone-right-rail-toggle"
          aria-label="Open notes and workspace"
          onClick={() => onOpenChange(true)}
          className="pointer-events-auto absolute right-2 top-2 z-[65] hidden h-11 w-11 items-center justify-center rounded-[8px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] text-[var(--text-secondary)] shadow-[var(--shadow-float)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] phone:inline-flex"
        >
          <WorkspaceIcon name="notes" size={20} color="currentColor" />
        </button>
      ) : null}
      <aside
        ref={asideRef}
        data-testid="global-workspace-panel"
        data-open={open}
        // Phone: the rail slides in from the right and back out (globals.css,
        // [data-phone-rail]); it hides only once it is off screen.
        data-phone-rail="right"
        data-leaving={leaving ? "" : undefined}
        // Survey's right rail: the strip of icons stays on the right edge and
        // the open panel sits to its left. On a phone (lib/phone-layout.ts) the closed strip
        // hides behind the floating toggle so the plan gets full width (#372).
        className={`pointer-events-auto absolute inset-y-0 right-0 z-[80] flex flex-row-reverse overflow-visible bg-[var(--bg-chrome)] text-[var(--text-primary)] shadow-[-8px_0_24px_rgba(0,0,0,0.25)] ${
          open || leaving ? "" : "phone:hidden"
        }`}
        // A screen as narrow as the open rail keeps the left tool strip in
        // view: the rail stops at its edge instead of sliding under it.
        style={{
          width: wide ? RAIL_OPEN_WIDTH : RAIL_CLOSED_WIDTH,
          maxWidth: isPhone ? RAIL_MAX_WIDTH_PHONE : RAIL_MAX_WIDTH_DESK,
        }}
      >
      {/* A small phone (360x572) or one held sideways (about 340px tall) has
          less height than the strip's icons and zoom controls: there the
          strip scrolls. */}
      <div
        className={`flex h-full w-12 shrink-0 flex-col border-l border-[var(--rule)] bg-[var(--bg-chrome)] ${SIDE_STRIP_SHORT_SCREEN}`}
      >
        <div className={`${SIDE_STRIP_TABS} shrink-0`}>
          {TABS.map((tab) => {
            const isOpen = open && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  // A tap on the open tab's icon closes its panel.
                  if (isOpen) onOpenChange(false);
                  else onSelectTab(tab.id);
                }}
                className={SIDE_STRIP_BUTTON}
                aria-label={tab.label}
                aria-pressed={isOpen}
                data-tip={tab.label}
                data-tip-side="left"
              >
                <WorkspaceIcon name={tab.icon} size={20} color={isOpen ? RAIL_ACCENT : "var(--text-secondary)"} />
              </button>
            );
          })}
        </div>
        {railControls ? (
          <div className="mt-auto shrink-0 border-t border-[var(--rule)] bg-[var(--bg-chrome)] p-2">
            {/* Survey keeps the zoom and page controls in the strip, open or not. */}
            {cloneElement(railControls, { railOpen: false })}
          </div>
        ) : null}
      </div>

      {bodyShown ? (
        // The body keeps the full panel width while the rail narrows, so
        // nothing rewraps mid-glide; the outer box clips it.
        <div
          data-testid="global-workspace-body"
          inert={leaving || undefined}
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-l border-[var(--rule)] bg-[var(--bg-chrome)]"
        >
          <div className="flex min-h-0 w-full flex-1 flex-col desk:w-[min(320px,calc(100vw-96px))] desk:shrink-0">
            <SidePanelHead
              title={activeLabel}
              onClose={() => onOpenChange(false)}
              closeLabel={`Close ${activeLabel}`}
            />
            <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto bg-[var(--bg-chrome)]">
              {children}
            </div>
          </div>
        </div>
      ) : null}
      </aside>
    </>
  );
}
