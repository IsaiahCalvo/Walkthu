"use client";

import { leavingProps, useExitPresence } from "./use-exit-presence";
import { useEffect, useRef, useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import { PdfExportButton } from "./pdf-export-button";
import { ShareModal } from "./share-modal";
import { useGuestSession } from "@/lib/use-guest-session";
import { SaveNodeListToOneDrive } from "./save-node-list-to-onedrive";
import { SavePdfToOneDrive } from "./save-pdf-to-onedrive";
import { SendToPlotMenuItem } from "./send-to-plot-menu-item";
import { SaveBackToOneDrive } from "./save-back-to-onedrive";
import { useFloorSaveBack } from "./use-floor-save-back";
import { SyncNodeListWithExcel } from "./sync-node-list-with-excel";
import { useNodeSheetSync } from "./use-node-sheet-sync";
import { askForAccount } from "@/lib/device-walkthrough/account-needed";
import { useIsDeviceFile, useViewerMode } from "./viewer-mode";
import { TOP_BAR_BUTTON } from "./top-bar-button";

type Props = {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
};

/**
 * The one Share button at the top right (SUITE-RULES, "Where things sit"):
 * sharing first, then every way to export, as one menu (Isaiah, Nov 23:
 * "share and the export should be one and the same").
 */
export function ViewerShareMenu({
  walkthroughId,
  title,
  floors,
  activeFloorId,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  // The menu slides back up and fades on the menu exit time when it closes.
  const [menuShown, menuLeaving] = useExitPresence(menuOpen);
  const [shareOpen, setShareOpen] = useState(false);
  // A guest from a guest edit link edits but never shares.
  const guestSession = useGuestSession();
  // So does someone here through an Editor invite (#645).
  const editInvite = useViewerMode().editInvite === true;
  // A PDF opened with no account: Download and Print work, sharing asks
  // for an account, and there are no nodes to list.
  const deviceFile = useIsDeviceFile();
  const rootRef = useRef<HTMLDivElement | null>(null);
  // Mounted with the top bar, not the menu, so saving back on its own keeps
  // running while the menu is shut.
  const saveBack = useFloorSaveBack({ walkthroughId, floors, activeFloorId, title, enabled: !deviceFile });
  const sheet = useNodeSheetSync({ walkthroughId, enabled: !deviceFile });
  const attention = saveBack.needsAttention || sheet.needsAttention;

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      // A dialog a menu item opened (Save to OneDrive) sits outside the menu
      // but belongs to it: closing the menu would close the dialog too.
      if ((event.target as Element | null)?.closest?.("[data-share-menu-dialog]")) return;
      if (!rootRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    // Escape puts it away, as it does the page grid menu.
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  return (
    <>
      <div ref={rootRef} className="relative flex">
        {menuShown ? (
          <div
            role={menuLeaving ? undefined : "menu"}
            aria-label={menuLeaving ? undefined : "Share or export"}
            data-rail-menu=""
            data-menu-motion=""
            {...leavingProps(menuLeaving)}
            // Opens down from the top bar, right edges lined up, as Survey's
            // export menu does. A short screen scrolls the menu, not the page.
            className="absolute right-0 top-full z-[90] mt-2 max-h-[calc(100dvh-64px)] w-56 overflow-y-auto rounded-[8px] border border-[var(--rule)] bg-[var(--paper)] p-1 shadow-[var(--shadow-popover)]"
          >
            {guestSession || editInvite ? null : (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  if (deviceFile) askForAccount("sharing");
                  else setShareOpen(true);
                }}
                className="menu-row flex h-9 w-full items-center rounded-[4px] text-left text-[var(--ink)]"
              >
                <ShareIcon className="h-4 w-4" />
                Share walkthrough
              </button>
            )}
            <PdfExportButton
              walkthroughId={walkthroughId}
              floors={floors}
              activeFloorId={activeFloorId}
              title={title}
              inMenu
              onDone={() => setMenuOpen(false)}
            />
            <PdfExportButton
              walkthroughId={walkthroughId}
              floors={floors}
              activeFloorId={activeFloorId}
              title={title}
              mode="print"
              inMenu
              onDone={() => setMenuOpen(false)}
            />
            {deviceFile ? null : (
              <SavePdfToOneDrive
                walkthroughId={walkthroughId}
                floors={floors}
                activeFloorId={activeFloorId}
                title={title}
              />
            )}
            {deviceFile ? null : <SaveBackToOneDrive saveBack={saveBack} />}
            {deviceFile ? null : (
            <a
              role="menuitem"
              href={`/api/walkthroughs/${encodeURIComponent(walkthroughId)}/node-list`}
              download
              // Close after the browser has started the download; removing
              // the link inside its own click cancels the navigation.
              onClick={() => window.setTimeout(() => setMenuOpen(false), 0)}
              className="menu-row flex h-9 w-full items-center rounded-[4px] text-left text-[var(--ink)]"
            >
              <ListIcon className="h-4 w-4" />
              Download node list
            </a>
            )}
            {deviceFile ? null : <SaveNodeListToOneDrive walkthroughId={walkthroughId} />}
            {deviceFile ? null : <SyncNodeListWithExcel sheet={sheet} />}
            {deviceFile ? null : <SendToPlotMenuItem walkthroughId={walkthroughId} title={title} onDone={() => setMenuOpen(false)} />}
          </div>
        ) : null}
        <span className="inline-flex" data-tip="Share or export" data-tip-side="below">
          <button
            type="button"
            data-testid="viewer-share-button"
            aria-label={attention ? "Share or export: OneDrive needs you" : "Share or export"}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
            className={`${TOP_BAR_BUTTON} relative`}
          >
            <ShareIcon className="h-4 w-4" />
            {attention ? (
              // Saving back or the Excel node list stopped on its own to ask
              // something (a file changed in OneDrive, Microsoft needs
              // connecting again).
              <span
                data-save-back-attention=""
                aria-hidden="true"
                className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[var(--warn)]"
              />
            ) : null}
          </button>
        </span>
      </div>
      {deviceFile ? null : (
        <ShareModal
          walkthroughId={walkthroughId}
          open={shareOpen}
          onClose={() => setShareOpen(false)}
        />
      )}
    </>
  );
}

function ShareIcon({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" />
    </svg>
  );
}

function ListIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1" />
      <circle cx="4.5" cy="12" r="1" />
      <circle cx="4.5" cy="18" r="1" />
    </svg>
  );
}
