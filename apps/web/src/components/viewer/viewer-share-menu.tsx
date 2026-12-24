"use client";

import { onWalkExportAsked, takeWalkExportAsk } from "@/lib/walk-export-request";
import { leavingProps, useExitPresence } from "./use-exit-presence";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { useBackLayer } from "@/lib/back-layer";
import { watchLightPopover } from "@/lib/dismiss-rules";
import type { FloorRecord } from "@/lib/walkthroughs";
import { nodeListFileName } from "@/lib/node-list-export";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx-content-type";
import { Spinner } from "@/components/spinner";
import { fileNameFrom, saveBlob } from "./export-download";
import { PowerPointMenuItems } from "./powerpoint-menu-items";
import { PdfExportButton } from "./pdf-export-button";
import { modalOpen } from "./fit-shortcut-keys";
import { resolveActivePdfFloor } from "./use-pdf-export";
import { ShareModal } from "./share-modal";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { sendWorkFirst } from "@/lib/send-work-first";
import { useGuestSession } from "@/lib/use-guest-session";
import { SaveNodeListToOneDrive } from "./save-node-list-to-onedrive";
import { SavePdfToOneDrive } from "./save-pdf-to-onedrive";
import { SavePdfToGoogleDrive } from "./save-pdf-to-google-drive";
import { SendToPlotMenuItem } from "./send-to-plot-menu-item";
import { SaveBackToOneDrive } from "./save-back-to-onedrive";
import { useFloorSaveBack } from "./use-floor-save-back";
import { SyncNodeListWithExcel } from "./sync-node-list-with-excel";
import { useNodeSheetSync } from "./use-node-sheet-sync";
import { useViewerSaveBack } from "./viewer-save-back";
import { askForAccount } from "@/lib/device-walkthrough/account-needed";
import { useIsDeviceFile, useViewerMode } from "./viewer-mode";
import { TOP_BAR_BUTTON } from "./top-bar-button";
import { PHONE_RAIL_BUTTON, RAIL_MENU_LEFT, railMenuBottom, railMenuMaxHeight } from "./phone-rail-look";
import "./phone-rail.css";
import { useScrollEdges } from "./scroll-more-hint";
import { DownloadRowIcon, ShareMenuSeparator } from "./share-menu-icons";

type Props = {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  /** "rail": the phone's left rail foot, where the menu opens beside the
   * button, bottom edges lined up (SUITE-RULES, "Where things sit"). */
  placement?: "top" | "rail";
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
  placement = "top",
}: Props) {
  const rail = placement === "rail";
  const [menuOpen, setMenuOpen] = useState(false);
  const [railBottom, setRailBottom] = useState<number | null>(null);
  const [railMaxHeight, setRailMaxHeight] = useState<number | null>(null);
  // On the phone the back gesture closes the menu first (Survey's useBackLayer).
  useBackLayer(rail && menuOpen, () => setMenuOpen(false));
  // The menu slides back up and fades on the menu exit time when it closes.
  const [menuShown, menuLeaving] = useExitPresence(menuOpen);
  const [shareOpen, setShareOpen] = useState(false);
  const csvPending = useRef(false);
  const [pendingFormat, setPendingFormat] = useState<"xlsx" | "csv" | null>(null);
  const csvBusy = pendingFormat !== null;
  const [csvError, setCsvError] = useState<string | null>(null);
  const csvUrl = `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/node-list`;

  async function downloadNodeList(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (!menuOpen || csvPending.current || !event.currentTarget.href) return;
    const excel = new URL(event.currentTarget.href).searchParams.get("format") === "xlsx";
    csvPending.current = true;
    setPendingFormat(excel ? "xlsx" : "csv");
    setCsvError(null);
    try {
      const notSent = await sendWorkFirst(walkthroughId);
      const response = await fetch(excel ? `${csvUrl}?format=xlsx` : csvUrl, { cache: "no-store" });
      if (response.status === 401) {
        setCsvError("Sign in to download the node list.");
        return;
      }
      if (!response.ok || !response.headers.get("content-type")?.startsWith(excel ? XLSX_CONTENT_TYPE : "text/csv")) {
        throw new Error("Node list download failed");
      }
      const filename = fileNameFrom(response.headers.get("content-disposition"));
      saveBlob(await response.blob(), filename ?? nodeListFileName(title).replace(/\.csv$/, excel ? ".xlsx" : ".csv"));
      if (notSent) showToast(notSent, "warn");
      setMenuOpen(false);
    } catch {
      setCsvError("Could not download the node list. Try again.");
    } finally {
      csvPending.current = false;
      setPendingFormat(null);
    }
  }
  // A guest from a guest edit link edits but never shares.
  const guestSession = useGuestSession();
  // So does someone here through an Editor invite (#645).
  const editInvite = useViewerMode().editInvite === true;
  // A PDF opened with no account: Download and Print work, sharing asks
  // for an account, and there are no nodes to list.
  const deviceFile = useIsDeviceFile();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  // Ctrl+P (Cmd+P on a Mac) is Print here, as in Survey: the marked-up plan,
  // not the browser's picture of the app round it (#1059). It opens this menu
  // with Print running, so its progress and any error show where they always
  // do. A page with no PDF keeps the browser's own print.
  const [printNow, setPrintNow] = useState(false);
  const canPrint = !rail && resolveActivePdfFloor(floors, activeFloorId, title) !== null;
  useEffect(() => {
    if (!canPrint) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "p" || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      const root = rootRef.current;
      // Another open walk stays mounted behind this one.
      if (!root || root.closest("[hidden], [inert]")) return;
      if (typeof root.checkVisibility === "function" && !root.checkVisibility({ visibilityProperty: true })) return;
      event.preventDefault();
      if (event.repeat || modalOpen()) return;
      setPrintNow(true);
      setMenuOpen(true);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [canPrint]);
  // "Export" on this document's tab (tab-strip.tsx) opens the menu.
  useEffect(() => {
    if (rail) return undefined;
    const open = () => {
      if (takeWalkExportAsk(walkthroughId)) setMenuOpen(true);
    };
    open();
    return onWalkExportAsked(open);
  }, [rail, walkthroughId]);
  useEffect(() => {
    if (!menuOpen) setPrintNow(false);
  }, [menuOpen]);
  const menuKeys = useMenuKeyboard({ open: menuOpen, menuRef, triggerRef, onClose: closeMenu });
  // On a short screen (a phone held sideways) the menu scrolls; a fade at its
  // foot says there are more rows, as no scrollbar shows (#729).
  const edges = useScrollEdges(menuRef, menuOpen);
  // Saving back and the Excel sync run with the viewer, once
  // (viewer-save-back.tsx), so they keep going wherever Share is drawn, or
  // when it is not. A menu used alone, with no viewer round it, runs its own.
  const viewerSaveBack = useViewerSaveBack();
  const ownSaveBack = useFloorSaveBack({ walkthroughId, floors, activeFloorId, title, enabled: !viewerSaveBack && !deviceFile });
  const ownSheet = useNodeSheetSync({ walkthroughId, enabled: !viewerSaveBack && !deviceFile });
  const saveBack = viewerSaveBack?.saveBack ?? ownSaveBack;
  const sheet = viewerSaveBack?.sheet ?? ownSheet;
  const attention = saveBack.needsAttention || sheet.needsAttention;

  // The phone can open this menu for a specific synced document. Nothing
  // gets shared, downloaded or published until the user picks an action.
  useEffect(() => {
    if (deviceFile) return;
    const url = new URL(window.location.href);
    if (url.pathname !== `/walkthroughs/${encodeURIComponent(walkthroughId)}`
      || url.searchParams.get("share") !== "1") return;
    url.searchParams.delete("share");
    window.history.replaceState(window.history.state, "", url);
    setMenuOpen(true);
  }, [deviceFile, walkthroughId]);

  // Beside its button, however it was opened (a tap, or ?share=1 above).
  useLayoutEffect(() => {
    if (!rail || !menuOpen) return;
    setRailBottom(railMenuBottom(triggerRef.current));
    setRailMaxHeight(railMenuMaxHeight(triggerRef.current));
  }, [menuOpen, rail]);

  // The shared dismiss rules (lib/dismiss-rules.ts): a press outside closes
  // the menu and still does its job (R1), a press on the bare page only
  // closes it (R2), and Escape closes only the topmost layer (R5): with Save
  // to OneDrive's dialog up, Escape closes the dialog, then the menu.
  useEffect(() => {
    if (!menuOpen) return undefined;
    return watchLightPopover({
      // A dialog a menu item opened (Save to OneDrive) sits outside the menu
      // but belongs to it: closing the menu would close the dialog too.
      contains: (target) =>
        Boolean(rootRef.current?.contains(target) || target.closest("[data-share-menu-dialog]")),
      close: (_event, reason) => {
        setMenuOpen(false);
        if (reason === "escape") triggerRef.current?.focus({ preventScroll: true });
      },
    });
  }, [menuOpen]);

  const canShare = !guestSession && !editInvite;
  const shareRow = (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        setMenuOpen(false);
        if (deviceFile) askForAccount("sharing");
        else setShareOpen(true);
      }}
      className="menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)]"
    >
      <ShareIcon className="h-4 w-4 shrink-0" />
      Share…
      {deviceFile ? (
        <span className="ml-auto pl-3 text-[11px] text-[var(--ink-muted)]">Needs an account</span>
      ) : null}
    </button>
  );

  return (
    <>
      <div ref={rootRef} className="relative flex">
        {menuShown ? (
          <div
            ref={menuRef}
            onKeyDown={menuKeys}
            role={menuLeaving ? undefined : "menu"}
            aria-label={menuLeaving ? undefined : "Share or export"}
            data-rail-menu=""
            data-menu-motion={rail ? "right" : ""}
            {...leavingProps(menuLeaving)}
            // Opens down from the top bar, right edges lined up, as Survey's
            // export menu does. A short screen scrolls the menu, not the page.
            // As wide as its longest row, as Survey's, so no label wraps
            // (#900); never wider than the screen.
            // On the phone's rail it opens beside its button instead, bottom
            // edges lined up, as Survey's phone rail menus do.
            data-placement={placement}
            style={rail ? { left: RAIL_MENU_LEFT, bottom: railBottom ?? 8, maxHeight: railMaxHeight ?? undefined } : undefined}
            className={`${rail
              ? "fixed max-w-[calc(100vw-60px)]"
              : "absolute right-0 top-full mt-2 max-h-[calc(100dvh-64px)] max-w-[min(22rem,calc(100vw-16px))] [&_.menu-row>svg]:h-3.5 [&_.menu-row>svg]:w-3.5 [&_.menu-row>svg]:text-[var(--text-3)]"
            }${rail ? " phone-rail-menu" : ""} z-[90] w-max min-w-56 overflow-y-auto rounded-[8px] border border-[var(--rule)] bg-[var(--paper)] p-1 shadow-[var(--shadow-popover)]`}
          >
            {canShare && !deviceFile ? shareRow : null}
            {/* Groups, each after a line as in Survey's export menu (#900):
                share, the PDF, PowerPoint, the plan saved back, the node
                list, then sending to another app. */}
            {canShare && !deviceFile ? <ShareMenuSeparator /> : null}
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
              startNow={printNow}
              inMenu
              onDone={() => setMenuOpen(false)}
            />
            {/* A file with no account: what works now comes first (#739). */}
            {canShare && deviceFile ? <ShareMenuSeparator /> : null}
            {canShare && deviceFile ? shareRow : null}
            {deviceFile ? null : (
              <SavePdfToOneDrive
                walkthroughId={walkthroughId}
                floors={floors}
                activeFloorId={activeFloorId}
                title={title}
              />
            )}
            {deviceFile ? null : (
              <SavePdfToGoogleDrive
                walkthroughId={walkthroughId}
                floors={floors}
                activeFloorId={activeFloorId}
                title={title}
              />
            )}
            {deviceFile ? null : <ShareMenuSeparator />}
            {deviceFile ? null : <PowerPointMenuItems walkthroughId={walkthroughId} title={title} floors={floors} activeFloorId={activeFloorId} onDone={() => setMenuOpen(false)} />}
            {deviceFile ? null : <SaveBackToOneDrive saveBack={saveBack} />}
            {deviceFile ? null : <ShareMenuSeparator />}
            {deviceFile ? null : (
              <div>
                <a
                  role="menuitem"
                  href={csvBusy ? undefined : `${csvUrl}?format=xlsx`}
                  download={!csvBusy}
                  tabIndex={csvBusy ? -1 : 0}
                  aria-disabled={csvBusy}
                  aria-busy={pendingFormat === "xlsx"}
                  onClick={downloadNodeList}
                  className="menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)]"
                >
                  {pendingFormat === "xlsx" ? <Spinner className="shrink-0" /> : <DownloadRowIcon />}
                  Download Excel (.xlsx)
                </a>
                <a
                  role="menuitem"
                  href={csvBusy ? undefined : csvUrl}
                  download={!csvBusy}
                  tabIndex={csvBusy ? -1 : 0}
                  aria-disabled={csvBusy}
                  aria-busy={pendingFormat === "csv"}
                  onClick={downloadNodeList}
                  className="menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)] aria-disabled:cursor-progress"
                >
                  {pendingFormat === "csv" ? <Spinner className="shrink-0" /> : <ListIcon className="h-4 w-4 shrink-0" />}
                  Download node list
                </a>
                {csvError ? <p role="alert" className="px-2.5 pb-1 text-xs text-[var(--danger-text)]">{csvError}</p> : null}
              </div>
            )}
            {deviceFile ? null : <SaveNodeListToOneDrive walkthroughId={walkthroughId} />}
            {deviceFile ? null : <SyncNodeListWithExcel sheet={sheet} title={title} />}
            {deviceFile || guestSession || editInvite ? null : <ShareMenuSeparator />}
            {deviceFile || guestSession || editInvite ? null : <SendToPlotMenuItem walkthroughId={walkthroughId} title={title} onDone={() => setMenuOpen(false)} />}
            <div aria-hidden="true" className="pointer-events-none sticky bottom-0 z-[1] h-0">
              <div
                data-testid="share-menu-more-below"
                data-shown={edges.below ? "true" : "false"}
                className={`absolute inset-x-0 -bottom-1.5 h-10 bg-gradient-to-t from-[var(--paper)] to-transparent transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)] ${edges.below ? "opacity-100" : "opacity-0"}`}
              />
            </div>
          </div>
        ) : null}
        <span className="inline-flex" data-tip="Share or export" data-tip-side={rail ? "right" : "below"}>
          <button
            type="button"
            ref={triggerRef}
            data-testid="viewer-share-button"
            aria-label={attention ? "Share or export: OneDrive needs you" : "Share or export"}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(event) => {
              setMenuOpen((open) => !open);
            }}
            className={`${rail ? PHONE_RAIL_BUTTON : TOP_BAR_BUTTON} relative`}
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
          name={title}
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          returnFocusRef={triggerRef}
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
      strokeWidth="1.5"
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
