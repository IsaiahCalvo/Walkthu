"use client";

import { useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import { RailIcon, type RailIconName } from "./floor-rail-icons";
import { WorkspaceIcon } from "./pin-layer/global-workspace-rail";
import { publishPhoneDockStart, registerPhoneDock, usePhoneDockWorkspace } from "./phone-dock-store";
import "./phone-viewer-dock.css";

/**
 * The phone viewer's bottom dock, as Survey's (MobilePdfViewerChrome.jsx
 * MobilePdfViewerDock, mobilePdfViewer.css .mobile-pdf-dock): a 36px bar
 * across the foot of the screen, over the home bar's room, with a round
 * glyph button on each side and the hub pill in the middle.
 *
 *  - The pill opens and shuts the hub sheet (Pages, Search, Bookmarks,
 *    Layers, Library, Comments, Annotations) on the tab used last, and shows
 *    that tab's glyph and name with a caret. It says it is open
 *    (aria-expanded) but keeps its resting colour: a highlight would switch
 *    off on the frame the sheet lands (Survey, owner 2026-10-01).
 *  - The right button opens and shuts the workspace (Notes, Media, Audio,
 *    Summary): Survey's right button opens its own work panel, Survey.
 *  - Walkthru has no Spaces, so the left place holds Recording, as the
 *    native app's dock carries Record (recording-dock-control.tsx): the
 *    one-row header has no room for it.
 *  - Sheets stand on the dock (Survey, "SHEETS STAND ON THE DOCK"): it sits
 *    above every phone sheet, stays in view and in reach while one is up,
 *    and a closing sheet tucks away behind it. One sheet at a time: a dock
 *    press shuts the other one first.
 *  - The on-screen keyboard simply covers it, as Survey's.
 */
export function PhoneViewerDock({
  walkthroughId,
  hubLabel,
  hubIcon,
  hubOpen,
  onToggleHub,
  onCloseHub,
}: {
  walkthroughId: string;
  hubLabel: string;
  hubIcon: RailIconName;
  hubOpen: boolean;
  onToggleHub: () => void;
  onCloseHub: () => void;
}) {
  const workspace = usePhoneDockWorkspace(walkthroughId);
  useEffect(() => registerPhoneDock(walkthroughId), [walkthroughId]);
  // The left place: Recording draws itself in here (recording-toggle.tsx).
  const startRef = useCallback(
    (node: HTMLDivElement | null) => publishPhoneDockStart(walkthroughId, node),
    [walkthroughId],
  );
  useDockRoom();

  if (typeof document === "undefined") return null;
  return createPortal(
    <nav
      aria-label="Document panels"
      data-testid="phone-viewer-dock"
      data-walkthrough-id={walkthroughId}
      // Survey's name for it too: Survey's own cards (RailFlyout.jsx) look for
      // it, to stop above this bar.
      className="phone-viewer-dock mobile-pdf-dock"
    >
      <div className="phone-viewer-dock__surface" aria-hidden="true" />
      <div ref={startRef} data-testid="phone-dock-start" className="phone-viewer-dock__side" />
      <button
        type="button"
        data-testid="phone-dock-hub"
        className="phone-viewer-dock__pill"
        aria-label="Open pages, search, and bookmarks"
        aria-expanded={hubOpen}
        onClick={() => {
          if (!hubOpen && workspace?.open) workspace.setOpen(false);
          onToggleHub();
        }}
      >
        <RailIcon name={hubIcon} size={20} color="currentColor" />
        <span>{hubLabel}</span>
        <RailIcon name="chevronDown" size={12} color="currentColor" />
      </button>
      <div className="phone-viewer-dock__side phone-viewer-dock__side--end">
        {workspace ? (
          <button
            type="button"
            // The workspace's own Escape puts focus back here (usePhoneSheetEscape).
            data-testid="phone-right-rail-toggle"
            className="phone-viewer-dock__button"
            aria-label="Open notes and workspace"
            aria-expanded={workspace.open}
            onClick={() => {
              if (!workspace.open && hubOpen) onCloseHub();
              workspace.setOpen(!workspace.open);
            }}
          >
            <WorkspaceIcon name="notes" size={20} color="currentColor" />
          </button>
        ) : null}
      </div>
    </nav>,
    document.body,
  );
}

// While a dock is on screen the page marks it (html[data-phone-dock]), so
// the viewer stops above the bar and every phone sheet stands on it
// (phone-viewer-dock.css, phone-sheet.css). Counted, so a dock coming in as
// another goes never drops the mark.
let dockCount = 0;

function useDockRoom() {
  useEffect(() => {
    const root = document.documentElement;
    dockCount += 1;
    root.setAttribute("data-phone-dock", "");
    return () => {
      dockCount = Math.max(0, dockCount - 1);
      if (dockCount === 0) root.removeAttribute("data-phone-dock");
    };
  }, []);
}
