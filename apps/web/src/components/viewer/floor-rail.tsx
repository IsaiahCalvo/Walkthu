"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { beginPanelGlide, type PanelGlide } from "@/lib/panel-glide";
import { NodeSearchPanel } from "./floor-rail-node-search";
import { setMarksHidden } from "./marks-hidden";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { FloorRecord, NodeRecord, NodeTypeRecord } from "@/lib/walkthroughs";
import {
  deriveSheetEntries,
  type RailSearchResult,
} from "./floor-rail-model";
import { BookmarksPanel } from "./floor-rail-bookmarks-panel";
import { LayersPanel } from "./floor-rail-layers-panel";
import { AccountNeededNote } from "./account-needed-note";
import { CommentsPanel } from "./floor-rail-comments-panel";
import { OPEN_COMMENTS_EVENT, type OpenCommentsRequest } from "./comments/comments-store";
import { MarkupsPanel } from "./floor-rail-markups-panel";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { ImportedCommentTarget } from "@/lib/annotation-comments";
import type { MarkupRow } from "./markups/markups-model";
import { RailIcon, type RailIconName } from "./floor-rail-icons";
import { SearchPanel } from "./floor-rail-search-panel";
import { SheetsPanel, type SheetPageActions } from "./floor-rail-sheets-panel";
import type { PageOrderReference } from "@/lib/page-order";
import { useMarkupsSnapshot } from "./markups/markups-store";
import { useFloorRailThumbnails } from "./use-floor-rail-thumbnails";
import { usePhoneWidth } from "./use-phone-width";
import { isPanelsOverlay, usePanelsOverlay } from "@/lib/phone-layout";
import { PhoneSheet } from "@/components/phone-sheet";
import { PHONE_RAIL_WIDTH } from "./phone-rail-look";
import { useViewerActiveState } from "./viewer-active-state";
import { PhoneAnnotationViews, PhoneHubTabs, type AnnotationView } from "./phone-hub-tabs";
import { PhoneViewerDock } from "./phone-viewer-dock";
import { publishPhoneDockHub, readPhoneDockWorkspace } from "./phone-dock-store";
import { phoneKeepsSheetOpen } from "./floor-rail-model";
import { useViewerMode } from "./viewer-mode";
import { isCommandKey } from "./document-keys";
import { modalOpen } from "./fit-shortcut-keys";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";
import { useSyncBadgeTarget } from "@/lib/sync-badge-target";
import { HistoryPanel } from "./floor-rail-history-panel";
import { railFootKeeps, RailFootAccount, RailFootButtons, useToolBarSwitches, type RailPanelState } from "./floor-rail-foot";
import { useWalkAccount, useWalkFrame } from "./phone-walk-frame";
import { useLibraryOwner } from "./library/library-context";
import SurveyMarkLibraryPanel from "@/vendor/survey-viewer/src/markLibrary/MarkLibraryPanel.jsx";
import RailFootFlip from "@/vendor/survey-viewer/src/sidebar/RailFootFlip.jsx";
import { usePinnedTools } from "./pinned-tools";
import { SidePanelActionsProvider, SidePanelHead } from "./side-panel-head";
import { SurveyToasts } from "./survey-toasts";
import { readRailLayout, takeRailToReopen, writeRailLayout } from "./viewer-session";
import { PANEL_EXIT_MS, useExitPresence } from "./use-exit-presence";
import { railHoldsOpenWidth } from "./rail-open-width";
import { BeforeCommit } from "./before-commit";
import { setLeftPanelRoom } from "./left-panel-room";
import { viewerScopeFor } from "./viewer-scope";
import "./side-panel-slide.css";
import {
  SIDE_OPEN_WIDTH,
  SIDE_PANEL_WIDTH,
  SIDE_STRIP_BUTTON,
  SIDE_STRIP_SHORT_SCREEN,
  SIDE_STRIP_SHORT_TABS,
  SIDE_STRIP_TABS,
  SIDE_STRIP_VERY_SHORT,
  SIDE_STRIP_WIDTH,
} from "./side-rail-look";
import { useSidePanelRoom } from "./side-panel-room";

type Props = {
  walkthroughId: string;
  floors: FloorRecord[];
  nodes: NodeRecord[];
  nodeTypes?: readonly Pick<NodeTypeRecord, "id" | "name">[];
  onJumpToNode?: (node: NodeRecord) => void;
  pdfPageCounts: Record<string, number>;
  activePageKey: string | null;
  searchResults: RailSearchResult[];
  activeSearchResultId: string | null;
  onSearchResultsChange: (results: RailSearchResult[]) => void;
  onActiveSearchResultChange: (id: string | null) => void;
  onJump: (floorId: string, pageIndex: number) => void;
  /** `panelCloses`: the pick shuts the phone's sheet, so it no longer covers the plan. */
  onJumpToSearchResult: (result: RailSearchResult, panelCloses: boolean) => void;
  onClearSearch?: () => void;
  onOpenMarkup?: (row: MarkupRow, pickedIds: string[]) => void;
  /** History: brings marks into view without picking them. */
  onShowMarks?: (rows: MarkupRow[]) => void;
  onOpenImportedComment?: (target: ImportedCommentTarget) => void;
  footerAction?: ReactNode;
  /** The walk's name, for a library stamp that writes the document's name. */
  walkName?: string;
  /** The phone rail's foot: Share above More (phone-rail-foot.tsx). */
  phoneFoot?: ReactNode;
  /**
   * The phone rail's tool column: on a phone the tools sit in the left rail,
   * as Survey's (Pan, Select, the groups, then the open group's tools); the
   * tool bar draws them into this box (viewer-toolbar.tsx).
   */
  onPhoneToolRail?: (element: HTMLDivElement | null) => void;
  pageOrder?: readonly PageOrderReference[];
  pageActions?: SheetPageActions;
};

const SEARCH_FIELD = ".search-text-panel__input";

type RailTabId = "sheets" | "search" | "bookmarks" | "markups" | "layers" | "comments" | "library" | "history";

const FONT_FAMILY =
  "var(--font-geist-sans), system-ui, sans-serif";

const tabs: Array<{ id: RailTabId; label: string; icon: RailIconName }> = [
  { id: "sheets", label: "Pages", icon: "pages" },
  { id: "search", label: "Search text", icon: "search" },
  { id: "bookmarks", label: "Bookmarks", icon: "bookmark" },
];
const markupsTab = { id: "markups" as const, label: "Annotations", icon: "markups" as const };
const commentsTab = { id: "comments" as const, label: "Comments", icon: "comment" as const };
const layersTab = { id: "layers" as const, label: "Layers", icon: "layers" as const };
const libraryTab = { id: "library" as const, label: "Library", icon: "library" as const };

const MarkLibraryPanel = SurveyMarkLibraryPanel as ComponentType<{
  phone: boolean;
  headActionsHost: HTMLElement | null;
}>;

export function FloorRail({
  walkthroughId,
  floors,
  nodes,
  nodeTypes,
  onJumpToNode,
  pdfPageCounts,
  activePageKey,
  searchResults,
  activeSearchResultId,
  onSearchResultsChange,
  onActiveSearchResultChange,
  onJump,
  onJumpToSearchResult,
  onClearSearch,
  onOpenMarkup,
  onShowMarks,
  onOpenImportedComment,
  footerAction,
  walkName = "",
  phoneFoot,
  onPhoneToolRail,
  pageOrder,
  pageActions,
}: Props) {
  const entries = useMemo(
    () => deriveSheetEntries(floors, nodes, pdfPageCounts, pageOrder),
    [floors, nodes, pdfPageCounts, pageOrder],
  );
  const layersOn = useWebFeatureOn("layers");
  // Comments live in an account; on a PDF kept on this device the button
  // stays, as in Survey, and its panel says what an account brings (KAL-1001).
  // Someone who can only view reads them, as in Survey; a public link has none.
  const { deviceFile, mode, locked, invite } = useViewerMode();
  const commentsOn = mode === "edit" || locked === true || invite === true;
  // Saved marks are for a walk you can draw on.
  const libraryOn = mode === "edit";
  // Owner 2026-12-08: the sync status shows as the dot on your picture
  // (floor-rail-foot.tsx). Here the rail says this walk syncs.
  const syncStatusOn = useWebFeatureOn("sync-status") && !deviceFile && mode === "edit";
  useSyncBadgeTarget(walkthroughId, syncStatusOn);
  const [searchNodes, setSearchNodes] = useState(false);
  const showNodes = Boolean(searchNodes && !deviceFile && nodeTypes && onJumpToNode);
  const showNodeRef = useRef<((node: NodeRecord) => void) | null>(null);
  useEffect(() => {
    showNodeRef.current = onJumpToNode
      ? (node) => {
          // Asked for by name, so never one you cannot see (#851).
          setMarksHidden(false);
          onJumpToNode(node);
        }
      : null;
  });
  // A photo in the Media panel goes to its Node.
  useEffect(
    () =>
      addWalkthroughEventListener("walkthrough.node.show", ({ detail }) => {
        if (detail.walkthroughId === walkthroughId) showNodeRef.current?.(detail.node);
      }),
    [walkthroughId],
  );
  const [headActions, setHeadActions] = useState<HTMLDivElement | null>(null);
  const isPhone = usePhoneWidth();
  // Survey's order. A phone has five named tabs (KAL-1064): Comments is the
  // second view of Annotations, and the Library is the Stamp drawer's Saved.
  const extraTabs = isPhone
    ? [...(layersOn ? [layersTab] : []), markupsTab]
    : [...(layersOn ? [layersTab] : []), ...(libraryOn ? [libraryTab] : []), ...(commentsOn ? [commentsTab] : []), markupsTab];
  const railTabs = [...tabs, ...extraTabs].map((tab) =>
    isPhone && tab.id === "search" ? { ...tab, label: "Search" } : tab,
  );
  // The desktop panel comes back as it was left in this walk. One that would
  // cover the drawing (a phone, a narrow window) starts shut.
  const [startLayout] = useState(() => {
    const stored = isPhone || isPanelsOverlay() ? null : readRailLayout(walkthroughId);
    const tab: RailTabId =
      stored?.tab === "history" && mode === "edit"
        ? "history"
        : railTabs.find((one) => one.id === stored?.tab)?.id ?? "sheets";
    return { tab, open: stored?.open === true };
  });
  const [isCollapsed, setIsCollapsed] = useState(!startLayout.open);
  const [activeTab, setActiveTab] = useState<RailTabId>(startLayout.tab);
  // A phone's History is a sheet of its own, as Survey's: the dock's pill
  // keeps the hub's last tab and opens that.
  const [hubTab, setHubTab] = useState<RailTabId>("sheets");
  if (activeTab !== "history" && hubTab !== activeTab) setHubTab(activeTab);
  // Annotations opens on the view used last there.
  const [annotationView, setAnnotationView] = useState<AnnotationView>("markups");
  const isAnnotations = activeTab === "markups" || activeTab === "comments";
  if (isAnnotations && annotationView !== activeTab) setAnnotationView(activeTab);
  const [annotationCounts, setAnnotationCounts] = useState({ markups: 0, comments: 0 });
  const [countMarks, countComments] = useMemo(
    () =>
      (["markups", "comments"] as const).map((view) => (count: number) => {
        setAnnotationCounts((counts) => (counts[view] === count ? counts : { ...counts, [view]: count }));
      }),
    [],
  );
  // The hub's tab for a panel: Comments stands under Annotations on a phone.
  const hubTabOf = (id: RailTabId): RailTabId => (isPhone && id === "comments" ? "markups" : id);
  // A panel that comes back with the walk is there from the start: only one
  // opened by hand slides in.
  const [asLoaded, setAsLoaded] = useState(startLayout.open);
  if (asLoaded && isCollapsed) setAsLoaded(false);
  useEffect(() => {
    if (!isPhone) writeRailLayout(walkthroughId, { open: !isCollapsed, tab: activeTab });
  }, [isPhone, walkthroughId, isCollapsed, activeTab]);
  // A phone, or a desktop window too narrow for the panel's room (Slide
  // Over, a window dragged narrow): the strip keeps its place and the open
  // panel covers the drawing instead of pushing it to nothing.
  const overlay = usePanelsOverlay();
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
  // Where the open panel covers the drawing, picking a place in it closes
  // the panel to show that place. On a phone the panels are Survey's bottom
  // sheet, which keeps the top of the page in view: Pages and Bookmarks
  // stay open after a pick there, and Search, Annotations and Comments
  // close (Survey PDFSidebar.jsx, onRequestSheetClose).
  const closeOnPick = (from: RailTabId) => {
    if (isPhone ? phoneKeepsSheetOpen(from) : !isPanelsOverlay()) return;
    setIsCollapsed(true);
  };
  const closeOnPhone = () => closeOnPick(activeTab);
  const jump = (floorId: string, pageIndex: number) => {
    onJump(floorId, pageIndex);
    closeOnPhone();
  };
  const jumpToSearchResult = (result: RailSearchResult, picked: boolean) => {
    onJumpToSearchResult(result, picked && isPhone);
    // Stepping with Enter or the arrows keeps the list up; picking a row shows the place.
    if (picked) closeOnPick("search");
  };
  const { pdfEdits } = useMarkupsSnapshot(walkthroughId);
  const { caches, thumbnails, editedThumbnails, loadPaperSize, handleThumbnailVisible } = useFloorRailThumbnails({
    floors,
    pdfEdits,
  });
  // The panel's contents stay drawn (and inert) while it closes, so the rail
  // folds shut over them instead of cutting to an empty frame.
  const [panelShown, panelLeaving] = useExitPresence(!isCollapsed, PANEL_EXIT_MS);
  // The panel slides out from under the strip as one sheet and back under it,
  // on Survey's own keyframes (side-panel-slide.css). One that came back with
  // the walk is simply there.
  const panelSlide = panelLeaving ? "left-out" : asLoaded || !panelShown ? undefined : "left-in";
  // Neither the slot nor the rail animates its width (SUITE-RULES Motion).
  // The slot takes its new width at once and the drawing column beside it
  // glides over from its old place (lib/panel-glide.ts).
  const slotRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLElement | null>(null);
  const closeSheet = useCallback(() => setIsCollapsed(true), [setIsCollapsed]);
  const panelRef = useRef<HTMLDivElement | null>(null);
  // On a phone the panels are not beside the strip: they are Survey's hub,
  // a bottom sheet (PhoneSheet, below) that rises from the bottom edge at
  // Standard height (448px) and pulls up to Full, with the panel tabs in a
  // row under its handle. A tap outside, a swipe down anywhere on it,
  // Escape and Back close it; focus goes in and comes back to the strip tab
  // that opened it. A walk kept open in another tab never shows its sheet.
  const viewerActive = useViewerActiveState();
  const onScreen = viewerActive.walkthroughId === null || viewerActive.isActive;
  const hubOpen = isPhone && !isCollapsed && onScreen;
  // A request to show Comments from a walk kept open in another tab is
  // ignored on a phone, so the sheet never rises on return (Survey listens
  // only while its tab is shown, PDFSidebar.jsx).
  // One sheet at a time on a phone: Comments rising shuts the workspace.
  const showComments = useCallback(() => {
    if (isPhone && !onScreen) return;
    if (isPhone) readPhoneDockWorkspace(walkthroughId)?.setOpen(false);
    setIsCollapsed(false);
    setActiveTab("comments");
  }, [isPhone, onScreen, walkthroughId]);
  // With no account there is no CommentsPanel to hear a mark's Comment button:
  // the panel opens on its Sign in, as Survey's does.
  useEffect(() => {
    if (!deviceFile) return;
    const onRequest = (event: Event) => {
      if ((event as CustomEvent<OpenCommentsRequest>).detail?.walkthroughId === walkthroughId) showComments();
    };
    window.addEventListener(OPEN_COMMENTS_EVENT, onRequest);
    return () => window.removeEventListener(OPEN_COMMENTS_EVENT, onRequest);
  }, [deviceFile, showComments, walkthroughId]);
  // On a phone the hub tells the store it is there, so the workspace,
  // opened from elsewhere (a node's media), can shut it first.
  useEffect(() => {
    if (!isPhone) return;
    publishPhoneDockHub(walkthroughId, {
      open: hubOpen,
      setOpen: (next) => setIsCollapsed(!next),
      showHistory: () => {
        readPhoneDockWorkspace(walkthroughId)?.setOpen(false);
        setActiveTab("history");
        setIsCollapsed(false);
      },
    });
  }, [hubOpen, isPhone, walkthroughId]);
  useEffect(() => {
    if (!isPhone) return;
    return () => publishPhoneDockHub(walkthroughId, null);
  }, [isPhone, walkthroughId]);
  // Leaving the walk for another tab shuts its sheet, as Survey's phone
  // panels shut when the viewer goes (AppShell), so coming back shows the page.
  useEffect(() => {
    if (!isPhone || onScreen) return;
    queueMicrotask(() => setIsCollapsed(true));
  }, [isPhone, onScreen]);
  useSidePanelRoom(walkthroughId, !isCollapsed && !isPhone, SIDE_PANEL_WIDTH, closeSheet);
  // How much room the open panel takes, for the page engine that runs on
  // under it (survey-engine/engine-side-room.tsx). None where it covers the
  // drawing instead of pushing it.
  const panelRoom = isCollapsed || overlay || isPhone ? "" : `${SIDE_OPEN_WIDTH - SIDE_STRIP_WIDTH}px`;
  useLayoutEffect(() => {
    const scope = slotRef.current ? viewerScopeFor(slotRef.current) : null;
    if (!scope) return;
    setLeftPanelRoom(scope, panelRoom);
    return () => setLeftPanelRoom(scope, "");
  }, [panelRoom]);
  // Ctrl/⌘ + F searches the drawing's words, not the browser's page (Survey's
  // openSearchPanel): the panel opens with its field focused and its words picked.
  useEffect(() => {
    if (!onScreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isCommandKey(event, "f") || modalOpen()) return;
      const inField = event.target instanceof Element && event.target.matches(SEARCH_FIELD);
      if (!inField && shouldIgnoreViewerHotkeyTarget(event.target)) return;
      event.preventDefault();
      setSearchNodes(false);
      setActiveTab("search");
      setIsCollapsed(false);
      let tries = 0;
      const focusField = () => {
        // A walk kept open in another tab has its own field, out of sight.
        const input = [...document.querySelectorAll<HTMLInputElement>(SEARCH_FIELD)].find((one) =>
          one.checkVisibility({ visibilityProperty: true }),
        );
        if (input) {
          input.focus({ preventScroll: true });
          input.select();
        } else if ((tries += 1) < 20) requestAnimationFrame(focusField);
      };
      requestAnimationFrame(focusField);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onScreen]);
  // Where the drawing and what is beside it stood before the panel opened or
  // shut: read before the change is written (BeforeCommit), so the slot's old
  // width and the page engine's old room are both still there. With only one of
  // the two, the engine's box stood 320 px too wide, had nothing left to
  // scroll, and the page lost its place and leapt (KAL-1054). Where the panel
  // covers the drawing the slot keeps the strip's width and the rail floats
  // over the drawing: nothing beside it moves.
  const glideRef = useRef<PanelGlide | null>(null);
  const measureBefore = () => {
    glideRef.current = overlay || isPhone ? null : beginPanelGlide(viewerScopeFor(slotRef.current));
  };
  useLayoutEffect(() => {
    glideRef.current?.play();
    glideRef.current = null;
  }, [isCollapsed]);

  useToolBarSwitches(onScreen, !isPhone && mode === "edit");
  const account = useWalkAccount();
  const walkPerson = useWalkFrame()?.user ?? null;
  useLibraryOwner(onScreen && libraryOn, walkPerson, walkName);
  const pinnedVisible = usePinnedTools().visible;

  // The rail always stands, so nothing beside it shifts when the pages come
  // (KAL-999). A walk with no pages yet has no panels to open: its tabs are
  // dimmed.
  const hasPages = entries.length > 0;

  // A phone sheet has no head row: a panel's own actions stay at its top.
  const actionsFor = (id: RailTabId) => (isPhone ? undefined : activeTab === id ? headActions : null);
  const activeRailTab = railTabs.find((tab) => tab.id === hubTabOf(activeTab));
  const hubRailTab = railTabs.find((tab) => tab.id === hubTabOf(hubTab));
  const activeLabel = activeTab === "history" ? "History" : activeRailTab?.label ?? "";
  const pickTab = (id: RailTabId) => {
    // Survey's strip: a tap on the open tab's icon closes its panel.
    if (!isCollapsed && activeTab === id) {
      setIsCollapsed(true);
      return;
    }
    setActiveTab(id);
    setIsCollapsed(false);
  };

  const applyPanel = (next: RailPanelState) => {
    const id = next.panel === "history" ? next.panel : railTabs.find((tab) => tab.id === next.panel)?.id;
    if (next.open && id) setActiveTab(id);
    setIsCollapsed(!next.open);
  };
  const footAccount = (band: boolean) => (
    <RailFootAccount
      account={account}
      walkthroughId={walkthroughId}
      band={band}
      history={mode === "edit" ? { active: !isCollapsed && activeTab === "history", onClick: () => pickTab("history") } : null}
    />
  );
  const hasFootAccount = !isPhone && (Boolean(account) || mode === "edit");

  // The panels: beside the strip on a desk, in the hub sheet on a phone.
  // Every one stays mounted while hidden (and the sheet stays in the page
  // while shut): the Comments panel listens for requests to open it, and
  // each keeps its place, its search and its scroll.
  const panelBodies = (
    <>
      <div className={activeTab === "sheets" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
        <SheetsPanel
          entries={entries}
          activePageKey={activePageKey}
          walkthroughId={walkthroughId}
          isActive={!isCollapsed && activeTab === "sheets"}
          thumbnails={thumbnails}
          editedThumbnails={editedThumbnails}
          loadPaperSize={loadPaperSize}
          onThumbnailVisible={handleThumbnailVisible}
          onJump={jump}
          pageActions={pageActions}
        />
      </div>
      <div className={activeTab === "search" ? "search-drawer flex min-h-0 flex-1 flex-col" : "hidden"}>
        {!deviceFile && nodeTypes && onJumpToNode ? (
          <div role="group" aria-label="Search in" className="mx-2 mt-2 flex overflow-hidden rounded border phone:mx-4 border-[var(--border)]">
            {["PDF text", "Nodes"].map((label, index) => (
              <button
                key={label}
                type="button"
                aria-pressed={showNodes === (index === 1)}
                className="h-[26px] flex-1 border-l border-[var(--border)] text-[12px] font-medium text-[var(--text-2)] first:border-l-0 hover:bg-[var(--hover)] active:bg-[var(--pressed)] aria-pressed:bg-[var(--surface-3)] aria-pressed:active:bg-[var(--pressed-2)] aria-pressed:font-semibold aria-pressed:text-[var(--text-1)] pointer-coarse:h-11 pointer-coarse:text-[14px]"
                onClick={() => setSearchNodes(index === 1)}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
        {showNodes && nodeTypes && onJumpToNode && activeTab === "search" ? (
          <NodeSearchPanel
            key={walkthroughId}
            walkthroughId={walkthroughId}
            entries={entries}
            nodeTypes={nodeTypes}
            nodes={nodes}
            onJump={(node) => {
              // Asked for by name, so never one you cannot see (#851).
              setMarksHidden(false);
              onJumpToNode(node);
              closeOnPhone();
            }}
          />
        ) : null}
        <div className={showNodes ? "hidden" : "min-h-0 flex-1"}>
          <SearchPanel
            visible={!isCollapsed && activeTab === "search" && !showNodes}
            autoFocus={!isPhone}
            entries={entries}
            searchResults={searchResults}
            activeSearchResultId={activeSearchResultId}
            onSearchResultsChange={onSearchResultsChange}
            onActiveSearchResultChange={onActiveSearchResultChange}
            onJumpToSearchResult={jumpToSearchResult}
            onClearSearch={onClearSearch}
            pdfCache={caches.pdf}
            pageTextCache={caches.pageText}
          />
        </div>
      </div>
      <div className={activeTab === "bookmarks" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
        <SidePanelActionsProvider value={actionsFor("bookmarks")}>
          <BookmarksPanel
            key={walkthroughId}
            walkthroughId={walkthroughId}
            entries={entries}
            activePageKey={activePageKey}
            isActive={!isCollapsed && activeTab === "bookmarks"}
            pdfCache={caches.pdf}
            onJump={jump}
            shared={commentsOn}
            canWrite={Boolean(pageActions) && !locked}
          />
        </SidePanelActionsProvider>
      </div>
      <div className={activeTab === "markups" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
        <MarkupsPanel
          walkthroughId={walkthroughId}
          entries={entries}
          isActive={activeTab === "markups" || (isPhone && activeTab === "comments")}
          onCount={isPhone ? countMarks : undefined}
          onOpenMarkup={(row, pickedIds) => {
            if (onOpenMarkup) onOpenMarkup(row, pickedIds);
            else if (row.floorId) onJump(row.floorId, row.pageIndex);
            closeOnPhone();
          }}
        />
      </div>
      {commentsOn ? (
        <div className={activeTab === "comments" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
          <SidePanelActionsProvider value={actionsFor("comments")}>
          {deviceFile ? (
            <AccountNeededNote name="comments">
              Comments are for files in an account, where other people can read and answer them.
            </AccountNeededNote>
          ) : <CommentsPanel
            walkthroughId={walkthroughId}
            entries={entries}
            activePageKey={activePageKey}
            canWrite={Boolean(pageActions) && !locked}
            isActive={!isCollapsed && activeTab === "comments"}
            onCount={isPhone ? countComments : undefined}
            onOpenMarkup={(row) => {
              if (onOpenMarkup) onOpenMarkup(row, [row.id]);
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
            onLeaveForPage={closeOnPhone}
          />}
          </SidePanelActionsProvider>
        </div>
      ) : null}
      {layersOn ? (
        <div className={activeTab === "layers" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
          <SidePanelActionsProvider value={actionsFor("layers")}>
            <LayersPanel walkthroughId={walkthroughId} readOnly={!pageActions} shown={onScreen} />
          </SidePanelActionsProvider>
        </div>
      ) : null}
      {/* Only while it shows: the library is read when somebody looks at it. */}
      {libraryOn && !isPhone && onScreen && panelShown && activeTab === "library" ? (
        <div className="survey-panel flex min-h-0 flex-1 flex-col">
          <MarkLibraryPanel
            phone={false}
            headActionsHost={headActions}
          />
        </div>
      ) : null}
      {activeTab === "history" ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <SidePanelActionsProvider value={actionsFor("history")}>
            <HistoryPanel
              walkthroughId={walkthroughId}
              entries={entries}
              nodes={nodes}
              deviceFile={Boolean(deviceFile)}
              phone={isPhone}
              userId={walkPerson?.id ?? null}
              isActive={!isCollapsed && onScreen}
              onJump={jump}
              onShowMarks={(rows) => {
                const [first] = rows;
                if (onShowMarks) onShowMarks(rows);
                else if (first?.floorId) onJump(first.floorId, first.pageIndex);
              }}
              onOpenNode={onJumpToNode}
            />
          </SidePanelActionsProvider>
        </div>
      ) : null}
    </>
  );

  return (
    // The slot holds the rail's place in the row. On a phone it is the slim
    // rail, always on screen as Survey's (44 px: the tools, then Share and
    // More at its foot; the panels open from the dock), and the open panel floats over the canvas (368
    // px of a 390 px screen would leave the sheet a sliver). Open, it also sits above the pinned
    // tools bar (z-75), which would otherwise cover the strip's footer tools.
    // So does an open share menu, which on a small phone reaches over that bar.
    // On a phone it stays above the right rail's corner button (z-90)
    // until it slides out, so that button cannot cover the close button.
    <div
      ref={slotRef}
      data-testid="floor-rail-slot"
      className={`relative z-50 has-[[data-rail-menu]]:z-[80] has-[[data-toolbars-menu]]:z-[80] h-full shrink-0 ${
        isCollapsed || overlay ? "w-12 phone:w-9" : "w-[368px] phone:w-9"
      }`}
      style={overlay && !isPhone && panelShown ? { zIndex: 91 } : undefined}
    >
    <BeforeCommit change={isCollapsed} read={measureBefore} />
    {onScreen ? <SurveyToasts /> : null}
    <aside
      ref={railRef}
      data-testid="floor-rail"
      data-open={!isCollapsed}
      // Phone: the slim strip always shows; its panels rise in the hub
      // sheet from the bottom edge (below), never across from the side.
      data-leaving={panelLeaving && !isPhone ? "" : undefined}
      // z-50 (on the slot) so the rail paints OVER the pin popup (popup is
      // z-10 and lives in the sibling `[data-popup-portal]` container; the
      // popup is intentionally allowed to extend leftward into rail
      // territory and be visually covered).
      // In a third of an iPad's screen it stops at the right strip (Survey's
      // leftPanelWidth). No fill of its own above a phone: the strip and the panel bring
      // theirs. Its left edge cuts off the panel while it waits under the
      // strip; the other three sides reach far out, so menus
      // are never cut. None on a phone, which has no sliding panel: Safari
      // doesn't draw the strip's Share and More menus inside a clip.
      className={`absolute inset-y-0 left-0 flex h-full flex-col max-w-[calc(100vw-48px)] phone:max-w-[100vw] phone:bg-[var(--bg-chrome)] [clip-path:inset(-9999px_-9999px_-9999px_0px)] phone:[clip-path:none] ${
        overlay && !isPhone && (!isCollapsed || panelLeaving) ? "shadow-[var(--shadow-float)]" : ""
      }`}
      style={{
        width: isPhone
          ? `${PHONE_RAIL_WIDTH}px`
          : railHoldsOpenWidth(!isCollapsed, panelLeaving)
            ? `${SIDE_OPEN_WIDTH}px`
            : `${SIDE_STRIP_WIDTH}px`,
        fontFamily: FONT_FAMILY,
      }}
    >
      {/* Desk: the foot glides into the band as a panel opens (Survey). */}
      {isPhone ? null : (
        <RailFootFlip watch={isCollapsed} also={pinnedVisible} enabled={onScreen} rootRef={railRef} railWidth={SIDE_STRIP_WIDTH} />
      )}
      <div className="flex min-h-0 w-full flex-1">
      <div
        data-testid="floor-rail-strip"
        // The foot stays pinned and only the tabs scroll, so a phone held
        // sideways or a short window keeps both in reach (Survey's
        // short-screen rail).
        className={`relative z-[1] flex h-full w-12 shrink-0 flex-col border-r border-[var(--rule)] bg-[var(--bg-chrome)] phone:w-9 ${isPhone ? SIDE_STRIP_SHORT_SCREEN : SIDE_STRIP_VERY_SHORT} phone:overflow-hidden`}
      >
        {/* Phone: the tools, as Survey's rail (Pan, Select, the groups and
            the open group's tools); the panels rise from the dock's pill.
            Only the column scrolls, so the foot stays in reach. */}
        {isPhone ? (
          <div
            ref={onPhoneToolRail}
            data-testid="phone-tool-rail"
            data-tool-rail=""
            // In a very short window (400% zoom) the whole rail scrolls instead: phone-rail.css (#1064).
            className="flex min-h-0 flex-1 flex-col items-center"
          />
        ) : (
        <div
          data-testid="floor-rail-tabs"
          className={`${SIDE_STRIP_TABS} ${SIDE_STRIP_SHORT_TABS}`}
        >
          {railTabs.map((tab) => {
            const isOpen = !isCollapsed && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`floor-rail-tab-${tab.id}`}
                onClick={() => pickTab(tab.id)}
                aria-label={tab.label}
                aria-pressed={isOpen}
                // It opens a panel, so one press works even while a menu's
                // field has focus (Survey's docs/DISMISS-RULES.md, R3).
                data-dismiss-opener="true"
                disabled={!hasPages && !isOpen}
                data-tip={tab.label}
                data-tip-side="right"
                className={SIDE_STRIP_BUTTON}
              >
                <RailIcon name={tab.icon} size={18} />
              </button>
            );
          })}
        </div>
        )}
        {isPhone ? null : (
          <RailFootButtons
            toolbars={mode === "edit"}
            pinnedTools
            panelState={{ open: !isCollapsed, panel: activeTab }}
            onApplyPanel={applyPanel}
            keeps={hasFootAccount && !isCollapsed ? railFootKeeps({ account: Boolean(account), history: mode === "edit" }) : null}
          >
            {footerAction}
          </RailFootButtons>
        )}
        {hasFootAccount && isCollapsed ? footAccount(false) : null}
        {isPhone && (footerAction || phoneFoot) ? (
          <div className="mt-auto shrink-0 border-t border-[var(--rule)] bg-[var(--bg-chrome)] p-1 phone:border-t-0 phone:px-0 phone:pt-[7px] phone:pb-[18px]">
            {footerAction ? <div data-rail-foot-actions="">{footerAction}</div> : null}
            {/* Survey's phone rail foot: Share above More, beside their menus, with
                no line above them (Survey's foot has none). */}
            {isPhone && phoneFoot ? <div className={footerAction ? "mt-1 border-t border-[var(--rule)] pt-1 phone:mt-0 phone:border-t-0 phone:pt-0" : ""}>{phoneFoot}</div> : null}
          </div>
        ) : null}
      </div>

      {/* Desk: the panel beside the strip. It stays mounted while closed:
          the Comments panel listens for requests to open it. Its contents
          keep the full panel width while the rail widens or narrows, so
          nothing rewraps mid-glide; the outer box clips them. */}
          {isPhone ? null : (
          <div
            ref={panelRef}
            data-testid="floor-rail-panel"
            // On a phone the open panel lies over the page: a selection's
            // quick bar keeps clear of it.
            data-viewer-occluder={overlay && panelShown ? "" : undefined}
            data-panel-glide-sync=""
            data-panel-slide={panelSlide}
            inert={panelLeaving || undefined}
            className={`left-rail__panel ${panelShown ? "flex" : "hidden"} isolate min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-r border-[var(--rule)] bg-[var(--bg-chrome)]`}
          >
          <div className="flex min-h-0 w-full flex-1 flex-col desk:w-[319px] desk:max-w-[calc(100vw-97px)] desk:shrink-0">
            <SidePanelHead
              title={activeLabel}
              onClose={() => setIsCollapsed(true)}
              closeLabel={`Close ${activeLabel}`}
              actionsRef={setHeadActions}
            />
            {panelBodies}
          </div>
          </div>
          )}
      </div>
      {hasFootAccount && !isCollapsed ? footAccount(true) : null}
      {/* An empty copy of the band carries it away while the panel closes
          (RailFootFlip draws it). */}
      {hasFootAccount && isCollapsed && panelLeaving ? (
        <div
          data-presence-footer="leaving"
          aria-hidden="true"
          inert
          className="relative z-[1] shrink-0 border-t border-[var(--rule)] bg-[var(--bg-chrome)]"
          style={{ display: "none" }}
        />
      ) : null}
    </aside>
    {/* Phone: Survey's hub (PDFSidebar.jsx, mobilePdfViewer.css
        .mobile-pdf-sheet), on the shared phone sheet. It lives on document
        body, over every bar of the viewer, and stays there while shut so
        its panels keep their state. */}
    {isPhone && hasPages && typeof document !== "undefined"
      ? createPortal(
          <PhoneSheet
            open={hubOpen}
            onClose={closeSheet}
            label={activeLabel}
            testId="floor-rail-sheet"
            keepMounted
            expandable
            flush
            // With History open, a tap on a mark shows that mark's lines.
            pageLive={activeTab === "history"}
            // Survey's History names itself in its first row, and a swipe closes it.
            head={activeTab === "history" ? <></> : (
              <>
                <PhoneHubTabs
                  tabs={railTabs}
                  activeTab={hubTabOf(activeTab)}
                  onPick={(id) => setActiveTab(id === "markups" ? annotationView : id)}
                />
                {isAnnotations && commentsOn ? (
                  <PhoneAnnotationViews view={annotationView} counts={annotationCounts} onPick={setActiveTab} />
                ) : null}
              </>
            )}
          >
            {panelBodies}
          </PhoneSheet>,
          document.body,
        )
      : null}
    {/* Phone: Survey's bottom dock, whose pill opens the hub on the tab
        used last. Only the walk on screen shows one. */}
    {isPhone && hasPages && onScreen ? (
      <PhoneViewerDock
        walkthroughId={walkthroughId}
        hubLabel={hubRailTab?.label ?? "Pages"}
        hubIcon={hubRailTab?.icon ?? "pages"}
        hubOpen={hubOpen}
        // Survey's togglePanel: open, it shuts; shut, it opens on the tab
        // used last.
        onToggleHub={() => {
          setActiveTab(hubTab);
          setIsCollapsed(hubOpen && activeTab !== "history");
        }}
        onCloseHub={closeSheet}
      />
    ) : null}
    </div>
  );
}
