"use client";

import {
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { DynamicLoadErrorBoundary } from "@/components/dynamic-load-error-boundary";
import { ShareModal } from "@/components/viewer/share-modal";
import { isPlanLimit, planLimitWords, purchaseUiHidden } from "@/lib/purchase-ui";
import { homeList, startDocument, waitingWords } from "@/lib/start-document";
import { desktopHooks } from "@/lib/desktop/desktop-app";
import { unplannedFailureWords } from "@/lib/unplanned-failure-words";
import {
  NEW_WALK_REFUSED_EVENT,
  isNewWalk,
  listNewWalks,
  noNewWalks,
  subscribeNewWalks,
  withNewWalks,
  type NewWalkRefusal,
} from "@/lib/desktop/new-walk-list";
import { keepHomePage } from "@/lib/last-home-page";
import {
  applyWalkthroughStatDeltas,
  applyWalkthroughStatEvent,
  consumeWalkthroughStatDeltas,
  type WalkthroughStats,
} from "./home-stats";
import { DUPLICATE_TOAST } from "./home/use-document-actions";
import { deleteWalkthroughsInChunks } from "./home/delete-in-chunks";
import { duplicateWalkthrough, keepInProjects, NOT_IN_PROJECT } from "./home/duplicate-walkthrough";
import { projectIdsOf } from "./home/documents-bulk";
import type { OrganizationWorkspace } from "@/lib/organizations";
import type {
  TemplateRecord,
  WalkthroughListPage,
  WalkthroughListPageInfo,
} from "@/lib/walkthroughs";
import {
  addWalkthroughEventListener,
  walkthroughHomeStatDeltaEventTypes,
  type WalkthroughHomeStatDeltaEvent,
  type WalkthroughHomeStatDeltaEventType,
} from "@/lib/walkthrough-events";
import { useWithRecentOpens } from "@/lib/walkthrough-opened";
import { dispatchQueuedWalkthroughOpen } from "@/lib/walkthrough-open-queue";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import {
  announceWalkthroughRename,
  withRecentWalkthroughRenames,
} from "@/lib/walkthrough-rename-sync";
import {
  saveWalkthroughRename,
  WALKTHROUGH_RENAME_REFUSED_EVENT,
  withPendingWalkthroughRenames,
  type WalkthroughRenameRefusal,
} from "@/lib/walkthrough-rename-outbox";
import { rememberWalkthroughPreviewUrl } from "@/lib/walkthrough-preview-handoff";
import { sampleDrawing } from "@/components/device/device-files";
import { copyLiveThumbnail } from "@/lib/device-cache/live-thumbnail-cache";
import { preloadWalkthroughViewerCode } from "@/lib/walkthrough-open-warmup";
import { fetchAhead } from "@/lib/fetch-ahead";
import { loadNotesEditor } from "@/components/viewer/pin-layer/deferred-tiptap-editor";
import { loadShortcutsSheet } from "./home/help-support-dialog";
import type { HomeSection, SettingsUser, Walkthrough } from "./home/home-types";
import { HomeIndex } from "./home/home-index";
import { HomeToastProvider, useHomeToast } from "./home/home-toast";
import { EditorialSidebar } from "./home/home-sidebar";
import { PhoneHomeTabs, useHomeTabsNav } from "./home/phone-home-tabs";
import { PullToRefresh } from "./home/use-pull-to-refresh";
import { useHomePhone } from "./home/home-pointer";
import { useExitPresence } from "@/components/viewer/use-exit-presence";
import { useKeptWhileLeaving } from "./home/home-popover";
import { DIALOG_EXIT_MS } from "@/components/dialog-look";
import { homeViewCounts, type HomeView } from "./home/home-views";
import { labelCounts, useHomeLabels } from "./home/home-labels";
import { EMPTY_HOME_FILTER, pickRailLabel, railLabel, type HomeFilter } from "./home/home-filter-model";
import { ArchivePanel } from "./home/archive-panel";
import { SendToAppDialog } from "@/components/viewer/send-to-app-dialog";
import { LibraryPanel } from "./home/library-panel";
import { importSource, type ImportSource } from "./home/import-source";
import { NewDocumentDialog } from "./home/new-document-dialog";
import { NewDocumentPicker } from "./home/new-document-picker";
import { NewProjectDialog } from "./home/new-project-dialog";
import { projectLimitFor } from "./home/project-data";
import { ProjectsPanel } from "./home/projects-panel";
import { TemplatesSkeleton } from "./templates/templates-skeleton";
import { SettingsView, type SettingsSection } from "./home/settings-view";
import { DialogExitHost } from "@/components/dialog-presence";
import { OverWalk, useHomeWindowAsked, type HomeWindow } from "@/components/home-over-walk";
import { useCheckoutReturn } from "./home/use-checkout-return";
import { useSuitePlanSync } from "./home/use-suite-plan-sync";
import { RenameWalkthroughDialog } from "./home/rename-walkthrough-dialog";
import { HoldStill } from "@/components/hold-still";
import { useConfirmDialog } from "@/components/confirm-dialog";
import type { WalkthroughCardAction } from "./home/walkthrough-card-menu";

// Walkthroughs deleted from Home in this session. A Home list that arrives
// later from a cache (the router's or the tab shell's) can still name one;
// it stays off the list (Muse, 2026-11-25).
const deletedThisSession = new Set<string>();

/** The server's words at the plan's limit; that toast links to the plans and
 * stays 10s, as Survey's does. */
const PLAN_LIMIT_TOAST_MS = 10_000;

function withoutDeleted<T extends { id: string }>(list: T[]): T[] {
  return deletedThisSession.size === 0
    ? list
    : list.filter((item) => !deletedThisSession.has(item.id));
}

/** The list as Home shows it: no walk deleted here, renames made here shown
 * (kept offline, or saved but newer than the list Home was handed). */
function shownOnHome<T extends { id: string; name: string }>(list: T[]): T[] {
  return withPendingWalkthroughRenames(withRecentWalkthroughRenames(withoutDeleted(list)));
}

const loadTemplatesPanel = () => import("./templates-panel").then((mod) => mod.TemplatesPanel);
const DeferredTemplatesPanel = dynamic(loadTemplatesPanel,
// The loaded page's own boxes while its code loads, so nothing moves (KAL-907).
{ loading: () => <TemplatesSkeleton /> });

// The home screens read the shared colour names from globals.css (--paper,
// --ink, --rule and so on), so they follow the Appearance setting.
const homeSurface: CSSProperties = {
  background: "var(--paper)",
  color: "var(--ink)",
};

function parseHomeSection(
  value: string | null | undefined,
): HomeSection | null {
  if (value === "projects" || value === "settings" || value === "templates" || value === "library" || value === "home" || value === "archive") {
    return value;
  }
  return null;
}

function parseSettingsSection(value: string | null | undefined): SettingsSection | null {
  if (
    value === "general" ||
    value === "annotations" ||
    value === "nodes" ||
    value === "capture" ||
    value === "connected" ||
    value === "subscription" ||
    value === "company" ||
    value === "crash-reports" ||
    value === "privacy"
  ) {
    return value;
  }
  return null;
}

function deferStateSync(callback: () => void) {
  let cancelled = false;
  queueMicrotask(() => {
    if (!cancelled) callback();
  });
  return () => {
    cancelled = true;
  };
}

type HomeTabContentProps = {
  initialUpdatedAtReferenceTimeMs: number;
  user: SettingsUser;
  walkthroughs: Walkthrough[];
  initialWalkthroughPageInfo: WalkthroughListPageInfo;
  templates: TemplateRecord[];
  initialWorkspace: OrganizationWorkspace | null;
  routeProjectId?: string;
};

/** Every note on Home is a toast in one stack, as Survey's are, so a message
 * never pushes the list down. */
export function HomeTabContent(props: HomeTabContentProps) {
  return (
    <HomeToastProvider>
      <HomeTab {...props} />
    </HomeToastProvider>
  );
}

function HomeTab({
  initialUpdatedAtReferenceTimeMs,
  user,
  walkthroughs,
  initialWalkthroughPageInfo,
  templates,
  initialWorkspace,
  routeProjectId,
}: HomeTabContentProps) {
  const [sendTarget, setSendTarget] = useState<{ document: Walkthrough; app: "survey" | "plot" } | null>(null);
  const searchParams = useSearchParams();
  /** The dialog New / Import handed over to. */
  const [making, setMaking] = useState<"document" | "project" | null>(null);
  const [picker, setPicker] = useState<"new" | "storage" | ImportSource | null>(() =>
    routeProjectId || searchParams?.has("project") || searchParams?.has("section")
      ? null : importSource(searchParams?.get("importSource")));
  const [uploading, setUploading] = useState(false);
  const [, startTransition] = useTransition();
  const [visibleWalkthroughs, setVisibleWalkthroughs] = useState(() =>
    shownOnHome(withNewWalks(walkthroughs)),
  );
  const [walkthroughPageInfo, setWalkthroughPageInfo] = useState(
    initialWalkthroughPageInfo,
  );
  const [isLoadingMoreWalkthroughs, setIsLoadingMoreWalkthroughs] =
    useState(false);
  const [loadMoreWalkthroughsError, setLoadMoreWalkthroughsError] = useState<
    string | null
  >(null);
  // Pages past the first have been read (the list reads them by itself).
  const readPastFirstPageRef = useRef(false);
  const [workspace, setWorkspace] =
    useState<OrganizationWorkspace | null>(initialWorkspace);

  const [selectMode, setSelectMode] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [shareTarget, setShareTarget] = useState<{ id: string; name: string } | null>(null);
  const [renameTarget, setRenameTarget] = useState<Walkthrough | null>(null);
  const { show: showToast } = useHomeToast();
  const duplicatingRef = useRef(false);
  const router = useRouter();
  // A plan bought on kalvoe.com, or through Walkthru's checkout (which sends
  // the buyer back here), turns on as soon as Walkthru opens (KAL-856).
  useSuitePlanSync(user.accountPlan !== "developer");
  useCheckoutReturn(user.accountPlan, (text) => showToast({ text }));

  const [searchQuery, setSearchQuery] = useState("");
  const [searchState, setSearchState] = useState<{
    query: string;
    walkthroughs: Walkthrough[];
    pageInfo: WalkthroughListPageInfo;
  } | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  // Bumped when Home changed documents, so a server search asks again.
  const [searchRefresh, setSearchRefresh] = useState(0);
  // All files, Shared by me or Shared with me (the side menu's Documents fold).
  const [homeView, setHomeView] = useState<HomeView>("all");
  // Filter's Project, Labels and Edited (KAL-907 round 4); the rail's
  // Labels group picks a label through it.
  const [homeFilter, setHomeFilter] = useState<HomeFilter>(EMPTY_HOME_FILTER);

  function handleSearchQueryChange(nextQuery: string) {
    setSearchQuery(nextQuery);
    setSearchError(null);
  }

  const linkedProjectId = routeProjectId ?? (searchParams?.get("project") || null);
  const linkedDocId = searchParams?.get("doc") || null;
  const requestedHomeSection = routeProjectId ? "projects" : (parseHomeSection(searchParams?.get("section"))
    ?? (linkedProjectId ? "projects" : "home"));
  const [homeSection, setHomeSection] = useState<HomeSection>(() => {
    return requestedHomeSection;
  });
  // Settings opens as a dialog over the section it was opened from, as
  // Survey's does (KAL-917); that section stays drawn behind it.
  const [listSection, setListSection] = useState<Exclude<HomeSection, "settings">>(() =>
    requestedHomeSection === "settings" ? "home" : requestedHomeSection);
  useEffect(() => {
    if (homeSection !== "settings") setListSection(homeSection);
    // Home stays mounted behind an open walk, whose address names no page.
    if (window.location.pathname === "/") keepHomePage(homeSection);
  }, [homeSection]);
  const shownSection = homeSection === "settings" ? listSection : homeSection;
  // Asked for from an open walk: drawn over the walk, not over Home.
  const [overWalk, setOverWalk] = useState<{ which: HomeWindow; open: boolean } | null>(null);
  useHomeWindowAsked((which) => {
    setOverWalk({ which, open: true });
    if (which === "storage") setPicker("storage");
    else setSettingsSection("general");
  });
  if (homeSection === "settings" && overWalk) setOverWalk(null);
  const settingsOverWalk = homeSection !== "settings" && overWalk?.which === "settings";
  const settingsOpen = homeSection === "settings" || (settingsOverWalk && overWalk.open);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>(() => {
    return parseSettingsSection(searchParams?.get("tab")) ?? "general";
  });
  const [hasOpenedTemplates, setHasOpenedTemplates] = useState(
    () => parseHomeSection(searchParams?.get("section")) === "templates",
  );

  useEffect(() => {
    const next = requestedHomeSection;
    const requestedSettingsTab =
      next === "settings" ? parseSettingsSection(searchParams?.get("tab")) : null;
    return deferStateSync(() => {
      setHomeSection(next);
      if (requestedSettingsTab) setSettingsSection(requestedSettingsTab);
      if (next === "templates") setHasOpenedTemplates(true);
      if (next !== "home") {
        setSearchQuery("");
      }
    });
  }, [requestedHomeSection, searchParams]);

  // An open walk's account menu asks for Connected Storage by the address
  // (?storage=1); the address drops it, so a reload doesn't ask again.
  const storageAsked = Boolean(searchParams?.has("storage"));
  useEffect(() => {
    if (!storageAsked) return;
    return deferStateSync(() => {
      setPicker("storage");
      router.replace("/");
    });
  }, [router, storageAsked]);

  function selectHomeSection(next: HomeSection) {
    // Sections switch at once, as Survey's do (KAL-907 round 5: no fade).
    const apply = () => {
      if (next === "templates") setHasOpenedTemplates(true);
      // Settings always opens on General, as Survey's: a page left days ago
      // is not the one asked for now. A link that names a page still wins.
      if (next === "settings") setSettingsSection("general");
      if (next !== "home") {
        setSearchQuery("");
      }
      setHomeSection(next);
    };
    apply();
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    params.delete("importSource");
    if (next !== "projects") {
      params.delete("project");
      params.delete("doc");
    }
    if (next === "home") {
      params.delete("section");
    } else {
      params.set("section", next);
    }
    if (next !== "settings") {
      params.delete("tab");
    }
    const query = params.toString();
    router.replace?.(query ? `/?${query}` : "/", { scroll: false });
  }

  function closeSettings() {
    if (homeSection === "settings") selectHomeSection(listSection);
    else setOverWalk({ which: "settings", open: false });
  }

  function openUpgradeSettings() {
    setSettingsSection("subscription");
    setHomeSection("settings");
    setSearchQuery("");
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    params.set("section", "settings");
    params.set("tab", "subscription");
    router.replace?.(`/?${params.toString()}`, { scroll: false });
  }

  const mountedRef = useRef(true);
  const workspaceFetchSeqRef = useRef(0);
  const workspaceUnreadRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshWorkspace = useCallback(async () => {
    const seq = ++workspaceFetchSeqRef.current;
    workspaceUnreadRef.current = true;
    try {
      const response = await fetch("/api/workspace", { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as
        | { ok: true; workspace: OrganizationWorkspace | null }
        | { ok: false; reason?: string };
      if (mountedRef.current && seq === workspaceFetchSeqRef.current && body.ok) {
        setWorkspace(body.workspace);
        workspaceUnreadRef.current = false;
      }
    } catch {
      // Settings can still render account controls without workspace data.
    }
  }, []);

  useEffect(() => {
    void refreshWorkspace();
  }, [refreshWorkspace]);
  // The company could not be read when Home opened: Settings asks again, or
  // Company would be missing from it until the next start.
  useEffect(() => {
    if (settingsOpen && workspaceUnreadRef.current) void refreshWorkspace();
  }, [refreshWorkspace, settingsOpen]);

  const trimmedSearchQuery = searchQuery.trim();
  const needsServerSearch =
    trimmedSearchQuery.length > 0 && walkthroughPageInfo.hasNextPage;
  const activeSearchResults =
    needsServerSearch &&
    searchState &&
    searchState.query === trimmedSearchQuery
      ? searchState
      : null;
  const isSearchingWalkthroughs =
    needsServerSearch && !activeSearchResults && !searchError;

  useEffect(() => {
    if (!needsServerSearch) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: trimmedSearchQuery });
        const response = await fetch(`/api/walkthroughs/home?${params}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Home search failed: ${response.status}`);
        }
        const page = (await response.json()) as WalkthroughListPage;
        if (controller.signal.aborted) return;
        setSearchError(null);
        setSearchState({
          query: trimmedSearchQuery,
          walkthroughs: shownOnHome(page.walkthroughs),
          pageInfo: page.pageInfo,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("[home] search:failed", error);
        setSearchError("Couldn't search all documents.");
      }
    }, 100);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    needsServerSearch,
    trimmedSearchQuery,
    initialUpdatedAtReferenceTimeMs,
    searchRefresh,
  ]);

  useEffect(() => {
    return deferStateSync(() => {
      const deltas = consumeWalkthroughStatDeltas(initialUpdatedAtReferenceTimeMs);
      const first = shownOnHome(withNewWalks(walkthroughs)).map((walkthrough) => ({
        ...walkthrough,
        stats: walkthrough.stats
          ? applyWalkthroughStatDeltas(walkthrough.stats, deltas[walkthrough.id])
          : walkthrough.stats,
      }));
      // The server sends the first page again. The older rows already read
      // stay, so the list doesn't shrink and read them all once more.
      const cursor = initialWalkthroughPageInfo.nextCursor;
      const keepsOlder = readPastFirstPageRef.current && cursor !== null;
      setVisibleWalkthroughs((prev) => keepsOlder
        ? appendNewWalkthroughs(first, prev.filter((row) => Date.parse(row.updated_at) <= Date.parse(cursor.updatedAt)))
        : first);
      if (!keepsOlder) {
        readPastFirstPageRef.current = false;
        setWalkthroughPageInfo(initialWalkthroughPageInfo);
      }
      setLoadMoreWalkthroughsError(null);
      setIsLoadingMoreWalkthroughs(false);
    });
  }, [walkthroughs, initialWalkthroughPageInfo, initialUpdatedAtReferenceTimeMs]);

  useEffect(() => {
    function updateStats(
      walkthroughId: string,
      updater: (stats: WalkthroughStats) => WalkthroughStats,
    ) {
      const mapList = (prev: Walkthrough[]) =>
        prev.map((walkthrough) => {
          if (walkthrough.id !== walkthroughId) return walkthrough;
          const current = walkthrough.stats ?? {
            floors: 0,
            nodes: 0,
            notes: 0,
            photos: 0,
            audioMs: 0,
            fileFormat: null,
          };
          return { ...walkthrough, stats: updater(current) };
        });
      setVisibleWalkthroughs(mapList);
      setSearchState((prev) =>
        prev ? { ...prev, walkthroughs: mapList(prev.walkthroughs) } : prev,
      );
    }

    function onHomeStatEvent(event: WalkthroughHomeStatDeltaEvent) {
      const walkthroughId = event.detail?.walkthroughId;
      if (!walkthroughId) return;
      switch (event.type) {
        case "walkthrough.node.placed":
          updateStats(walkthroughId, (stats) =>
            applyWalkthroughStatEvent(stats, { nodesDelta: 1 }),
          );
          return;
        case "walkthrough.node.createFailed":
        case "walkthrough.node.deleted":
          updateStats(walkthroughId, (stats) =>
            applyWalkthroughStatEvent(stats, { nodesDelta: -1 }),
          );
          return;
        case "walkthrough.notes.changed":
          if (!event.detail?.delta) return;
          updateStats(walkthroughId, (stats) =>
            applyWalkthroughStatEvent(stats, { notesDelta: event.detail.delta }),
          );
          return;
        case "walkthrough.media.started":
          if (event.detail?.kind !== "photo") return;
          updateStats(walkthroughId, (stats) =>
            applyWalkthroughStatEvent(stats, { photosDelta: 1 }),
          );
          return;
        case "walkthrough.media.confirmed":
          if (event.detail?.kind === "audio") {
            if (!event.detail.durationMs || event.detail.durationMs <= 0) return;
            updateStats(walkthroughId, (stats) =>
              applyWalkthroughStatEvent(stats, {
                audioMsDelta: event.detail.durationMs ?? 0,
              }),
            );
            return;
          }
          if (event.detail?.kind !== "photo" || event.detail.counted) return;
          updateStats(walkthroughId, (stats) =>
            applyWalkthroughStatEvent(stats, { photosDelta: 1 }),
          );
          return;
        case "walkthrough.media.failed":
          if (event.detail?.kind !== "photo" || !event.detail.counted) return;
          updateStats(walkthroughId, (stats) =>
            applyWalkthroughStatEvent(stats, { photosDelta: -1 }),
          );
          return;
        case "walkthrough.recording.completed":
          if (!event.detail?.durationMs) return;
          updateStats(walkthroughId, (stats) =>
            applyWalkthroughStatEvent(stats, {
              audioMsDelta: event.detail.durationMs ?? 0,
            }),
          );
      }
    }

    const removeListeners = walkthroughHomeStatDeltaEventTypes.map((eventType) =>
      addWalkthroughEventListener<WalkthroughHomeStatDeltaEventType>(
        eventType,
        onHomeStatEvent,
      ),
    );
    return () => {
      for (const removeListener of removeListeners) removeListener();
    };
  }, []);

  useEffect(
    () =>
      // A rename from a walkthrough's tab shows on its Home card too.
      addWalkthroughEventListener("walkthrough.renamed", (event) => {
        const { walkthroughId, name } = event.detail;
        const applyRename = (prev: Walkthrough[]) =>
          prev.some((item) => item.id === walkthroughId && item.name !== name)
            ? prev.map((item) => (item.id === walkthroughId ? { ...item, name } : item))
            : prev;
        setVisibleWalkthroughs(applyRename);
        setSearchState((prev) =>
          prev ? { ...prev, walkthroughs: applyRename(prev.walkthroughs) } : prev,
        );
      }),
    [],
  );

  // Walks started in the desktop app that the server doesn't have yet
  // (KAL-997). Once it has one, the list is read again for its real row.
  const newWalks = useSyncExternalStore(subscribeNewWalks, listNewWalks, noNewWalks);
  const newWalksBefore = useRef(newWalks.length);
  useEffect(() => {
    const sent = newWalks.length < newWalksBefore.current;
    newWalksBefore.current = newWalks.length;
    if (sent) router.refresh();
    if (newWalks.length === 0) return;
    return deferStateSync(() => setVisibleWalkthroughs((prev) => shownOnHome(withNewWalks(prev))));
  }, [newWalks, router]);

  useEffect(() => {
    const onRefused = (event: Event) => {
      const { name, reason } = (event as CustomEvent<NewWalkRefusal>).detail;
      if (isPlanLimit(reason)) reportUploadFailure(reason);
      else showToast({ kind: "error", text: `\u201c${name}\u201d: ${reason}` });
    };
    window.addEventListener(NEW_WALK_REFUSED_EVENT, onRefused);
    return () => window.removeEventListener(NEW_WALK_REFUSED_EVENT, onRefused);
  });

  useEffect(() => {
    // A rename kept offline that the server turned down once it went up.
    const onRefused = (event: Event) => {
      const reason = (event as CustomEvent<WalkthroughRenameRefusal>).detail?.reason;
      if (reason) showToast({ kind: "error", text: reason });
    };
    window.addEventListener(WALKTHROUGH_RENAME_REFUSED_EVENT, onRefused);
    return () => window.removeEventListener(WALKTHROUGH_RENAME_REFUSED_EVENT, onRefused);
  }, [showToast]);

  // The viewer first, so the first open in this session doesn't wait on it;
  // then what must open with no internet.
  useEffect(() => fetchAhead([preloadWalkthroughViewerCode, loadTemplatesPanel, loadShortcutsSheet, loadNotesEditor]), []);

  useEffect(
    () =>
      addWalkthroughEventListener("walkthrough.tab.activated", (event) => {
        if (event.detail?.kind !== "home" || !homeList.stale) return;
        homeList.stale = false;
        router.refresh();
      }),
    [router],
  );

  function openWalkthroughTab(id: string, name: string) {
    // Authenticated Home is owned by TabShell. A location fallback remounts
    // the app before the shell listener can paint its immediate loading state.
    const matched =
      activeSearchResults?.walkthroughs.find((walkthrough) => walkthrough.id === id) ??
      visibleWalkthroughs.find((walkthrough) => walkthrough.id === id);
    rememberWalkthroughPreviewUrl(id, matched?.thumbnail?.signedUrl);
    dispatchQueuedWalkthroughOpen({ walkthroughId: id, name });
  }

  /** At the plan's limit: why, with the plans (Survey's toast). */
  function reportPlanLimit(text: string, replaces?: string) {
    showToast({
      text,
      replaces,
      duration: PLAN_LIMIT_TOAST_MS,
      action: purchaseUiHidden() ? undefined : { label: "See plans", onClick: openUpgradeSettings },
    });
  }

  /** Why an upload failed, with Retry; at the plan's limit, the plans. */
  function reportUploadFailure(text: string, retry?: () => void) {
    if (isPlanLimit(text)) {
      reportPlanLimit(planLimitWords(text));
      return;
    }
    showToast({ text, kind: "error", action: retry ? { label: "Try again", onClick: retry } : undefined });
  }

  // The upload runs behind Home, as Survey's does: New / Import says
  // "Uploading…" while it does, and the document opens when it is ready.
  async function handleUpload(file: File, projectId?: string, wanted?: () => boolean, oneOfMany = false): Promise<boolean> {
    console.log("[home] upload:start", { name: file.name, size: file.size });
    setUploading(true);
    try {
      return await runUpload(file, projectId, wanted, oneOfMany);
    } finally {
      setUploading(false);
    }
  }

  // The empty page's sample goes up like any other file, so its marks and
  // photos are kept.
  const [sampleBusy, setSampleBusy] = useState(false);
  async function trySample() {
    if (sampleBusy || uploading) return;
    setSampleBusy(true);
    try {
      const file = await sampleDrawing();
      if (file) await handleUpload(file);
      else showToast({ kind: "error", text: "Couldn’t open the sample drawing. Check your connection and try again." });
    } finally {
      setSampleBusy(false);
    }
  }

  /** `wanted` false once the upload is done: it stays in the list, and says so, instead of opening. `oneOfMany`: the caller says how many went in, and a failure names its file. True when the document was made. */
  async function runUpload(file: File, projectId?: string, wanted?: () => boolean, oneOfMany = false): Promise<boolean> {
    const retry = () => { void handleUpload(file, projectId, wanted, oneOfMany); };
    const started = await startDocument(file, {
      userId: user.id,
      projectId,
      onNote: (text) => showToast({ text, kind: "error" }),
    });
    if (!started.ok) {
      const named = oneOfMany && !isPlanLimit(started.reason) ? `\u201c${file.name}\u201d: ${started.reason}` : started.reason;
      reportUploadFailure(named, started.retry ? retry : undefined);
      return false;
    }
    const { walkthroughId, name } = started;
    if (started.waiting) {
      showToast({ text: waitingWords(name) });
      if (!wanted || wanted()) openWalkthroughTab(walkthroughId, name);
      return true;
    }

    // Home's list and count come from the server: read them again when Home
    // is shown next, not now, so the refresh can't race the new walk's tab
    // opening (Walkthu #359).
    if (wanted && !wanted()) {
      if (!oneOfMany) showToast({ text: `“${name}” was made. It is in your documents.` });
      router.refresh();
      return true;
    }
    homeList.stale = true;
    openWalkthroughTab(walkthroughId, name);
    return true;
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds(new Set());
  }

  /**
   * Deletes documents forever after a confirm: Select mode's picks, or the
   * ones Documents names. With `notOwned`, the rest of a mixed pick whose
   * own documents already went to Archive (KAL-931 D12).
   */
  async function handleDeleteSelected(request?: { ids: string[]; notOwned?: boolean }) {
    const ids = Array.isArray(request?.ids) ? request.ids : [...selectedIds];
    if (ids.length === 0) return;
    const noun = `${ids.length} ${request?.notOwned ? "company " : ""}document${ids.length === 1 ? "" : "s"}`;
    const confirmed = await confirm({
      title: request?.notOwned ? `Delete forever ${noun} you don’t own?` : `Delete ${noun}?`,
      message: `${ids.length === 1 ? "Its" : "Their"} Nodes, photos, notes and recordings go too. This can’t be undone.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!confirmed) return;

    // Not inside a transition: React holds a transition's updates until it
    // ends, so the "Deleting…" notice would never show.
    if (await runDelete(ids, `Deleting ${ids.length} document${ids.length === 1 ? "" : "s"}…`)) {
      exitSelectMode();
    }
  }

  /**
   * Deletes, showing that it is working, and takes the walkthroughs off the
   * list once the server says they are gone (already gone counts). A failure,
   * even a dropped connection, always says so: the confirm box never just
   * closes on nothing (Muse, 2026-11-25). More than 100 go in chunks; the
   * ones that went leave the list even when a later chunk fails.
   */
  async function runDelete(ids: string[], busyText: string): Promise<boolean> {
    showToast({ text: busyText });
    const here = ids.filter(isNewWalk);
    const { deleted, failed, reason } = await deleteWalkthroughsInChunks(ids.filter((id) => !here.includes(id)));
    // A walk the server doesn't have yet goes from this computer.
    for (const id of here) {
      const gone = await desktopHooks.dropNewWalk?.(id).then(() => true, () => false);
      (gone ? deleted : failed).push(id);
    }
    for (const id of deleted) {
      deletedThisSession.add(id);
      dispatchWalkthroughEvent("walkthrough.close", { walkthroughId: id });
    }
    if (deleted.length) {
      setVisibleWalkthroughs((prev) => withoutDeleted(prev));
      setSearchState((prev) =>
        prev ? { ...prev, walkthroughs: withoutDeleted(prev.walkthroughs) } : prev,
      );
      router.refresh();
    }
    if (failed.length) {
      showToast({
        kind: "error",
        text: `Couldn\u2019t delete: ${deleted.length
          ? `${deleted.length} deleted, ${failed.length} not: ${reason ?? "Try again."}`
          : reason ?? "Try again."}`,
      });
      return false;
    }
    showToast({ text: deleted.length === 1 ? "Deleted" : `Deleted ${deleted.length} documents` });
    return true;
  }

  function handleWalkthroughAction(action: WalkthroughCardAction, walkthrough: Walkthrough) {
    if (action === "open") {
      openWalkthroughTab(walkthrough.id, walkthrough.name);
    } else if (action === "share") {
      setShareTarget(walkthrough);
    } else if (action === "rename") {
      setRenameTarget(walkthrough);
    } else if (action === "duplicate") {
      void handleDuplicate(walkthrough);
    } else if (action === "send-survey" || action === "send-plot") {
      setSendTarget({ document: walkthrough, app: action === "send-survey" ? "survey" : "plot" });
    } else if (action === "delete") {
      void confirm({
        title: `Delete \u201c${walkthrough.name}\u201d?`,
        message: "Its Nodes, photos, notes and recordings go too. This can\u2019t be undone.",
        confirmLabel: "Delete",
        danger: true,
      }).then((confirmed) => {
        if (!confirmed) return;
        void runDelete([walkthrough.id], `Deleting \u201c${walkthrough.name}\u201d\u2026`);
      });
    }
  }

  async function handleDuplicate(walkthrough: Walkthrough) {
    if (duplicatingRef.current) return;
    duplicatingRef.current = true;
    showToast({ text: `Duplicating “${walkthrough.name}”…`, duration: 0, replaces: DUPLICATE_TOAST });
    try {
      const result = await duplicateWalkthrough(walkthrough.id);
      if (!result.ok) {
        if (isPlanLimit(result.reason)) reportPlanLimit(planLimitWords(result.reason), DUPLICATE_TOAST);
        else showToast({ kind: "error", replaces: DUPLICATE_TOAST, text: `Couldn’t duplicate: ${result.reason}` });
        return;
      }
      await copyLiveThumbnail(walkthrough.id, result.walkthroughId).catch(() => {});
      const kept = await keepInProjects(result.walkthroughId, projectIdsOf(walkthrough));
      showToast(kept ? { text: "Duplicated", replaces: DUPLICATE_TOAST } : { kind: "error", text: NOT_IN_PROJECT, replaces: DUPLICATE_TOAST });
      router.refresh();
    } catch (error) {
      showToast({
        kind: "error",
        replaces: DUPLICATE_TOAST,
        text: unplannedFailureWords("Couldn’t duplicate the document", error),
      });
    } finally {
      duplicatingRef.current = false;
    }
  }

  async function handleRename(walkthrough: Walkthrough, name: string): Promise<string | null> {
    const result = await saveWalkthroughRename({
      walkthroughId: walkthrough.id,
      name,
      expectedName: walkthrough.name,
    });
    if ("queued" in result) {
      // No connection: the rename is kept on this device and goes up by
      // itself when the connection is back (#1029).
      const showName = (prev: Walkthrough[]) =>
        prev.map((item) => (item.id === walkthrough.id ? { ...item, name } : item));
      setVisibleWalkthroughs(showName);
      setSearchState((prev) => (prev ? { ...prev, walkthroughs: showName(prev.walkthroughs) } : prev));
      announceWalkthroughRename(walkthrough.id, name);
      return null;
    }
    if (!result.ok) {
      if ("currentName" in result && result.currentName) {
        // Renamed elsewhere: the card, open dialog, and any open tab adopt that name now.
        const currentName = result.currentName;
        setVisibleWalkthroughs((prev) =>
          prev.map((item) => (item.id === walkthrough.id ? { ...item, name: currentName } : item)),
        );
        setSearchState((prev) =>
          prev
            ? {
                ...prev,
                walkthroughs: prev.walkthroughs.map((item) =>
                  item.id === walkthrough.id ? { ...item, name: currentName } : item,
                ),
              }
            : prev,
        );
        setRenameTarget((prev) =>
          prev && prev.id === walkthrough.id ? { ...prev, name: currentName } : prev,
        );
        announceWalkthroughRename(walkthrough.id, currentName);
      }
      return result.reason;
    }
    setVisibleWalkthroughs((prev) =>
      prev.map((item) =>
        item.id === walkthrough.id ? { ...item, name, updated_at: result.updatedAt } : item,
      ),
    );
    setSearchState((prev) =>
      prev
        ? {
            ...prev,
            walkthroughs: prev.walkthroughs.map((item) =>
              item.id === walkthrough.id
                ? { ...item, name, updated_at: result.updatedAt }
                : item,
            ),
          }
        : prev,
    );
    // An open tab for this walkthrough, here or in another tab, shows it too.
    announceWalkthroughRename(walkthrough.id, name);
    router.refresh();
    return null;
  }

  function handleShareSelected() {
    if (selectedIds.size !== 1) return;
    const [id] = selectedIds;
    setShareTarget(labelSource.find((walkthrough) => walkthrough.id === id) ?? null);
  }

  /** The next page, or with `rest` every page left, shown together so a long
   * list is drawn once and not once a page. */
  async function handleLoadMoreWalkthroughs(rest = false) {
    const search = rest ? null : activeSearchResults;
    let pageInfo = (search ?? { pageInfo: walkthroughPageInfo }).pageInfo;
    if (!pageInfo.hasNextPage || !pageInfo.nextCursor || isLoadingMoreWalkthroughs) {
      return;
    }

    setIsLoadingMoreWalkthroughs(true);
    setLoadMoreWalkthroughsError(null);

    const rows: Walkthrough[] = [];
    try {
      do {
        const params = new URLSearchParams({
          beforeUpdatedAt: pageInfo.nextCursor!.updatedAt,
          beforeId: pageInfo.nextCursor!.id,
          limit: "100",
        });
        if (search) params.set("q", search.query);
        const response = await fetch(`/api/walkthroughs/home?${params}`);
        if (!response.ok) {
          throw new Error(`Home page request failed: ${response.status}`);
        }
        const page = (await response.json()) as WalkthroughListPage;
        rows.push(...shownOnHome(page.walkthroughs));
        pageInfo = page.pageInfo;
      } while (rest && mountedRef.current && pageInfo.hasNextPage && pageInfo.nextCursor);
    } catch (error) {
      console.error("[home] load-more:failed", error);
      setLoadMoreWalkthroughsError("Couldn't load more documents.");
    } finally {
      // What was read before a failure shows, and the next press goes on from there.
      if (search) {
        setSearchState((prev) =>
          prev && prev.query === search.query
            ? { ...prev, walkthroughs: appendNewWalkthroughs(prev.walkthroughs, rows), pageInfo }
            : prev,
        );
      } else {
        readPastFirstPageRef.current ||= rows.length > 0;
        setVisibleWalkthroughs((prev) => appendNewWalkthroughs(prev, rows));
        setWalkthroughPageInfo(pageInfo);
      }
      setIsLoadingMoreWalkthroughs(false);
    }
  }

  // Sort, Filter, the counts and Export list speak of every document, as in
  // Survey, so the rest are read once the first are on screen, whichever
  // section that is: the side menu's counts stand beside them all. A read
  // that fails leaves "Load more" at the foot of the list.
  const readsRest =
    walkthroughPageInfo.hasNextPage && !trimmedSearchQuery &&
    !isLoadingMoreWalkthroughs && !loadMoreWalkthroughsError;
  const loadMoreRef = useRef(handleLoadMoreWalkthroughs);
  useEffect(() => {
    loadMoreRef.current = handleLoadMoreWalkthroughs;
  });
  useEffect(() => {
    if (readsRest) void loadMoreRef.current(true);
  }, [readsRest, walkthroughPageInfo]);

  const displayedSearchResults = useMemo(
    () =>
      activeSearchResults ? withoutDeleted(activeSearchResults.walkthroughs) : null,
    [activeSearchResults],
  );
  // A walkthrough opened just now says so on return, before the list is read
  // again (KAL-998, Survey's).
  const listedWalkthroughs = useWithRecentOpens(visibleWalkthroughs, user.id);
  const listedSearchResults = useWithRecentOpens(displayedSearchResults, user.id);
  // The side menu's counts say what is there, not what a search shows, so
  // they hold still while you type (Survey's).
  const sidebarWalkthroughCount = visibleWalkthroughs.length;
  // The Documents fold's views (KAL-907 round 3): counted over the same rows
  // as the All files count, so the three agree.
  const viewCounts = useMemo(
    () => homeViewCounts(visibleWalkthroughs, user.id),
    [visibleWalkthroughs, user.id],
  );
  // This person's labels (KAL-907 round 4), shared by the list and the
  // rail's Labels group, counted over the same rows as All files.
  const labelSource = useMemo(
    () => (displayedSearchResults ? [...visibleWalkthroughs, ...displayedSearchResults] : visibleWalkthroughs),
    [displayedSearchResults, visibleWalkthroughs],
  );
  const homeLabels = useHomeLabels(labelSource, (text) => showToast({ kind: "error", text }));
  const labelRows = useMemo(
    () => labelCounts(homeLabels.byDoc, visibleWalkthroughs.map(({ id }) => id)),
    [homeLabels, visibleWalkthroughs],
  );

  // Settings fades out over the dialog exit time, as Survey's (KAL-907 round 5).
  const [settingsShown] = useExitPresence(settingsOpen, 120);
  // Rename stays for its fade out too (Survey's DialogCard exit).
  const shownRename = useKeptWhileLeaving(renameTarget, DIALOG_EXIT_MS);
  // New / Import stays for its fade out too, showing what it showed.
  const [pickerShown] = useExitPresence(picker !== null, 120);
  const [lastPicker, setLastPicker] = useState(picker);
  if (picker !== null && picker !== lastPicker) setLastPicker(picker);
  const shownPicker = picker ?? (pickerShown ? lastPicker : null);
  // The phone header's first row (Survey's: menu and title, count, Select,
  // avatar) is the rail's; each section puts its count and Select into it.
  const [phoneHeaderSlot, setPhoneHeaderSlot] = useState<HTMLElement | null>(null);
  // Inside the phone app the sections are a tab bar at the foot.
  const tabsNav = useHomeTabsNav();
  // A phone pulls the list down to read it again (Projects reads its own).
  const phoneHome = useHomePhone();
  const homeRootRef = useRef<HTMLDivElement>(null);
  const [projectsReload, setProjectsReload] = useState(0);
  // A phone's header names the project that is open (Survey's phone).
  const [pageTitle, setPageTitle] = useState<string | null>(null);
  const pullRefresh = useCallback(() => {
    readPastFirstPageRef.current = false;
    setSearchRefresh((n) => n + 1);
    setProjectsReload((n) => n + 1);
    router.refresh();
  }, [router]);

  return (
    <div
      ref={homeRootRef}
      data-testid="home-tab-content"
      style={homeSurface}
      className="relative flex h-full min-h-0 text-[13px] leading-[1.4] phone:flex-col"
    >
      <EditorialSidebar
        section={shownSection}
        onChange={selectHomeSection}
        user={user}
        onStorage={() => setPicker("storage")}
        phoneHeaderSlotRef={setPhoneHeaderSlot}
        phoneTitle={shownSection === "projects" || shownSection === "library" ? pageTitle : null}
        templateCount={templates.length}
        walkthroughCount={sidebarWalkthroughCount}
        documentsNav={{
          view: homeView,
          counts: viewCounts,
          onView: (next) => {
            setHomeView(next);
            // A view picked from the rail shows that view whole.
            if (railLabel(homeFilter)) setHomeFilter({ ...homeFilter, labels: [] });
          },
          labels: {
            rows: labelRows,
            picked: railLabel(homeFilter),
            onPick: (label) => setHomeFilter(pickRailLabel(homeFilter, label)),
          },
        }}
      />
      <PullToRefresh hostRef={homeRootRef} enabled={phoneHome} onRefresh={pullRefresh} />

      {shownSection === "projects" ? <ProjectsPanel
        key={JSON.stringify([linkedProjectId, linkedDocId, projectsReload])}
        initialProjectId={linkedProjectId}
        initialDocumentId={linkedDocId}
        editableWalkIds={visibleWalkthroughs.map(({ id }) => id)}
        documents={visibleWalkthroughs}
        userId={user.id}
        account={{ id: user.id, name: user.displayName ?? null, email: user.email ?? null }}
        accountPlan={user.accountPlan}
        onSeePlans={openUpgradeSettings}
        onFile={handleUpload}
        uploading={uploading}
        onChanged={() => router.refresh()}
        phoneHeaderSlot={phoneHeaderSlot}
        onPhoneTitle={setPageTitle}
      /> : null}

      {shownSection === "library" ? <LibraryPanel userId={user.id} phoneHeaderSlot={phoneHeaderSlot} onPhoneTitle={setPageTitle} /> : null}
      {shownSection === "archive" && <ArchivePanel phoneHeaderSlot={phoneHeaderSlot} onRestore={() => router.refresh()} onOpenDocuments={() => selectHomeSection("home")} />}
      {shownPicker && <OverWalk on={overWalk?.which === "storage"}><NewDocumentPicker
        open={picker !== null}
        storageOnly={shownPicker === "storage"}
        initialSource={importSource(shownPicker)}
        onClose={() => {
          setPicker(null);
          if (importSource(picker)) selectHomeSection("home");
        }}
        onFile={(file, projectId) => {
          if (!importSource(picker)) selectHomeSection("home");
          void handleUpload(file, projectId);
        }}
        onNewDocument={() => setMaking("document")}
        onNewProject={() => void (async () => {
          const reason = await projectLimitFor(user.accountPlan, user.id);
          if (reason) reportPlanLimit(reason);
          else setMaking("project");
        })()}
        existingNames={visibleWalkthroughs.map(({ name }) => name)}
      /></OverWalk>}
      {making === "document" ? <NewDocumentDialog
        existingNames={visibleWalkthroughs.map(({ name }) => name)}
        onClose={() => setMaking(null)}
        onCreate={async (file, wanted) => { await handleUpload(file, undefined, wanted); }}
      /> : null}
      {making === "project" ? <NewProjectDialog
        onClose={() => setMaking(null)}
        onCreated={(project, files) => {
          setMaking(null);
          router.push(`/survey-projects/${project.id}`);
          showToast({ text: `Created ${project.name}` });
          void (async () => {
            for (const file of files) await handleUpload(file, project.id, () => false, files.length > 1);
          })();
        }}
      /> : null}

      {hasOpenedTemplates ? (
        <div
          className="min-h-0 flex-1"
          data-surface="home"
          data-surface-current={shownSection === "templates" ? "" : undefined}
          style={{ display: shownSection === "templates" ? "block" : "none" }}
          aria-hidden={shownSection === "templates" ? undefined : true}
        >
          <main className="min-h-0 h-full overflow-y-auto">
            <DynamicLoadErrorBoundary
              title="Couldn’t load templates"
              message="Templates failed to load. Try it again."
              logTag="[templates:load-failed]"
            >
              <DeferredTemplatesPanel
                templates={templates}
                accountPlan={user.accountPlan}
                userId={user.id}
                onUpgradeClick={openUpgradeSettings}
                phoneHeaderSlot={shownSection === "templates" ? phoneHeaderSlot : null}
              />
            </DynamicLoadErrorBoundary>
          </main>
        </div>
      ) : null}
      {settingsShown ? (
        <OverWalk on={settingsOverWalk}>
        {/* It stays while it fades (leaving); on a phone Back closes it
            (components/dialog-presence.tsx). */}
        <DialogExitHost onBack={settingsOpen ? closeSettings : undefined}>
          <SettingsView
            leaving={!settingsOpen}
            user={user}
            workspace={workspace}
            section={settingsSection}
            onSectionChange={setSettingsSection}
            onWorkspaceChanged={refreshWorkspace}
            onClose={closeSettings}
          />
        </DialogExitHost>
        </OverWalk>
      ) : null}
      <div
        className="min-h-0 flex-1"
        data-surface="home"
        data-surface-current={shownSection === "home" ? "" : undefined}
        style={{ display: shownSection === "home" ? "flex" : "none" }}
        aria-hidden={shownSection === "home" ? undefined : true}
      >
        <HoldStill hidden={shownSection !== "home"}><HomeIndex
          // Documents stays mounted behind the other sections; only while it
          // is the section on screen does its count and Select fill the
          // shared header row (Projects and Templates showed "10 files").
          phoneHeaderSlot={shownSection === "home" ? phoneHeaderSlot : null}
          userId={user.id}
          account={user}
          view={homeView}
          onViewChange={setHomeView}
          filter={homeFilter}
          onFilterChange={setHomeFilter}
          labels={homeLabels}
          initialUpdatedAtReferenceTimeMs={initialUpdatedAtReferenceTimeMs}
          walkthroughs={listedWalkthroughs}
          searchResults={listedSearchResults}
          isSearchingWalkthroughs={isSearchingWalkthroughs}
          searchWalkthroughsError={searchError}
          hasMoreTotalWalkthroughs={walkthroughPageInfo.hasNextPage}
          templates={templates}
          selectMode={selectMode}
          selectedIds={selectedIds}
          query={searchQuery}
          onQueryChange={handleSearchQueryChange}
          onToggleSelect={toggleSelected}
          onOpenWalkthrough={openWalkthroughTab}
          onEnterSelectMode={() => setSelectMode(true)}
          onExitSelectMode={exitSelectMode}
          onDeleteSelected={handleDeleteSelected}
          onShareSelected={handleShareSelected}
          onWalkthroughAction={handleWalkthroughAction}
          onChanged={() => {
            setSearchRefresh((n) => n + 1);
            router.refresh();
          }}
          hasMoreWalkthroughs={
            activeSearchResults
              ? activeSearchResults.pageInfo.hasNextPage
              : needsServerSearch
                ? false
                : walkthroughPageInfo.hasNextPage
          }
          isLoadingMoreWalkthroughs={isLoadingMoreWalkthroughs}
          loadMoreWalkthroughsError={loadMoreWalkthroughsError}
          onLoadMoreWalkthroughs={() => void handleLoadMoreWalkthroughs()}
          onJumpToTemplates={() => selectHomeSection("templates")}
          onNewImport={() => setPicker("new")}
          onUpload={(f) => {
            startTransition(() => {
              void handleUpload(f);
            });
          }}
          onUploadMany={(files) => {
            // One after another, so each finishes before the next starts.
            startTransition(() => {
              void (async () => {
                for (const f of files) await handleUpload(f, undefined, undefined, files.length > 1);
              })();
            });
          }}
          uploading={uploading}
          sample={{ busy: sampleBusy, open: () => void trySample() }}
        /></HoldStill>
      </div>
      {tabsNav ? <PhoneHomeTabs section={shownSection} onChange={selectHomeSection} /> : null}

      {sendTarget && <SendToAppDialog walkthroughId={sendTarget.document.id} title={sendTarget.document.name} target={sendTarget.app}
        onClose={() => setSendTarget(null)} onLateNews={(text, kind) => showToast({ text, kind: kind === "error" ? "error" : "warn" })} />}
      {confirmDialog}
      {shownRename ? (
        // It stays while it fades (leaving); on a phone Back closes it
        // (components/dialog-presence.tsx).
        <DialogExitHost onBack={renameTarget ? () => setRenameTarget(null) : undefined}>
          <RenameWalkthroughDialog
            key={shownRename.id}
            leaving={!renameTarget}
            initialName={shownRename.name}
            onSave={(name) => handleRename(shownRename, name)}
            onClose={() => setRenameTarget(null)}
          />
        </DialogExitHost>
      ) : null}

      {shareTarget ? (
        <ShareModal
          walkthroughId={shareTarget.id}
          name={shareTarget.name}
          open
          onClose={() => {
            setShareTarget(null);
            // A share made or turned off changes Shared by me (KAL-907).
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function appendNewWalkthroughs(
  current: Walkthrough[],
  next: Walkthrough[],
): Walkthrough[] {
  const currentIds = new Set(current.map((walkthrough) => walkthrough.id));
  const unseen = next.filter((walkthrough) => !currentIds.has(walkthrough.id));
  return unseen.length === 0 ? current : [...current, ...unseen];
}
