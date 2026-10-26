"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";
import {
  deriveSheetEntries,
  type RailSearchResult,
  type SheetEntry,
} from "./floor-rail-model";
import {useViewerActiveState} from "./viewer-active-state";
import {shouldIgnoreViewerHotkeyTarget} from "./viewer-hotkeys";
import {openKeyboardShortcuts} from "./shortcut-help";
import {HistoryPanel} from "./floor-rail-history-panel";
import { BookmarksPanel } from "./floor-rail-bookmarks-panel";
import { SurveyIcon } from "./survey/SurveyIcon";
import { RailPanelHeader, useRailPanelMotion } from "./rail-panel-chrome";
import { useTooltip } from "./survey/tabs/Tooltip";
import { SearchPanel } from "./floor-rail-search-panel";
import { SheetsPanel } from "./floor-rail-sheets-panel";
import { useFloorRailThumbnails } from "./use-floor-rail-thumbnails";

type Props = {
  walkthroughId: string;
  sheetEntries?: SheetEntry[];
  onPageOrderChange?: (keys: string[]) => Promise<boolean>;
  onPageAction?: (action:string, keys:string[],anchor?:string) => Promise<boolean>;
  pageOrderPending?: boolean;
  pageOrderError?: string | null;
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
  footerAction?: ReactNode;
  syncStatus?: ReactNode;
};

type RailTabId = "sheets" | "search" | "bookmarks" | "history";

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif';
const RAIL_ACCENT = "var(--accent)";
const RAIL_TEXT_MUTED = "var(--text-secondary)";

const tabs: Array<{ id: RailTabId; label: string; icon: string }> = [
  { id: "sheets", label: "Pages", icon: "pages" },
  { id: "search", label: "Search Text", icon: "search" },
  { id: "bookmarks", label: "Bookmarks", icon: "bookmark" },
  { id: "history", label: "History", icon: "history" },
];

export function FloorRail({
  walkthroughId,
  sheetEntries,
  onPageOrderChange,
  onPageAction,
  pageOrderPending,
  pageOrderError,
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
  footerAction,
  syncStatus,
}: Props) {
  const entries = useMemo(
    () => sheetEntries ?? deriveSheetEntries(floors, nodes, pdfPageCounts),
    [floors, nodes, pdfPageCounts, sheetEntries],
  );
  const viewer=useViewerActiveState();
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [activeTab, setActiveTab] = useState<RailTabId>("sheets");
  const tip = useTooltip();
  const railRef = useRef<HTMLElement>(null);
  const [bookmarksHeadHost, setBookmarksHeadHost] = useState<HTMLDivElement | null>(null);
  const { leaving, layoutOpen } = useRailPanelMotion(!isCollapsed);
  const [hasOpened, setHasOpened] = useState(false);
  const title = activeTab === "search" ? "Search text" : tabs.find(tab => tab.id === activeTab)!.label;
  const { caches, thumbnails, handleThumbnailVisible } = useFloorRailThumbnails({
    floors,
  });


  useEffect(()=>{
    if(!viewer.isActive||viewer.walkthroughId!==walkthroughId)return;
    const keydown=(event:KeyboardEvent)=>{if(event.defaultPrevented||!(event.metaKey||event.ctrlKey)||event.altKey||event.shiftKey||event.key.toLowerCase()!=="f"||shouldIgnoreViewerHotkeyTarget(event.target))return;event.preventDefault();setActiveTab("search");setIsCollapsed(false);setHasOpened(true);queueMicrotask(()=>{const input=railRef.current?.querySelector<HTMLInputElement>('input[aria-label="Search text in PDF"]');input?.focus({preventScroll:true});input?.select();});};
    window.addEventListener("keydown",keydown);return()=>window.removeEventListener("keydown",keydown);
  },[viewer.isActive,viewer.walkthroughId,walkthroughId]);
  return (
    <aside
      ref={railRef}
      data-testid="floor-rail"
      data-open={!isCollapsed}
      // Keep the rail above pin popups (popup is z-10
      // and lives in the sibling `[data-popup-portal]` container; the popup
      // is intentionally allowed to extend leftward into rail territory and
      // be visually covered).
      className="survey-controls absolute inset-y-0 left-0 z-[110] flex h-full shrink-0 flex-col border-r border-[var(--border-1)] bg-transparent pointer-events-none"
      style={{
        width: layoutOpen ? "308px" : "48px",
        fontFamily: FONT_FAMILY,
      }}
    >
      {hasOpened ? (
        <div id={`floor-rail-panel-${walkthroughId}`} hidden={!layoutOpen} inert={isCollapsed} data-leaving={leaving} className="viewer-rail-panel pointer-events-auto absolute inset-y-0 left-12 flex w-[260px] min-h-0 flex-col overflow-hidden border-l border-[var(--border-1)] bg-[var(--bg-chrome)]">
          <RailPanelHeader title={title} onClose={fromKeyboard => {
            setIsCollapsed(true);
            if (fromKeyboard) railRef.current?.querySelector<HTMLButtonElement>(`button[aria-label="${tabs.find(tab => tab.id === activeTab)!.label}"]`)?.focus();
          }}>
            <div ref={setBookmarksHeadHost} hidden={activeTab !== "bookmarks"} />
          </RailPanelHeader>
          <div className={activeTab === "sheets" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
            <SheetsPanel
              entries={entries}
              activePageKey={activePageKey}
              thumbnails={thumbnails}
              onThumbnailVisible={handleThumbnailVisible}
              onJump={onJump}
              onOrderChange={onPageOrderChange}
              onPageAction={onPageAction}
              pending={pageOrderPending}
              error={pageOrderError}
            />
          </div>
          <div className={activeTab === "search" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
            <SearchPanel
              isOpen={activeTab === "search" && !isCollapsed}
              entries={entries}
              searchResults={searchResults}
              activeSearchResultId={activeSearchResultId}
              onSearchResultsChange={onSearchResultsChange}
              onActiveSearchResultChange={onActiveSearchResultChange}
              onJumpToSearchResult={onJumpToSearchResult}
              pdfCache={caches.pdf}
              pageTextCache={caches.pageText}
            />
          </div>
          <div className={activeTab === "history"?"flex min-h-0 flex-1 flex-col":"hidden"}><HistoryPanel walkthroughId={walkthroughId} entries={entries} onJump={onJump}/></div>
          <div className={activeTab === "bookmarks" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
            <BookmarksPanel
              key={walkthroughId}
              headerHost={bookmarksHeadHost}
              walkthroughId={walkthroughId}
              entries={entries}
              activePageKey={activePageKey}
              onJump={onJump}
            />
          </div>
        </div>
      ) : null}
      <div className="pointer-events-auto absolute inset-y-0 left-0 z-[1] flex w-12 flex-col bg-[var(--bg-chrome)]">
        <div className="relative flex flex-col gap-1 p-2">
          {tabs.filter(tab=>tab.id!=="history").map((tab) => {
            const isActive = !isCollapsed && activeTab === tab.id;
            return (
            <div
              key={tab.id}
              className="relative"
            >
              <button
                type="button"
                {...tip(tab.label, "right")}
                aria-controls={isActive ? `floor-rail-panel-${walkthroughId}` : undefined}
                onClick={() => {
                  setHasOpened(true);
                  setIsCollapsed(!isCollapsed && isActive);
                  setActiveTab(tab.id);
                }}
                className="flex h-10 w-full items-center justify-center rounded-md p-0 hover:bg-[var(--bg-elev-2)]"
                aria-label={tab.label}
                aria-expanded={!isCollapsed && isActive}
              >
                <SurveyIcon name={tab.icon} size={18} color={isActive ? RAIL_ACCENT : RAIL_TEXT_MUTED} />
              </button>

            </div>
            );
          })}
        </div>
        {footerAction || syncStatus ? (
          <div className="mt-auto border-t border-[var(--border-1)] bg-[var(--bg-chrome)] p-1">
            <button type="button" aria-label="Keyboard shortcuts" onClick={openKeyboardShortcuts} className="chrome-icon-btn flex h-10 w-full items-center justify-center text-[var(--text-muted)]" {...tip("Keyboard shortcuts","right")}><SurveyIcon name="keyboard" size={18}/></button><div className="flex justify-center">{syncStatus}</div><button type="button" aria-label="History" aria-expanded={!isCollapsed&&activeTab==="history"} onClick={()=>{setHasOpened(true);setActiveTab("history");setIsCollapsed(!isCollapsed&&activeTab==="history");}} className="mx-auto flex h-6 w-6 items-center justify-center text-[var(--text-muted)]" {...tip("History","right")}><SurveyIcon name="history" size={14}/></button>{footerAction}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
