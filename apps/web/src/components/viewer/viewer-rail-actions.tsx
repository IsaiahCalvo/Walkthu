"use client";

import { useEffect, useRef, useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import { PdfExportButton } from "./pdf-export-button";
import { ShareModal } from "./share-modal";
import { useDarkPages } from "./dark-pages";
import { PAGE_GRID_SIZES, usePageGrid } from "./page-grid";
import { FavoriteToolsRailButton } from "./favorite-tools-rail-button";
import { LaserRulerRailButtons } from "./laser-ruler-rail-buttons";
import { useGuestSession } from "@/lib/use-guest-session";
import { SaveNodeListToOneDrive } from "./save-node-list-to-onedrive";
import { SavePdfToOneDrive } from "./save-pdf-to-onedrive";
import { SendToPlotMenuItem } from "./send-to-plot-menu-item";
import { SaveBackToOneDrive } from "./save-back-to-onedrive";
import { useFloorSaveBack } from "./use-floor-save-back";
import { SyncNodeListWithExcel } from "./sync-node-list-with-excel";
import { useNodeSheetSync } from "./use-node-sheet-sync";
import { askForAccount } from "@/lib/device-walkthrough/account-needed";
import { useIsDeviceFile } from "./viewer-mode";

type Props = {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
};

export function ViewerRailActions({
  walkthroughId,
  title,
  floors,
  activeFloorId,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // A guest from a guest edit link edits but never shares.
  const guestSession = useGuestSession();
  // A PDF opened with no account: Download and Print work, sharing asks
  // for an account, and there are no nodes to list.
  const deviceFile = useIsDeviceFile();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [darkPagesEnabled, darkPagesOn, toggleDarkPages] = useDarkPages();
  const [pageGridEnabled, pageGridSize, choosePageGrid] = usePageGrid();
  const [gridMenuOpen, setGridMenuOpen] = useState(false);
  const gridRootRef = useRef<HTMLDivElement | null>(null);
  // Mounted with the rail, not the menu, so saving back on its own keeps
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

  useEffect(() => {
    if (!gridMenuOpen) return;
    const close = (event: PointerEvent) => {
      if (!gridRootRef.current?.contains(event.target as Node)) setGridMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setGridMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [gridMenuOpen]);

  const gridOn = pageGridSize !== "off";

  return (
    <>
      <FavoriteToolsRailButton />
      <LaserRulerRailButtons />
      {pageGridEnabled ? (
        <div ref={gridRootRef} data-rail-extra className="relative flex justify-center">
          {gridMenuOpen ? (
            <div
              role="menu"
              aria-label="Page grid"
              className="absolute bottom-full left-2 z-[90] mb-2 w-44 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-1 shadow-[0_12px_30px_rgba(0,0,0,0.55)]"
            >
              {[{ id: "off" as const, label: "No grid", hint: "" }, ...PAGE_GRID_SIZES].map((size) => (
                <button
                  key={size.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={pageGridSize === size.id}
                  onClick={() => {
                    choosePageGrid(size.id);
                    setGridMenuOpen(false);
                  }}
                  className={`flex h-9 w-full items-center justify-between gap-2 rounded px-2 text-left text-xs hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)] ${pageGridSize === size.id ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
                >
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="w-3 text-[var(--accent)]">
                      {pageGridSize === size.id ? "✓" : ""}
                    </span>
                    {size.label}
                  </span>
                  {size.hint ? (
                    <span className="text-[var(--text-muted)]">{size.hint}</span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
          <button
            type="button"
            data-testid="page-grid-toggle"
            aria-label="Page grid"
            aria-haspopup="menu"
            aria-expanded={gridMenuOpen}
            title="Page grid"
            onClick={() => setGridMenuOpen((open) => !open)}
            className={`flex h-10 w-[31px] items-center justify-center rounded-md hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] ${gridOn ? "text-[var(--accent)]" : "text-[var(--text-secondary)]"}`}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="4" y="4" width="16" height="16" rx="2" />
              <path d="M9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16" />
            </svg>
          </button>
        </div>
      ) : null}
      {darkPagesEnabled ? (
        <div data-rail-extra className="flex justify-center">
          <button
            type="button"
            data-testid="dark-pages-toggle"
            aria-label="Dark pages"
            aria-pressed={darkPagesOn}
            title={darkPagesOn ? "Light pages" : "Dark pages"}
            onClick={toggleDarkPages}
            className={`flex h-10 w-[31px] items-center justify-center rounded-md hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] ${darkPagesOn ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill={darkPagesOn ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
              <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
            </svg>
          </button>
        </div>
      ) : null}
      <div ref={rootRef} className="relative flex justify-center">
        {menuOpen ? (
          <div
            role="menu"
            aria-label="Share, download or print"
            data-rail-menu=""
            // In the open rail on a phone this button is the last in a row,
            // so the menu opens leftward to stay on screen. On a short screen
            // (a small phone, or one held sideways) there is no room above
            // the button, so the menu opens beside it instead.
            className="absolute bottom-full left-2 z-[90] mb-2 w-56 max-sm:[[data-open=true]_&]:left-auto max-sm:[[data-open=true]_&]:right-0 [@media(max-height:640px)]:bottom-0 [@media(max-height:640px)]:left-full [@media(max-height:640px)]:mb-0 [@media(max-height:640px)]:ml-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-1 shadow-[0_12px_30px_rgba(0,0,0,0.55)]"
          >
            {guestSession ? null : (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  if (deviceFile) askForAccount("sharing");
                  else setShareOpen(true);
                }}
                className="flex h-9 w-full items-center gap-2 rounded px-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)]"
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
              className="flex h-9 w-full items-center gap-2 rounded px-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elev-3)] hover:text-[var(--text-primary)]"
            >
              <ListIcon className="h-4 w-4" />
              Download node list
            </a>
            )}
            {deviceFile ? null : <SaveNodeListToOneDrive walkthroughId={walkthroughId} />}
            {deviceFile ? null : <SyncNodeListWithExcel sheet={sheet} />}
            {deviceFile ? null : <SendToPlotMenuItem walkthroughId={walkthroughId} title={title} />}
          </div>
        ) : null}
        <button
          type="button"
          aria-label={attention ? "Share or download: OneDrive needs you" : "Share or download"}
          aria-expanded={menuOpen}
          title="Share or download"
          onClick={() => setMenuOpen((open) => !open)}
          className="relative flex h-10 w-[31px] items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
        >
          <ShareIcon className="h-[18px] w-[18px]" />
          {attention ? (
            // Saving back or the Excel node list stopped on its own to ask
            // something (a file changed in OneDrive, Microsoft needs
            // connecting again).
            <span
              data-save-back-attention=""
              aria-hidden="true"
              className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--warn)]"
            />
          ) : null}
        </button>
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
