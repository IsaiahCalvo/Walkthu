"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";
import {
  deriveSheetEntries,
  type RailSearchResult,
} from "./floor-rail-model";
import { BookmarksPanel } from "./floor-rail-bookmarks-panel";
import { RailIcon, type RailIconName } from "./floor-rail-icons";
import { SearchPanel } from "./floor-rail-search-panel";
import { SheetsPanel } from "./floor-rail-sheets-panel";
import { useFloorRailThumbnails } from "./use-floor-rail-thumbnails";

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
    () => deriveSheetEntries(floors, nodes, pdfPageCounts),
    [floors, nodes, pdfPageCounts],
  );
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [activeTab, setActiveTab] = useState<RailTabId>("sheets");
  const [hoveredTabId, setHoveredTabId] = useState<RailTabId | null>(null);
  const panelId = useId();
  const tabButtons = useRef<Partial<Record<RailTabId, HTMLButtonElement | null>>>({});
  const { caches, thumbnails, handleThumbnailVisible } = useFloorRailThumbnails({
    floors,
  });

  if (entries.length === 0) return null;

  return (
    <aside
      data-testid="floor-rail"
      data-open={!isCollapsed}
      className="relative z-50 flex h-full shrink-0 overflow-visible border-r border-[var(--border-1)] bg-[var(--bg-chrome)]"
      style={{ width: isCollapsed ? "48px" : "272px", maxWidth: "calc(100vw - 96px)", fontFamily: FONT_FAMILY }}
    >
      <div className="flex h-full w-12 shrink-0 flex-col bg-[var(--bg-chrome)]" data-testid="floor-rail-tab-strip">
        <div className="flex flex-col gap-1 p-[2px] pt-2" aria-label="Floor plan panels">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return <div key={tab.id} className="relative" onMouseEnter={() => setHoveredTabId(tab.id)} onMouseLeave={() => setHoveredTabId(null)}>
              <button ref={(element) => { tabButtons.current[tab.id] = element; }} type="button"
                onClick={() => {
                  setHoveredTabId(null);
                  setIsCollapsed(!isCollapsed && isActive);
                  setActiveTab(tab.id);
                }}
                className="flex h-11 w-full items-center justify-center rounded-md p-0 hover:bg-[var(--bg-elev-2)]"
                aria-label={tab.label} title={tab.label} aria-expanded={!isCollapsed && isActive}
                aria-controls={!isCollapsed && isActive ? panelId : undefined}>
                <RailIcon name={tab.icon} size={18} color={isActive ? RAIL_ACCENT : RAIL_TEXT_MUTED} />
              </button>
              {hoveredTabId === tab.id ? <div className="pointer-events-none absolute left-full top-1/2 z-[1000] ml-2 -translate-y-1/2 whitespace-nowrap rounded border border-[var(--border-1)] bg-[var(--bg-chrome)] px-[10px] py-[6px] text-[12px] text-[var(--text-primary)] shadow-[0_2px_8px_rgba(0,0,0,0.3)]">{tab.label}</div> : null}
            </div>;
          })}
        </div>
        {footerAction ? <div className="mt-auto border-t border-[var(--border-1)] bg-[var(--bg-chrome)] p-1">{footerAction}</div> : null}
      </div>
      {!isCollapsed ? <div id={panelId} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-l border-[var(--border-1)] bg-[var(--bg-chrome)]">
        <header className="flex h-11 shrink-0 items-center justify-between gap-1 border-b border-[var(--border-1)] px-2 text-xs text-[var(--text-primary)]">
          <span>{tabs.find(tab => tab.id === activeTab)?.label}</span>
          <button type="button" aria-label="Close floor plan panel" title="Close panel" className="flex h-11 w-11 shrink-0 items-center justify-center rounded hover:bg-[var(--bg-elev-2)]"
            onClick={(event) => {
              setIsCollapsed(true);
              if (event.detail === 0) requestAnimationFrame(() => tabButtons.current[activeTab]?.focus({ preventScroll: true }));
            }}>×</button>
        </header>
        <div className={activeTab === "sheets" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
          <SheetsPanel entries={entries} activePageKey={activePageKey} thumbnails={thumbnails} onThumbnailVisible={handleThumbnailVisible} onJump={onJump} />
        </div>
        <div className={activeTab === "search" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
          <SearchPanel entries={entries} searchResults={searchResults} activeSearchResultId={activeSearchResultId}
            onSearchResultsChange={onSearchResultsChange} onActiveSearchResultChange={onActiveSearchResultChange}
            onJumpToSearchResult={onJumpToSearchResult} pdfCache={caches.pdf} pageTextCache={caches.pageText} />
        </div>
        <div className={activeTab === "bookmarks" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
          <BookmarksPanel key={walkthroughId} walkthroughId={walkthroughId} entries={entries} activePageKey={activePageKey} onJump={onJump} />
        </div>
      </div> : null}
    </aside>
  );
}
