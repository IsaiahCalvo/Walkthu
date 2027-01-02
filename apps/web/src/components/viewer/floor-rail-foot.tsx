"use client";

import { SuiteIcon } from "@/components/ui/suite-icon";
import { iconHistory } from "@/vendor/survey-look/suiteIcons";
import { useEffect, useRef, type ReactNode, type Ref } from "react";
import { AccountMenu } from "@/components/account-menu";
import { SERVICES_QUERY, SETTINGS_QUERY } from "@/components/home-over-walk";
import { HomeIcon } from "@/components/upload/home/home-icons";
import { accountFace, accountName, GUEST } from "@/lib/account-face";
import { ToolbarsGlyph, ToolbarsMenu } from "@/vendor/survey-viewer/src/components/ToolbarsMenu.jsx";
import { cancelToolBarFold, foldToolBar } from "@/vendor/survey-viewer/src/utils/toolBarFold.js";
import {
  applyToolBarCompact,
  applyToolBarHidden,
  useToolBarCompact,
  useToolBarHidden,
} from "@/vendor/survey-viewer/src/utils/toolBarVisibility.js";
import { OPEN_KEYBOARD_SHORTCUTS_EVENT } from "./keyboard-shortcuts";
import type { WalkAccount } from "./phone-walk-frame";
import { SIDE_STRIP_BUTTON } from "./side-rail-look";
import { SyncStatusAvatarBadge, SyncStatusMenuRow } from "./sync-status-rail";
import "./rail-foot.css";

// The foot of the desk's left rail, as Survey's (PDFSidebar.jsx, KAL-999):
// Toolbars and Keyboard shortcuts, then, under a line, History and your
// picture with the save dot. With a panel open, History and the picture sit in
// one band across the rail and the panel: RailFootFlip glides History there, and
// everything else holds still.

export type RailPanelState = { open: boolean; panel: string };

/** Survey's AppShell: the switches act on the walk on screen, on a desk. */
export function useToolBarSwitches(onScreen: boolean, desk: boolean) {
  const [hidden] = useToolBarHidden();
  const [compact] = useToolBarCompact();
  const applied = useRef<{ hidden: boolean } | null>(null);
  useEffect(() => {
    if (!onScreen) {
      applied.current = null;
      return;
    }
    const previous = applied.current;
    applied.current = desk ? { hidden } : null;
    const apply = () => applyToolBarHidden(hidden && desk);
    if (previous && desk && previous.hidden !== hidden) {
      // After React's commit: the fold holds the page, which flushes the
      // viewer's own render, and must not run inside this effect.
      queueMicrotask(() => foldToolBar({ hidden, apply }));
      return;
    }
    cancelToolBarFold();
    apply();
  }, [onScreen, desk, hidden]);
  useEffect(() => {
    if (onScreen) applyToolBarCompact(compact && desk);
  }, [onScreen, desk, compact]);
}

export function RailFootButtons({
  toolbars,
  pinnedTools,
  panelState,
  onApplyPanel,
  keeps,
  children,
}: {
  /** The walk has a tool bar to hide (not a read-only link). */
  toolbars: boolean;
  pinnedTools: boolean;
  panelState: RailPanelState;
  onApplyPanel: (next: RailPanelState) => void;
  /** With a panel open: the room to hold under these buttons (railFootKeeps). */
  keeps: number | null;
  children?: ReactNode;
}) {
  return (
    // With a panel open the picture and History below are one row, not a stack.
    // The rail keeps the stack's room, once: RailFootFlip measures it, and
    // `keeps` stands in until it has.
    <div
      data-rail-foot-actions=""
      className="shrink-0 bg-[var(--bg-chrome)] px-2 pb-2"
      style={keeps === null ? undefined : { paddingBottom: `calc(8px + var(--rail-foot-hold, ${keeps}px))` }}
    >
      {/* First, on top: the foot stands on the rail's end, so Toolbars and
          Keyboard shortcuts hold still when the pin comes and goes. */}
      {children}
      {toolbars ? (
        <ToolbarsMenu
          pinnedToolsOn={pinnedTools}
          panelState={panelState}
          onApplyPanel={onApplyPanel}
          renderButton={({ open, ref, onClick, on }: { open: boolean; ref: Ref<HTMLButtonElement>; onClick: () => void; on: boolean }) => (
            <button
              ref={ref}
              type="button"
              aria-label="Toolbars"
              aria-haspopup="dialog"
              aria-expanded={open}
              data-testid="rail-toolbars"
              data-rail-flip="toolbars"
              data-tip={open ? "" : "Show or hide toolbars"}
              data-tip-side="right"
              onClick={onClick}
              className={`${SIDE_STRIP_BUTTON} ${on || open ? "text-[var(--text-1)]!" : ""}`}
            >
              <ToolbarsGlyph size={18} />
            </button>
          )}
        />
      ) : null}
      <button
        type="button"
        aria-label="Keyboard shortcuts"
        aria-haspopup="dialog"
        data-testid="rail-shortcuts"
        data-rail-flip="shortcuts"
        data-tip="Keyboard shortcuts  ?"
        data-tip-side="right"
        onClick={() => window.dispatchEvent(new Event(OPEN_KEYBOARD_SHORTCUTS_EVENT))}
        className={SIDE_STRIP_BUTTON}
      >
        <HomeIcon name="keyboard" size={18} />
      </button>
    </div>
  );
}

export function HistoryGlyph({ size }: { size: number }) {
  return <SuiteIcon icon={iconHistory} size={size} />;
}

function HistoryButton({ round, active, onClick }: { round: boolean; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="History"
      aria-expanded={active}
      data-testid="rail-history"
      data-tip="History"
      data-tip-side="right"
      onClick={onClick}
      className={`relative grid cursor-pointer place-items-center p-0 ${active ? "text-[var(--accent)]" : "text-[var(--text-2)] hover:text-[var(--text-1)]"} ${
        round
          ? "rail-history-round h-6 w-6 rounded-full pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 pointer-coarse:after:content-['']"
          : "h-7 w-7 rounded-[6px] transition-[color,background-color] duration-[var(--motion-state)] ease-[var(--ease-state)] hover:bg-[var(--bg-elev-2)] active:bg-[var(--pressed)] active:transition-none rail-zone"
      }`}
    >
      {round ? <span className="rail-history-plate"><HistoryGlyph size={14} /></span> : <HistoryGlyph size={16} />}
    </button>
  );
}

/** Your picture: a press opens the account menu, as on Home. */
function RailAccount({ account, walkthroughId, band }: { account: WalkAccount; walkthroughId: string; band: boolean }) {
  const { onOpenHome } = account;
  const user = account.user ?? GUEST;
  const face = accountFace(user);
  return (
    <AccountMenu
      user={account.user}
      beside={band ? "panel" : "rail"}
      status={account.user ? <SyncStatusMenuRow walkthroughId={walkthroughId} /> : null}
      onSettings={onOpenHome ? () => onOpenHome(SETTINGS_QUERY) : undefined}
      onServices={onOpenHome ? () => onOpenHome(SERVICES_QUERY) : undefined}
      onShortcuts={() => window.dispatchEvent(new Event(OPEN_KEYBOARD_SHORTCUTS_EVENT))}
      renderFace={({ ref, open, onClick }) => (
        <span className="relative inline-flex">
          {/* The picture covers the whole button and its colour is your own, so
              hover and press are a ring round it (SUITE-RULES). */}
          <button
            ref={ref}
            type="button"
            aria-label="Open account menu"
            aria-haspopup="menu"
            aria-expanded={open}
            data-testid="rail-account"
            data-tip={open ? "" : account.user ? user.email ?? accountName(user) : "Not signed in"}
            data-tip-side={band ? "above" : "right"}
            onClick={onClick}
            className="grid size-6 cursor-pointer place-items-center rounded-full text-[10px] font-semibold leading-none transition-shadow duration-[var(--motion-state)] ease-[var(--ease-state)] hover:shadow-[0_0_0_2px_var(--bg-elev-3)] active:shadow-[0_0_0_2px_var(--edge)] active:duration-0 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 pointer-coarse:after:content-['']"
            style={{ background: face.fill, color: face.ink }}
          >
            {face.initials}
          </button>
          {/* On the face's edge at 4:30; a 14px target keeps off the face's
              centre, so a press on the picture opens the account menu. A
              finger never lands on it: the menu says the save status then.
              A file kept on this device syncs nowhere, so it has none. */}
          {account.user ? (
            <span data-avatar-sync-badge="" className="absolute left-[13.49px] top-[13.49px] z-[1] pointer-coarse:pointer-events-none">
              <SyncStatusAvatarBadge walkthroughId={walkthroughId} side={band ? "up" : "right"} />
            </span>
          ) : null}
        </span>
      )}
    />
  );
}

/**
 * What the rail keeps under its icons while a panel is open: the stack above
 * your picture is taller than the band that takes its place (41px), and no
 * icon over it moves as a panel opens or closes (KAL-1023).
 */
export function railFootKeeps({ account, history }: { account: boolean; history: boolean }) {
  const stack = 1 + 10 + (history ? 28 : 0) + (history && account ? 10 : 0) + (account ? 24 : 0) + 8;
  return Math.max(0, stack - 41);
}

/** History and your picture: a stack in the rail, or the band under a panel. */
export function RailFootAccount({
  account,
  walkthroughId,
  band,
  history,
}: {
  /** None on a public link. */
  account: WalkAccount | null;
  walkthroughId: string;
  band: boolean;
  history: { active: boolean; onClick: () => void } | null;
}) {
  const historyButton = history ? (
    <span data-rail-flip="history" className="inline-flex">
      <HistoryButton round={band} active={history.active} onClick={history.onClick} />
    </span>
  ) : null;
  const picture = account ? (
    <span data-rail-flip="presence" className="inline-flex">
      <RailAccount account={account} walkthroughId={walkthroughId} band={band} />
    </span>
  ) : null;
  return band ? (
    <div
      data-presence-footer="expanded"
      className="relative z-[1] flex min-h-10 shrink-0 items-center justify-between border-t border-r border-[var(--rule)] bg-[var(--bg-chrome)] py-2 pr-[11px] pl-[11.5px]"
    >
      {picture ?? <span />}
      {historyButton}
    </div>
  ) : (
    <div
      data-presence-footer="collapsed"
      className="rail-stack flex shrink-0 flex-col items-center gap-[var(--kv-size-rail-foot-gap)] border-t border-[var(--rule)] bg-[var(--bg-chrome)] px-1.5 pt-[var(--kv-size-rail-foot-gap)] pb-[var(--kv-size-rail-foot-pad)]"
    >
      {historyButton}
      {picture}
    </div>
  );
}
