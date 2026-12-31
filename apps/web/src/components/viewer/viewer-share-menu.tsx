"use client";

import { leavingProps, useExitPresence } from "./use-exit-presence";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { watchLightPopover } from "@/lib/dismiss-rules";
import type { FloorRecord } from "@/lib/walkthroughs";
import { nodeListFileName } from "@/lib/node-list-export";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx-content-type";
import { Spinner } from "@/components/spinner";
import { fileNameFrom, saveBlob } from "./export-download";
import { ExportPdfDialog } from "./export-pdf-dialog";
import { ExportPowerPointItem } from "./export-powerpoint-item";
import { PdfPrintItem } from "./pdf-print-item";
import { modalOpen } from "./fit-shortcut-keys";
import { exportPlans, walkExportName } from "./export-plans";
import { usePdfExport } from "./use-pdf-export";
import { ShareDrawer } from "./share-drawer";
import { ShareModal } from "./share-modal";
import { fetchWalkFile } from "@/lib/walk-file-source";
import { useGuestSession } from "@/lib/use-guest-session";
import { JobFileMenuItem } from "./job-file-menu-item";
import { SaveToDriveRows, type SaveDrive } from "./save-to-drive-rows";
import { lateWindow } from "@/components/late-window";
import { SendToAppDialog, type SendTarget } from "./send-to-app-dialog";
import { SendToAppRows } from "./send-to-app-rows";
import { SaveBackToOneDrive } from "./save-back-to-onedrive";
import { useFloorSaveBack } from "./use-floor-save-back";
import { SyncNodeListWithExcel } from "./sync-node-list-with-excel";
import { useNodeSheetSync } from "./use-node-sheet-sync";
import { useViewerSaveBack } from "./viewer-save-back";
import { askForAccount } from "@/lib/device-walkthrough/account-needed";
import { useIsDeviceFile, useViewerMode } from "./viewer-mode";
import { TOP_BAR_BUTTON } from "./top-bar-button";
import { PHONE_RAIL_BUTTON } from "./phone-rail-look";
import "./phone-rail.css";
import { useScrollEdges } from "./scroll-more-hint";
import { FilePdfRowIcon, CsvRowIcon, SHARE_MENU_ROW, ShareMenuSeparator, ShareRowIcon, ShareRowWords, ExcelRowIcon } from "./share-menu-icons";
import { shareReason } from "@/lib/walkthrough-lock-copy";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { unplannedFailureWords } from "@/lib/unplanned-failure-words";

// Loaded on first use: it brings the Microsoft and Google clients.
const SaveWalkToDrive = lateWindow(() => import("./save-walk-to-drive").then((m) => m.SaveWalkToDrive), "Couldn’t open the save window");

type Props = {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  /** "rail": the phone's left rail foot, where the same rows come up in the
   * Share drawer (share-drawer.tsx). */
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
  // The menu slides back up and fades on the menu exit time when it closes.
  const [menuShown, menuLeaving] = useExitPresence(menuOpen);
  const [shareOpen, setShareOpen] = useState(false);
  const pdf = usePdfExport({ walkthroughId, floors, activeFloorId, title, finishWhenClosed: true });
  const [exportOpen, setExportOpen] = useState(false);
  const [sendTo, setSendTo] = useState<SendTarget | null>(null);
  const [saveTo, setSaveTo] = useState<SaveDrive | null>(null);
  const csvPending = useRef(false);
  const [pendingFormat, setPendingFormat] = useState<"xlsx" | "csv" | null>(null);
  const csvBusy = pendingFormat !== null;
  const [csvError, setCsvError] = useState<{ excel: boolean; words: string } | null>(null);
  const csvUrl = `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/node-list`;

  async function exportNodeList(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (!menuOpen || csvPending.current || !event.currentTarget.href) return;
    const excel = new URL(event.currentTarget.href).searchParams.get("format") === "xlsx";
    csvPending.current = true;
    setPendingFormat(excel ? "xlsx" : "csv");
    setCsvError(null);
    const what = excel ? "Could not make the Excel file" : "Could not export the node list";
    try {
      const { response, notSent } = await fetchWalkFile(walkthroughId, excel ? "node-list?format=xlsx" : "node-list");
      if (response.status === 401) {
        setCsvError({ excel, words: excel ? "Sign in to export the Excel file." : "Sign in to export the node list." });
        return;
      }
      if (!response.ok || !response.headers.get("content-type")?.startsWith(excel ? XLSX_CONTENT_TYPE : "text/csv")) {
        setCsvError({ excel, words: failureWords(what, { status: response.status }) });
        return;
      }
      const filename = fileNameFrom(response.headers.get("content-disposition"))
        ?? nodeListFileName(title).replace(/\.csv$/, excel ? ".xlsx" : ".csv");
      saveBlob(await response.blob(), filename);
      showToast(`Exported ${filename}`, "success");
      if (notSent) showToast(notSent, "warn");
      setMenuOpen(false);
    } catch (caught) {
      setCsvError({ excel, words: unplannedFailureWords(what, caught) });
    } finally {
      csvPending.current = false;
      setPendingFormat(null);
    }
  }
  // A guest from a guest edit link edits but never shares.
  const guestSession = useGuestSession();
  // So does someone here through an Editor invite (#645).
  const viewer = useViewerMode();
  const editInvite = viewer.editInvite === true;
  // View only, by invite or by a public link: a file to keep or print, and
  // nothing that shares, sends, copies the walk or saves back over it.
  const viewOnly = viewer.mode === "readonly" && viewer.locked !== true;
  // With no account there is nothing the server would answer.
  const publicLink = viewer.sharedLink !== undefined;
  // A PDF opened with no account: Export PDF, Print and PowerPoint work, sharing asks
  // for an account, and there are no nodes to list.
  const deviceFile = useIsDeviceFile();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  // Ctrl+P (Cmd+P on a Mac) is Print here, as in Survey: the marked-up plan,
  // not the browser's picture of the app round it (#1059). It opens this menu
  // with Print running, so its progress and any error show where they always
  // do. A page with no PDF keeps the browser's own print. With Shift it is
  // Survey's Print a flattened copy: Print here always is one, from the PDF
  // the marks are drawn into.
  const [printNow, setPrintNow] = useState(false);
  const canPrint = !rail && exportPlans(floors, title).length > 0;
  useEffect(() => {
    if (!canPrint) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "p" || !(event.ctrlKey || event.metaKey) || event.altKey) return;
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
  useEffect(() => {
    if (!menuOpen) setPrintNow(false);
  }, [menuOpen]);
  const menuKeys = useMenuKeyboard({ open: menuOpen && !rail, menuRef, triggerRef, onClose: closeMenu });
  // On a short screen (a phone held sideways) the menu scrolls; a fade at its
  // foot says there are more rows, as no scrollbar shows (#729).
  const edges = useScrollEdges(menuRef, menuOpen && !rail);
  // Saving back and the Excel sync run with the viewer, once
  // (viewer-save-back.tsx), so they keep going wherever Share is drawn, or
  // when it is not. A menu used alone, with no viewer round it, runs its own.
  const viewerSaveBack = useViewerSaveBack();
  const ownSaveBack = useFloorSaveBack({ walkthroughId, floors, activeFloorId, title, enabled: !viewerSaveBack && !deviceFile && !viewOnly });
  const ownSheet = useNodeSheetSync({ walkthroughId, enabled: !viewerSaveBack && !deviceFile && !viewOnly });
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

  // The shared dismiss rules (lib/dismiss-rules.ts): a press outside closes
  // the menu and still does its job (R1), a press on the bare page only
  // closes it (R2), and Escape closes only the topmost layer (R5): with Save
  // to OneDrive's dialog up, Escape closes the dialog, then the menu.
  useEffect(() => {
    // The phone's drawer closes itself (components/phone-sheet).
    if (!menuOpen || rail) return undefined;
    return watchLightPopover({
      // A dialog a menu item opened (the live Excel workbook's) sits outside
      // the menu but belongs to it: closing the menu would close it too.
      contains: (target) =>
        Boolean(rootRef.current?.contains(target) || target.closest("[data-share-menu-dialog], .value-select-menu")),
      close: (_event, reason) => {
        setMenuOpen(false);
        if (reason === "escape") triggerRef.current?.focus({ preventScroll: true });
      },
    });
  }, [menuOpen, rail]);

  // Who the document is shared with is its owner's to change: someone invited
  // to edit sees Invite dimmed with the reason, as on Home and in Survey.
  // Sending it on stays with everyone who can edit it (SUITE-RULES, The Share menu).
  const canSend = !guestSession && !viewOnly;
  const inviteOff = editInvite ? shareReason([{ can_delete: false }]) : null;
  const cloudAndCopy = !deviceFile && !publicLink;
  const shareRow = (
    <button
      type="button"
      role="menuitem"
      aria-disabled={inviteOff ? true : undefined}
      onClick={() => {
        if (inviteOff) {
          showToast(inviteOff, "info");
          return;
        }
        setMenuOpen(false);
        if (deviceFile) askForAccount("sharing");
        else setShareOpen(true);
      }}
      className={`${SHARE_MENU_ROW} aria-disabled:opacity-50`}
    >
      <ShareRowIcon />
      <ShareRowWords words="Invite people or copy link…" />
      {deviceFile ? (
        <span className="ml-auto pl-3 text-[11px] text-[var(--ink-muted)]">Needs an account</span>
      ) : null}
    </button>
  );

  const sendRows = canSend && !deviceFile
    ? <SendToAppRows onPick={(app) => { setMenuOpen(false); setSendTo(app); }} />
    : null;
  const exportRows = (
    <>
      {pdf.canExport ? (
        <button
          type="button"
          role="menuitem"
          data-testid="pdf-export-button"
          className={SHARE_MENU_ROW}
          onClick={() => {
            setMenuOpen(false);
            setExportOpen(true);
          }}
        >
          <FilePdfRowIcon />
          <ShareRowWords words="Export PDF…" short="PDF" />
        </button>
      ) : null}
      <PdfPrintItem walkthroughId={walkthroughId} floors={floors} activeFloorId={activeFloorId} title={title}
        startNow={printNow} onDone={() => setMenuOpen(false)} />
      {publicLink ? null : (
        <ExportPowerPointItem walkthroughId={walkthroughId} title={title} floors={floors} activeFloorId={activeFloorId}
          onDone={() => setMenuOpen(false)} />
      )}
      {cloudAndCopy ? (
        <>
          <a
            role="menuitem"
            href={csvBusy ? undefined : `${csvUrl}?format=xlsx`}
            download={!csvBusy}
            tabIndex={csvBusy ? -1 : 0}
            aria-disabled={csvBusy}
            aria-busy={pendingFormat === "xlsx"}
            onClick={exportNodeList}
            className={`${SHARE_MENU_ROW} aria-disabled:cursor-progress`}
          >
            {pendingFormat === "xlsx" ? <Spinner className="shrink-0" /> : <ExcelRowIcon />}
            <ShareRowWords words="Export Excel (.xlsx)" short="Excel" />
          </a>
          {csvError?.excel ? <p role="alert" className="px-2.5 pb-1 text-xs text-[var(--danger-text)]">{csvError.words}</p> : null}
          <a
            role="menuitem"
            href={csvBusy ? undefined : csvUrl}
            download={!csvBusy}
            tabIndex={csvBusy ? -1 : 0}
            aria-disabled={csvBusy}
            aria-busy={pendingFormat === "csv"}
            onClick={exportNodeList}
            className={`${SHARE_MENU_ROW} aria-disabled:cursor-progress`}
          >
            {pendingFormat === "csv" ? <Spinner className="shrink-0" /> : <CsvRowIcon />}
            <ShareRowWords words="Export node list (.csv)" short="Node list" />
          </a>
          {csvError && !csvError.excel ? <p role="alert" className="px-2.5 pb-1 text-xs text-[var(--danger-text)]">{csvError.words}</p> : null}
        </>
      ) : null}
    </>
  );
  const driveRows = cloudAndCopy ? <SaveToDriveRows onPick={(drive) => { setMenuOpen(false); setSaveTo(drive); }} /> : null;
  const linkedRows = cloudAndCopy && !viewOnly ? (
    <>
      <SaveBackToOneDrive saveBack={saveBack} />
      <SyncNodeListWithExcel sheet={sheet} title={title} />
    </>
  ) : null;
  const copyRow = cloudAndCopy && canSend
    ? <JobFileMenuItem walkthroughId={walkthroughId} title={title} onDone={() => setMenuOpen(false)} />
    : null;

  return (
    <>
      {rail ? (
        <ShareDrawer
          open={menuOpen}
          onClose={closeMenu}
          share={canSend ? shareRow : null}
          send={sendRows}
          exports={exportRows}
          drives={driveRows}
          rest={linkedRows || copyRow ? <>{linkedRows}{copyRow}</> : null}
        />
      ) : null}
      <div ref={rootRef} className="relative flex">
        {menuShown && !rail ? (
          <div
            ref={menuRef}
            onKeyDown={menuKeys}
            role={menuLeaving ? undefined : "menu"}
            aria-label={menuLeaving ? undefined : "Share or export"}
            data-rail-menu=""
            data-menu-motion=""
            {...leavingProps(menuLeaving)}
            // Opens down from the top bar, right edges lined up, as Survey's
            // export menu does. A short screen scrolls the menu, not the page.
            // As wide as its longest row, as Survey's, so no label wraps
            // (#900); never wider than the screen.
            data-placement={placement}
            className="absolute right-0 top-full mt-1.5 max-h-[calc(100dvh-64px)] max-w-[min(22rem,calc(100vw-16px))] [&_.menu-row>svg:not([data-logo])]:h-3.5 [&_.menu-row>svg:not([data-logo])]:w-3.5 [&_.menu-row>svg]:text-[var(--text-3)] [&_.menu-row>[data-logo]]:-m-px z-[90] w-max min-w-56 overflow-y-auto rounded-[8px] border border-[var(--rule)] bg-[var(--paper)] p-1 shadow-[var(--shadow-popover)]"
          >
            {/* One order in all three apps, a thin line between groups: share,
                send to another app, the files, the clouds, the job file. */}
            {canSend ? shareRow : null}
            {canSend ? <ShareMenuSeparator /> : null}
            {sendRows}
            {sendRows ? <ShareMenuSeparator /> : null}
            {exportRows}
            {cloudAndCopy ? (
              <>
                {/* Empty with the clouds off: its line goes with it. */}
                <ShareMenuSeparator />
                {/* As wide as its longest row can be, so the menu holds still when a row's words change. */}
                <div data-share-menu-group="" className="min-w-[234px]">
                  {driveRows}
                  {linkedRows}
                </div>
                {canSend ? <ShareMenuSeparator /> : null}
                {copyRow}
              </>
            ) : null}
            <div aria-hidden="true" className="pointer-events-none sticky bottom-0 z-[1] h-0">
              <div
                data-testid="share-menu-more-below"
                data-shown={edges.below ? "true" : "false"}
                className={`absolute inset-x-0 -bottom-1 h-10 bg-gradient-to-t from-[var(--paper)] to-transparent transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)] ${edges.below ? "opacity-100" : "opacity-0"}`}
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
            onClick={(_event) => {
              // What failed last time is not news the next time it opens.
              if (!menuOpen) setCsvError(null);
              setMenuOpen((open) => !open);
            }}
            className={`${rail ? PHONE_RAIL_BUTTON : TOP_BAR_BUTTON} relative`}
          >
            <ShareRowIcon />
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
      {exportOpen ? (
        <ExportPdfDialog
          walkthroughId={walkthroughId}
          fileName={walkExportName(floors, title)}
          progress={pdf.progress}
          busy={pdf.status === "working"}
          error={pdf.status === "error" ? pdf.error : null}
          onExport={(choice) => pdf.exportWalk("download", choice)}
          onClose={() => {
            setExportOpen(false);
            triggerRef.current?.focus({ preventScroll: true });
          }}
        />
      ) : null}
      {saveTo ? (
        <SaveWalkToDrive
          drive={saveTo}
          walkthroughId={walkthroughId}
          floors={floors}
          activeFloorId={activeFloorId}
          title={title}
          onClose={() => {
            setSaveTo(null);
            triggerRef.current?.focus({ preventScroll: true });
          }}
        />
      ) : null}
      {sendTo ? (
        <SendToAppDialog
          walkthroughId={walkthroughId}
          title={title}
          target={sendTo}
          onLateNews={(words, kind) => showToast(words, kind === "warning" ? "warn" : kind)}
          onClose={() => {
            setSendTo(null);
            triggerRef.current?.focus({ preventScroll: true });
          }}
        />
      ) : null}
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
