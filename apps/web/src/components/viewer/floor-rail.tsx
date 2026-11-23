"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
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
import { isPhoneWidth } from "./use-phone-width";
import { useViewerMode } from "./viewer-mode";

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
const RAIL_TEXT = "var(--text-primary)";
const RAIL_TEXT_MUTED = "var(--text-muted)";

const tabs: Array<{ id: RailTabId; label: string; icon: RailIconName }> = [
  { id: "sheets", label: "Pages", icon: "pages" },
  { id: "search", label: "Search", icon: "search" },
  { id: "bookmarks", label: "Bookmarks", icon: "bookmark" },
  { id: "markups", label: "Annotations", icon: "markups" },
];
const commentsTab = { id: "comments" as const, label: "Comments", icon: "comment" as const };
const layersTab = { id: "layers" as const, label: "Layers", icon: "layers" as const };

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
  const railTabs = [...tabs, ...(commentsOn ? [commentsTab] : []), ...(layersOn ? [layersTab] : [])];
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [activeTab, setActiveTab] = useState<RailTabId>("sheets");
  const [hoveredTabId, setHoveredTabId] = useState<RailTabId | null>(null);
  const visibleHoveredTabId = isCollapsed ? hoveredTabId : null;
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

  if (entries.length === 0) return null;

  return (
    // The slot holds the rail's place in the row. On a phone it stays 48 px
    // while the open rail floats over the canvas (272 px of a 390 px screen
    // left the sheet a sliver). Open, it also sits above the pinned tools bar
    // (z-75), which would otherwise cover the rail's footer tools. So does
    // an open share menu, which on a small phone reaches over that bar.
    <div
      data-testid="floor-rail-slot"
      className={`relative z-50 has-[[data-rail-menu]]:z-[80] h-full shrink-0 transition-[width] duration-200 ease-out ${
        isCollapsed ? "w-12" : "w-[272px] max-sm:z-[80] max-sm:w-12"
      }`}
    >
    <aside
      data-testid="floor-rail"
      data-open={!isCollapsed}
      // z-50 (on the slot) so the rail paints OVER the pin popup (popup is
      // z-10 and lives in the sibling `[data-popup-portal]` container; the
      // popup is intentionally allowed to extend leftward into rail
      // territory and be visually covered).
      className={`absolute inset-y-0 left-0 flex h-full flex-col border-r border-[var(--border-1)] bg-[var(--bg-chrome)] transition-[width] duration-200 ease-out ${
        isCollapsed ? "" : "max-sm:shadow-[8px_0_24px_rgba(0,0,0,0.45)]"
      }`}
      style={{
        width: isCollapsed ? "48px" : "272px",
        fontFamily: FONT_FAMILY,
      }}
    >
      <div className="flex justify-end border-b border-[var(--border-1)] bg-[var(--bg-chrome)] p-2">
        <button
          type="button"
          onClick={() => {
            setHoveredTabId(null);
            setIsCollapsed((current) => !current);
          }}
          className="flex items-center justify-center rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] pointer-coarse:p-2"
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <RailIcon
            name={isCollapsed ? "chevronRight" : "chevronLeft"}
            size={isCollapsed ? 20 : 16}
            color={RAIL_TEXT_MUTED}
          />
        </button>
      </div>

      {!isCollapsed ? (
        <>
          <div className="flex overflow-x-auto border-b border-[var(--border-1)] bg-[var(--bg-chrome)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {railTabs.map((tab) => {
              const isActive = activeTab === tab.id;
              // The rail fits four names. With more tabs, only the open one
              // keeps its name so none is cut off at the edge.
              const showLabel = railTabs.length <= 4 || isActive;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-label={tab.label}
                  aria-pressed={isActive}
                  title={showLabel ? undefined : tab.label}
                  // Hover and press come from the shared state rule; the
                  // open tab takes the one selected fill.
                  className={`flex min-w-0 flex-auto flex-col items-center gap-1 whitespace-nowrap border-b-2 border-transparent px-2 py-[10px] text-[11px] transition-colors ${isActive ? "bg-[var(--accent-bg)]" : ""}`}
                  style={{
                    color: isActive ? RAIL_TEXT : RAIL_TEXT_MUTED,
                    fontWeight: isActive ? 500 : 400,
                  }}
                >
                  <RailIcon name={tab.icon} size={16} color={isActive ? RAIL_ACCENT : RAIL_TEXT_MUTED} />
                  {showLabel ? <span>{tab.label}</span> : <span aria-hidden="true">&nbsp;</span>}
                </button>
              );
            })}
          </div>

          <div className={activeTab === "comments" ? "hidden" : "flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-chrome)]"}>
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
              <BookmarksPanel
                key={walkthroughId}
                walkthroughId={walkthroughId}
                entries={entries}
                activePageKey={activePageKey}
                onJump={jump}
              />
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
            {layersOn ? (
              <div className={activeTab === "layers" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
                <LayersPanel walkthroughId={walkthroughId} readOnly={!pageActions} />
              </div>
            ) : null}
          </div>
        </>
      ) : (
        // On a short screen (a small phone, or one held sideways) the tab
        // icons scroll, so the footer below keeps its place.
        <div className="relative flex flex-col gap-1 bg-[var(--bg-chrome)] p-2 pointer-coarse:px-1 [@media(max-height:640px)]:min-h-0 [@media(max-height:640px)]:overflow-y-auto [@media(max-height:640px)]:[scrollbar-width:none] [@media(max-height:640px)]:[&::-webkit-scrollbar]:hidden">
          {railTabs.map((tab) => {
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
                  setIsCollapsed(false);
                  setActiveTab(tab.id);
                }}
                className="flex h-10 w-full items-center justify-center rounded-md p-0 hover:bg-[var(--bg-elev-2)]"
                aria-label={tab.label}
              >
                <RailIcon name={tab.icon} size={20} color={isActive ? RAIL_ACCENT : "var(--text-secondary)"} />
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
      )}
      {commentsOn ? (
        <div className={!isCollapsed && activeTab === "comments" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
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
        </div>
      ) : null}
      {footerAction ? (
        // A column in the closed rail, one row along the bottom of the open
        // one. On a short screen the closed rail keeps only share; the tools
        // marked `data-rail-extra` stay one tap away in the open rail's row.
        <div
          className={`mt-auto border-t border-[var(--border-1)] bg-[var(--bg-chrome)] p-1 ${
            isCollapsed
              ? "[@media(max-height:640px)]:[&>[data-rail-extra]]:hidden"
              : "flex items-center justify-around"
          }`}
        >
          {footerAction}
        </div>
      ) : null}
    </aside>
    </div>
  );
}
