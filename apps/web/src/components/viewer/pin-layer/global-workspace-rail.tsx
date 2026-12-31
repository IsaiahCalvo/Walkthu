"use client";

import { cloneElement, useCallback, useState, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PhoneSheet } from "@/components/phone-sheet";
import { MediaIcon } from "./popup-icon-row";
import { SidePanelHead } from "../side-panel-head";
import { PANEL_EXIT_MS, useExitPresence } from "../use-exit-presence";
import { railHoldsOpenWidth } from "../rail-open-width";
import "../side-panel-slide.css";
import { usePhoneWidth } from "../use-phone-width";
import { usePanelsOverlay } from "@/lib/phone-layout";
import { PHONE_HUB_TAB_BUTTON, PHONE_HUB_TAB_ROW, slideSheetTab, tabLineAt } from "../phone-hub-tabs";
import { useViewerActiveState } from "../viewer-active-state";
import {
  SIDE_OPEN_WIDTH,
  SIDE_STRIP_BUTTON,
  SIDE_STRIP_SHORT_SCREEN,
  SIDE_STRIP_TABS,
  SIDE_STRIP_WIDTH,
} from "../side-rail-look";

export const RAIL_OPEN_WIDTH = `${SIDE_OPEN_WIDTH}px`;
export const RAIL_CLOSED_WIDTH = `${SIDE_STRIP_WIDTH}px`;
/**
 * The open rail stops at the left tool strip, so the strip never covers the
 * start of the panel's lines in a desk window as narrow as a phone (#1096).
 * A phone has no side panel here: the workspace is a bottom sheet over the
 * full width (WorkspacePhoneSheet).
 */
export const RAIL_MAX_WIDTH_DESK = `calc(100vw - ${SIDE_STRIP_WIDTH}px)`;

export type WorkspaceTab = "notes" | "media" | "audio" | "actions";

type WorkspaceIconName =
  | "workspace"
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

const TAB_IDS = TABS.map((tab) => tab.id);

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
        // Lucide notebook-text (the suite's one Notes glyph, SUITE-RULES).
        <svg {...common}>
          <path
            d="M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM2 6h4M2 10h4M2 14h4M2 18h4M9.5 8h5M9.5 12H16M9.5 16H14"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "workspace":
      return (
        // Lucide gallery-vertical-end: all that a walk collects, in one stack.
        <svg {...common}>
          <path
            d="M7 2h10M5 6h14M5 10h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "audio":
      return (
        <svg {...common}>
          <path d="M4 13v-2M8 17V7M12 20V4M16 17V7M20 13v-2" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "media":
      return <MediaIcon size={size} color={color} />;
    case "actions":
      // Summary: lines of text with a big filled spark, for the summary written from
      // the recording. The suite's one Summary glyph (SUITE-RULES).
      return (
        <svg {...common}>
          <path
            d="M4 6.5h6M4 12.5h16M4 18.5h10.5"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M17.5 .75C18.15 4.25 19 5.1 22.5 5.75C19 6.4 18.15 7.25 17.5 10.75C16.85 7.25 16 6.4 12.5 5.75C16 5.1 16.85 4.25 17.5 .75z"
            fill={color}
          />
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
  children,
}: {
  open: boolean;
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
  // it slides back under the strip instead of cutting to an empty frame. The
  // phone toggle stays under the rail while the rail slides in over it.
  const [bodyShown, leaving] = useExitPresence(open, PANEL_EXIT_MS);
  const [toggleShown] = useExitPresence(!open, PANEL_EXIT_MS);
  // The width never animates: it changes at once (closing, once the panel is
  // back under the strip). The panel slides out from under the strip as one
  // sheet, on Survey's own keyframes (side-panel-slide.css). One that was open
  // from the start is simply there.
  const [asLoaded, setAsLoaded] = useState(open);
  if (asLoaded && !open) setAsLoaded(false);
  const closeSheet = useCallback(() => onOpenChange(false), [onOpenChange]);
  const isPhone = usePhoneWidth();
  const overlay = usePanelsOverlay();
  // A walk kept open in another tab never shows its sheet (as the hub).
  const viewerActive = useViewerActiveState();
  const onScreen = viewerActive.walkthroughId === null || viewerActive.isActive;
  const wide = railHoldsOpenWidth(open, leaving);
  const opener = toggleShown && !phoneDockShown ? (
        <button
          type="button"
          data-testid="phone-right-rail-toggle"
          aria-label="Open notes and workspace"
          onClick={() => onOpenChange(true)}
          className="pointer-events-auto absolute right-2 top-2 z-[65] hidden h-11 w-11 items-center justify-center rounded-[8px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] text-[var(--text-secondary)] shadow-[var(--shadow-float)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] phone:inline-flex"
        >
          <WorkspaceIcon name="workspace" size={20} color="currentColor" />
        </button>
      ) : null;

  // Phone: Survey's work panel (its dock's right button), the shared bottom
  // sheet over the full width, never a side panel beside the left tool rail
  // (#1096: at 320 to 390 the side panel's first letters sat under the
  // rail). The tabs sit in a row under the handle, as the hub's; a tap
  // outside, a swipe down, Escape and Back close it, and focus goes back to
  // what opened it. It lives on document body, over every bar of the viewer.
  if (isPhone) {
    return (
      <>
        {opener}
        {typeof document !== "undefined"
          ? createPortal(
              <PhoneSheet
                open={open && onScreen}
                onClose={closeSheet}
                label={activeLabel}
                testId="global-workspace-sheet"
                expandable
                flush
                head={
                  <WorkspaceTabRow
                    activeTab={activeTab}
                    onPick={(tab) => {
                      if (tab !== activeTab) onSelectTab(tab);
                    }}
                  />
                }
              >
                <div
                  data-testid="global-workspace-body"
                  className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto"
                >
                  {children}
                </div>
              </PhoneSheet>,
              document.body,
            )
          : null}
      </>
    );
  }

  return (
    <>
      {opener}
      <aside
        data-testid="global-workspace-panel"
        data-open={open}
        // In a narrow window the open panel lies over the page: a mark's bar
        // and the cards keep clear of it, as of the left one (floor-rail.tsx).
        data-viewer-occluder={overlay && open ? "" : undefined}
        // Phone: the rail slides in from the right and back out (globals.css,
        // [data-phone-rail]); it hides only once it is off screen.
        data-phone-rail="right"
        data-leaving={leaving ? "" : undefined}
        // Survey's right rail: the strip of icons stays on the right edge and
        // the open panel sits to its left. On a phone (lib/phone-layout.ts) the closed strip
        // hides behind the floating toggle so the plan gets full width (#372).
        className={`pointer-events-auto absolute inset-y-0 right-0 z-[80] flex flex-row-reverse overflow-visible text-[var(--text-primary)] ${
          open || leaving ? "" : "phone:hidden"
        }`}
        // A screen as narrow as the open rail keeps the left tool strip in
        // view: the rail stops at its edge instead of sliding under it.
        style={{
          width: wide ? RAIL_OPEN_WIDTH : RAIL_CLOSED_WIDTH,
          maxWidth: RAIL_MAX_WIDTH_DESK,
        }}
      >
      {/* The strip's line is drawn over it, so its icons centre in the whole
          48px as Survey's do. A small phone (360x572) or one held sideways (about 340px tall) has
          less height than the strip's icons and zoom controls: there the
          strip scrolls. */}
      <div
        className={`relative z-[1] flex h-full w-12 shrink-0 flex-col bg-[var(--bg-chrome)] before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:z-[1] before:w-px before:bg-[var(--rule)] ${SIDE_STRIP_SHORT_SCREEN}`}
      >
        {/* One pixel more on the page's side, where the strip draws its line. */}
        <div className={`${SIDE_STRIP_TABS} shrink-0 pl-[9px]`}>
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
                // It opens a panel: one press, even while a menu's field has focus.
                data-dismiss-opener="true"
                data-tip={tab.label}
                data-tip-side="left"
              >
                <WorkspaceIcon name={tab.icon} size={18} />
              </button>
            );
          })}
        </div>
        {railControls ? (
          <div className="mt-auto shrink-0 border-t border-[var(--rule)] bg-[var(--bg-chrome)] py-2">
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
          data-panel-glide-sync=""
          data-panel-slide={leaving ? "right-out" : asLoaded ? undefined : "right-in"}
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

/**
 * The phone workspace sheet's tab row: the hub's row (phone-hub-tabs.tsx),
 * with the workspace's own glyphs. The open tab is in the accent, the rest
 * in the body ink.
 */
function WorkspaceTabRow({
  activeTab,
  onPick,
}: {
  activeTab: WorkspaceTab;
  onPick: (tab: WorkspaceTab) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Workspace panels"
      data-testid="global-workspace-tabs"
      className={PHONE_HUB_TAB_ROW}
      style={tabLineAt(TAB_IDS, activeTab)}
    >
      {TABS.map((tab) => {
        const active = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            aria-label={tab.label}
            aria-pressed={active}
            onClick={(event) => {
              if (!active) slideSheetTab(event.currentTarget, TAB_IDS, activeTab, tab.id);
              onPick(tab.id);
            }}
            className={PHONE_HUB_TAB_BUTTON}
          >
            <WorkspaceIcon name={tab.icon} size={22} color="currentColor" />
            <span className="max-w-full truncate">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}
