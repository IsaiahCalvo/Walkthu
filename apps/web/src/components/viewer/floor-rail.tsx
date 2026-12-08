"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { beginPanelGlide } from "@/lib/panel-glide";
import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";
import {
  deriveSheetEntries,
  type RailSearchResult,
} from "./floor-rail-model";
import { BookmarksPanel } from "./floor-rail-bookmarks-panel";
import { LayersPanel } from "./floor-rail-layers-panel";
import { CommentsPanel } from "./floor-rail-comments-panel";
import { MarkupsPanel } from "./floor-rail-markups-panel";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { ImportedCommentTarget } from "@/lib/annotation-comments";
import type { MarkupRow } from "./markups/markups-model";
import { RailIcon, type RailIconName } from "./floor-rail-icons";
import { SearchPanel } from "./floor-rail-search-panel";
import { SheetsPanel, type SheetPageActions } from "./floor-rail-sheets-panel";
import type { PageOrderReference } from "@/lib/page-order";
import { useFloorRailThumbnails } from "./use-floor-rail-thumbnails";
import { isPhoneWidth, usePhoneWidth } from "./use-phone-width";
import { usePhoneSheetEscape } from "./use-phone-sheet-escape";
import { useViewerMode } from "./viewer-mode";
import { SyncStatusRailFoot } from "./sync-status-rail";
import { SidePanelActionsProvider, SidePanelHead } from "./side-panel-head";
import { takeRailToReopen } from "./viewer-session";
import { PANEL_EXIT_MS, useExitPresence } from "./use-exit-presence";
import { railHoldsOpenWidth } from "./use-rail-edge-glide";
import { viewerScopeFor } from "./viewer-scope";
import {
  SIDE_OPEN_WIDTH,
  SIDE_STRIP_BUTTON,
  SIDE_STRIP_SHORT_SCREEN,
  SIDE_STRIP_TABS,
  SIDE_STRIP_WIDTH,
} from "./side-rail-look";

type Props = {
  walkthroughId: string;
  floors: FloorRecord[];
  nodes: NodeRecord[];
  pdfPageCounts: Record<string, number>;
  activePageKey: string | null;
  searchResults: RailSearchResult[];
  activeSearchResultId: string | null;
  onSearchResultsChange: (results: RailSearchResult[]) => void;
  onActiveSearchResultChange: (id: string | null) => void;
  onJump: (floorId: string, pageIndex: number) => void;
  onJumpToSearchResult: (result: RailSearchResult) => void;
  onOpenMarkup?: (row: MarkupRow) => void;
  onOpenImportedComment?: (target: ImportedCommentTarget) => void;
  footerAction?: ReactNode;
  pageOrder?: readonly PageOrderReference[];
  pageActions?: SheetPageActions;
};

type RailTabId = "sheets" | "search" | "bookmarks" | "markups" | "layers" | "comments";

const FONT_FAMILY =
  "var(--font-geist-sans), system-ui, sans-serif";
const RAIL_ACCENT = "var(--accent)";

const tabs: Array<{ id: RailTabId; label: string; icon: RailIconName }> = [
  { id: "sheets", label: "Pages", icon: "pages" },
  { id: "search", label: "Search", icon: "search" },
  { id: "bookmarks", label: "Bookmarks", icon: "bookmark" },
  { id: "markups", label: "Annotations", icon: "markups" },
];
const commentsTab = { id: "comments" as const, label: "Comments", icon: "comment" as const };
const layersTab = { id: "layers" as const, label: "Layers", icon: "layers" as const };


/**
 * The panel opens and shuts by sliding out from under the strip while its
 * contents hold still, so only its right edge moves (SUITE-RULES Motion:
 * transform, not width or clip). Both moves are translates, which the
 * browser runs off the main thread like the drawing's glide beside it, so
 * the edge and the drawing keep in step even while the panel's pages
 * mount (#958). A clip-path glide waited on the main thread and fell a
 * frame or two behind. It starts shut each time it is drawn
 * (@starting-style) and glides on the panel time, which Reduce motion sets
 * to 0. Only above a phone: there the whole rail slides (globals.css,
 * [data-phone-rail]). 320px is the panel's width (SIDE_PANEL_WIDTH).
 */
const PANEL_SLIDE = {
  open: "transition-[translate] duration-[var(--motion-panel)] ease-[var(--ease-out)] sm:[translate:0px_0px] sm:starting:[translate:-320px_0px]",
  shut: "transition-[translate] duration-[var(--motion-panel)] ease-[var(--ease-out)] sm:[translate:-320px_0px]",
};
const PANEL_CONTENTS_HOLD = {
  open: "transition-[translate] duration-[var(--motion-panel)] ease-[var(--ease-out)] sm:[translate:0px_0px] sm:starting:[translate:320px_0px]",
  shut: "transition-[translate] duration-[var(--motion-panel)] ease-[var(--ease-out)] sm:[translate:320px_0px]",
};
export function FloorRail({
  walkthroughId,
  floors,
  nodes,
  pdfPageCounts,
  activePageKey,
  searchResults,
  activeSearchResultId,
  onSearchResultsChange,
  onActiveSearchResultChange,
  onJump,
  onJumpToSearchResult,
  onOpenMarkup,
  onOpenImportedComment,
  footerAction,
  pageOrder,
  pageActions,
}: Props) {
  const entries = useMemo(
    () => deriveSheetEntries(floors, nodes, pdfPageCounts, pageOrder),
    [floors, nodes, pdfPageCounts, pageOrder],
  );
  const layersOn = useWebFeatureOn("layers");
  // Comments live in an account; a PDF kept on this device has none.
  const { deviceFile, mode } = useViewerMode();
  const commentsOn = !deviceFile && mode === "edit";
  const syncStatusOn = useWebFeatureOn("sync-status") && !deviceFile && mode === "edit";
  const railTabs = [...tabs, ...(commentsOn ? [commentsTab] : []), ...(layersOn ? [layersTab] : [])];
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [activeTab, setActiveTab] = useState<RailTabId>("sheets");
  const [headActions, setHeadActions] = useState<HTMLDivElement | null>(null);
  const isPhone = usePhoneWidth();
  // A plan file added from the Pages panel reloads the page; open that panel
  // again so the new pages show where they were added (Walkthu #358).
  useEffect(() => {
    const tab = takeRailToReopen(walkthroughId);
    if (!tab || !railTabs.some((one) => one.id === tab)) return;
    queueMicrotask(() => {
      setActiveTab(tab as RailTabId);
      setIsCollapsed(false);
    });
    // Once per walk: the tab list is read only to check the saved tab still exists.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkthroughId]);
  // On a phone the open rail covers the sheet, so picking a place in it
  // closes the rail to show that place.
  const showComments = useCallback(() => {
    setIsCollapsed(false);
    setActiveTab("comments");
  }, []);
  const closeOnPhone = () => {
    if (isPhoneWidth()) setIsCollapsed(true);
  };
  const jump = (floorId: string, pageIndex: number) => {
    onJump(floorId, pageIndex);
    closeOnPhone();
  };
  const jumpToSearchResult = (result: RailSearchResult) => {
    onJumpToSearchResult(result);
    closeOnPhone();
  };
  const { caches, thumbnails, handleThumbnailVisible } = useFloorRailThumbnails({
    floors,
  });
  // The panel's contents stay drawn (and inert) while it closes, so the rail
  // folds shut over them instead of cutting to an empty frame. The phone
  // toggle stays under the rail while the rail slides in over it.
  const [panelShown, panelLeaving] = useExitPresence(!isCollapsed, PANEL_EXIT_MS);
  const [toggleShown] = useExitPresence(isCollapsed, PANEL_EXIT_MS);
  // Neither the slot nor the rail animates its width (SUITE-RULES Motion).
  // The slot takes its new width at once and the drawing column beside it
  // glides over from its old place (lib/panel-glide.ts); the panel's right
  // edge slides out from under the strip (PANEL_SLIDE).
  const slotRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLElement | null>(null);
  const closeSheet = useCallback(() => setIsCollapsed(true), [setIsCollapsed]);
  usePhoneSheetEscape({
    open: !isCollapsed,
    sheetRef: railRef,
    onClose: closeSheet,
    reopenTestId: "phone-left-rail-toggle",
  });
  const slotWasCollapsed = useRef(isCollapsed);
  useLayoutEffect(() => {
    const wasCollapsed = slotWasCollapsed.current;
    slotWasCollapsed.current = isCollapsed;
    const slot = slotRef.current;
    // On a phone the slot stays 0 wide and the rail floats over the drawing.
    if (wasCollapsed === isCollapsed || !slot || isPhone) return;
    // React already gave the slot its new width: put the old one back for
    // one measure, so the column beside it knows where it was drawn.
    slot.style.width = `${wasCollapsed ? SIDE_STRIP_WIDTH : SIDE_OPEN_WIDTH}px`;
    const glide = beginPanelGlide(viewerScopeFor(slot));
    slot.style.width = "";
    glide?.play();
  }, [isCollapsed, isPhone]);

  if (entries.length === 0) return null;

  const actionsFor = (id: RailTabId) => (activeTab === id ? headActions : null);
  const activeLabel = railTabs.find((tab) => tab.id === activeTab)?.label ?? "";
  const pickTab = (id: RailTabId) => {
    // Survey's strip: a tap on the open tab's icon closes its panel.
    if (!isCollapsed && activeTab === id) {
      setIsCollapsed(true);
      return;
    }
    setActiveTab(id);
    setIsCollapsed(false);
  };

  return (
    // The slot holds the rail's place in the row. On a phone it stays 48 px
    // while the open panel floats over the canvas (368 px of a 390 px screen
    // would leave the sheet a sliver). Open, it also sits above the pinned
    // tools bar (z-75), which would otherwise cover the strip's footer tools.
    // So does an open share menu, which on a small phone reaches over that bar.
    // On a phone it stays above the right rail's corner button (z-90)
    // until it slides out, so that button cannot cover the close button.
    <div
      ref={slotRef}
      data-testid="floor-rail-slot"
      className={`relative z-50 has-[[data-rail-menu]]:z-[80] h-full shrink-0 ${
        isCollapsed ? "w-12 max-sm:w-0" : "w-[368px] max-sm:w-0"
      }`}
      style={isPhone && panelShown ? { zIndex: 91 } : undefined}
    >
    {toggleShown ? (
      <button
        type="button"
        data-testid="phone-left-rail-toggle"
        aria-label="Open pages and panels"
        onClick={() => setIsCollapsed(false)}
        className="pointer-events-auto absolute left-2 top-2 z-[65] hidden h-11 w-11 items-center justify-center rounded-[8px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] text-[var(--text-secondary)] shadow-[var(--shadow-float)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] max-sm:inline-flex"
      >
        <RailIcon name="pages" size={20} color="currentColor" />
      </button>
    ) : null}
    <aside
      ref={railRef}
      data-testid="floor-rail"
      data-open={!isCollapsed}
      // Phone: the rail slides in from the left and back out (globals.css,
      // [data-phone-rail]); it hides only once it is off screen.
      data-phone-rail="left"
      data-leaving={panelLeaving ? "" : undefined}
      // z-50 (on the slot) so the rail paints OVER the pin popup (popup is
      // z-10 and lives in the sibling `[data-popup-portal]` container; the
      // popup is intentionally allowed to extend leftward into rail
      // territory and be visually covered).
      // No fill of its own above a phone: the strip and the panel bring
      // theirs. Its left edge cuts off the panel while it waits under the
      // strip (PANEL_SLIDE); the other three sides reach far out, so menus
      // are never cut.
      className={`absolute inset-y-0 left-0 flex h-full max-w-[100vw] max-sm:bg-[var(--bg-chrome)] sm:[clip-path:inset(-9999px_-9999px_-9999px_0px)] ${
        isCollapsed && !panelLeaving ? "max-sm:hidden" : "max-sm:shadow-[8px_0_24px_rgba(0,0,0,0.45)]"
      }`}
      style={{
        width: railHoldsOpenWidth(!isCollapsed, panelLeaving) ? `${SIDE_OPEN_WIDTH}px` : `${SIDE_STRIP_WIDTH}px`,
        fontFamily: FONT_FAMILY,
      }}
    >
      <div
        className={`relative z-[1] flex h-full w-12 shrink-0 flex-col border-r border-[var(--rule)] bg-[var(--bg-chrome)] ${SIDE_STRIP_SHORT_SCREEN}`}
      >
        <div className={`${SIDE_STRIP_TABS} shrink-0`}>
          {railTabs.map((tab) => {
            const isOpen = !isCollapsed && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => pickTab(tab.id)}
                aria-label={tab.label}
                aria-pressed={isOpen}
                data-tip={tab.label}
                data-tip-side="right"
                className={SIDE_STRIP_BUTTON}
              >
                <RailIcon name={tab.icon} size={20} color={isOpen ? RAIL_ACCENT : "var(--text-secondary)"} />
              </button>
            );
          })}
        </div>
        {footerAction || syncStatusOn ? (
          <div className="mt-auto shrink-0 border-t border-[var(--rule)] bg-[var(--bg-chrome)] p-1">
            {/* The line between the foot's buttons and the sync status shows
                only when a button is there: footerAction can render only
                layers, and then the foot's own top line is the one line
                (#971, as Survey's rail foot). */}
            {footerAction ? (
              <div
                data-rail-foot-actions=""
                className={
                  syncStatusOn
                    ? "border-[var(--rule)] has-[button]:mb-1 has-[button]:border-b has-[button]:pb-1"
                    : undefined
                }
              >
                {footerAction}
              </div>
            ) : null}
            {/* Flag "sync-status": Survey's sync status at the rail's foot. */}
            {syncStatusOn ? <SyncStatusRailFoot walkthroughId={walkthroughId} /> : null}
          </div>
        ) : null}
      </div>

      {/* The panel stays mounted while closed: the Comments panel listens
          for requests to open it. Its contents keep the full panel width
          while the rail widens or narrows, so nothing rewraps mid-glide; the
          outer box clips them. */}
          <div
            data-testid="floor-rail-panel"
            data-panel-glide-sync=""
            inert={panelLeaving || undefined}
            className={`${panelShown ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-r border-[var(--rule)] bg-[var(--bg-chrome)] ${
              panelLeaving ? PANEL_SLIDE.shut : PANEL_SLIDE.open
            }`}
          >
          <div
            data-panel-glide-sync=""
            className={`flex min-h-0 w-full flex-1 flex-col sm:w-[320px] sm:shrink-0 ${
              panelLeaving ? PANEL_CONTENTS_HOLD.shut : PANEL_CONTENTS_HOLD.open
            }`}
          >
            <SidePanelHead
              title={activeLabel}
              onClose={() => setIsCollapsed(true)}
              closeLabel={`Close ${activeLabel}`}
              actionsRef={setHeadActions}
            />
            <div className={activeTab === "sheets" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <SheetsPanel
                entries={entries}
                activePageKey={activePageKey}
                thumbnails={thumbnails}
                onThumbnailVisible={handleThumbnailVisible}
                onJump={jump}
                pageActions={pageActions}
              />
            </div>
            <div className={activeTab === "search" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <SearchPanel
                visible={!isCollapsed && activeTab === "search"}
                entries={entries}
                searchResults={searchResults}
                activeSearchResultId={activeSearchResultId}
                onSearchResultsChange={onSearchResultsChange}
                onActiveSearchResultChange={onActiveSearchResultChange}
                onJumpToSearchResult={jumpToSearchResult}
                pdfCache={caches.pdf}
                pageTextCache={caches.pageText}
              />
            </div>
            <div className={activeTab === "bookmarks" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <SidePanelActionsProvider value={actionsFor("bookmarks")}>
                <BookmarksPanel
                  key={walkthroughId}
                  walkthroughId={walkthroughId}
                  entries={entries}
                  activePageKey={activePageKey}
                  onJump={jump}
                />
              </SidePanelActionsProvider>
            </div>
            <div className={activeTab === "markups" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <MarkupsPanel
                walkthroughId={walkthroughId}
                entries={entries}
                isActive={activeTab === "markups"}
                onOpenMarkup={(row) => {
                  if (onOpenMarkup) onOpenMarkup(row);
                  else if (row.floorId) onJump(row.floorId, row.pageIndex);
                  closeOnPhone();
                }}
              />
            </div>
            {commentsOn ? (
              <div className={activeTab === "comments" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
                <SidePanelActionsProvider value={actionsFor("comments")}>
                <CommentsPanel
                  walkthroughId={walkthroughId}
                  entries={entries}
                  activePageKey={activePageKey}
                  canWrite={Boolean(pageActions)}
                  isActive={!isCollapsed && activeTab === "comments"}
                  onOpenMarkup={(row) => {
                    if (onOpenMarkup) onOpenMarkup(row);
                    else if (row.floorId) onJump(row.floorId, row.pageIndex);
                    closeOnPhone();
                  }}
                  onOpenImportedComment={(target) => {
                    if (onOpenImportedComment) onOpenImportedComment(target);
                    else onJump(target.floorId, target.pageIndex);
                    closeOnPhone();
                  }}
                  onJump={jump}
                  onRequestShow={showComments}
                />
                </SidePanelActionsProvider>
              </div>
            ) : null}
            {layersOn ? (
              <div className={activeTab === "layers" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
                <LayersPanel walkthroughId={walkthroughId} readOnly={!pageActions} />
              </div>
            ) : null}
          </div>
          </div>
    </aside>
    </div>
  );
}
