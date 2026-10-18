"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";
import {
  deriveSheetEntries,
  type RailSearchResult,
  type SheetEntry,
} from "./floor-rail-model";
import { BookmarksPanel } from "./floor-rail-bookmarks-panel";
import { RailIcon, type RailIconName } from "./floor-rail-icons";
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
};

type RailTabId = "sheets" | "search" | "bookmarks";

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif';
const RAIL_ACCENT = "var(--accent)";
const RAIL_TEXT_MUTED = "var(--text-muted)";

const tabs: Array<{ id: RailTabId; label: string; icon: RailIconName }> = [
  { id: "sheets", label: "Sheets", icon: "pages" },
  { id: "search", label: "Search Text", icon: "search" },
  { id: "bookmarks", label: "Bookmarks", icon: "bookmark" },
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
}: Props) {
  const entries = useMemo(
    () => sheetEntries ?? deriveSheetEntries(floors, nodes, pdfPageCounts),
    [floors, nodes, pdfPageCounts, sheetEntries],
  );
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [activeTab, setActiveTab] = useState<RailTabId>("sheets");
  const [hoveredTabId, setHoveredTabId] = useState<RailTabId | null>(null);
  const visibleHoveredTabId = isCollapsed ? hoveredTabId : null;
  const { caches, thumbnails, handleThumbnailVisible } = useFloorRailThumbnails({
    floors,
  });

  if (entries.length === 0) return null;

  return (
    <aside
      data-testid="floor-rail"
      data-open={!isCollapsed}
      // Keep the rail above pin popups (popup is z-10
      // and lives in the sibling `[data-popup-portal]` container; the popup
      // is intentionally allowed to extend leftward into rail territory and
      // be visually covered).
      className="absolute inset-y-0 left-0 z-[110] flex h-full shrink-0 flex-col border-r border-[var(--border-1)] bg-[var(--bg-chrome)] transition-[width] duration-200 ease-out"
      style={{
        width: isCollapsed ? "48px" : "272px",
        fontFamily: FONT_FAMILY,
      }}
    >
      {!isCollapsed ? (
        <div className="absolute inset-y-0 left-12 right-0 flex min-h-0 flex-col overflow-hidden border-l border-[var(--border-1)] bg-[var(--bg-chrome)]">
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
          <div className={activeTab === "bookmarks" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
            <BookmarksPanel
              key={walkthroughId}
              walkthroughId={walkthroughId}
              entries={entries}
              activePageKey={activePageKey}
              onJump={onJump}
            />
          </div>
        </div>
      ) : null}
      <div className="absolute inset-y-0 left-0 flex w-12 flex-col bg-[var(--bg-chrome)]">
        <div className="relative flex flex-col gap-1 p-2">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
            <div
              key={tab.id}
              className="relative"
              onMouseEnter={() => setHoveredTabId(tab.id)}
              onMouseLeave={() => setHoveredTabId(null)}
            >
              <button
                type="button"
                onClick={() => {
                  setHoveredTabId(null);
                  setIsCollapsed(!isCollapsed && isActive);
                  setActiveTab(tab.id);
                }}
                className="flex h-10 w-full items-center justify-center rounded-md p-0 hover:bg-[var(--bg-elev-2)]"
                aria-label={tab.label}
                aria-expanded={!isCollapsed && isActive}
              >
                <RailIcon name={tab.icon} size={23} color={isActive ? RAIL_ACCENT : RAIL_TEXT_MUTED} />
              </button>
              {visibleHoveredTabId === tab.id ? (
                <div className="pointer-events-none absolute left-full top-1/2 z-[1000] ml-2 -translate-y-1/2 whitespace-nowrap rounded border border-[var(--border-1)] bg-[var(--bg-chrome)] px-[10px] py-[6px] text-[12px] text-[var(--text-primary)] shadow-[0_2px_8px_rgba(0,0,0,0.3)]">
                  {tab.label}
                </div>
              ) : null}
            </div>
            );
          })}
        </div>
        {footerAction ? (
          <div className="mt-auto border-t border-[var(--border-1)] bg-[var(--bg-chrome)] p-1">
            {footerAction}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
