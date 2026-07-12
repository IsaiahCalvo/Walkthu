"use client";

import {
  type CSSProperties,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { deriveWalkthroughName } from "@walkthrough/shared";
import { UploadProgressOverlay } from "./upload-progress-overlay";
import { uploadAndCreateWalkthrough } from "@/lib/upload-flow";
import {
  applyWalkthroughStatDeltas,
  applyWalkthroughStatEvent,
  consumeWalkthroughStatDeltas,
  type WalkthroughStats,
} from "./home-stats";
import { deleteWalkthroughsAction } from "@/app/actions/walkthrough-management-actions";
import type { OrganizationWorkspace } from "@/lib/organizations";
import type {
  TemplateRecord,
  WalkthroughListPage,
  WalkthroughListPageInfo,
} from "@/lib/walkthroughs";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
  walkthroughHomeStatDeltaEventTypes,
  type WalkthroughHomeStatDeltaEvent,
  type WalkthroughHomeStatDeltaEventType,
} from "@/lib/walkthrough-events";
import type { HomeSection, SettingsUser, Walkthrough } from "./home/home-types";
import { HomeIndex } from "./home/home-index";
import { EditorialSidebar } from "./home/home-sidebar";

const TemplatesPanel = dynamic(
  () => import("./templates-panel").then((mod) => mod.TemplatesPanel),
  { ssr: false, loading: () => <PanelLoading /> },
);
const SettingsView = dynamic(
  () => import("./home/settings-view").then((mod) => mod.SettingsView),
  { ssr: false, loading: () => <PanelLoading /> },
);
const ShareModal = dynamic(
  () => import("@/components/viewer/share-modal").then((mod) => mod.ShareModal),
  { ssr: false },
);

// Editorial "ink" palette from Walkthrough Redesign v1c.
// Scoped via inline CSS vars on the wrapper so it doesn't leak into the
// walkthrough viewer (which keeps the existing dark-gray UI).
const editorialVars: CSSProperties & Record<`--${string}`, string> = {
  "--paper": "#1c1c1e",
  "--paper-deep": "#131315",
  "--paper-overlay": "#1c1c1ecc",
  "--ink": "#e8e7e2",
  "--ink-soft": "#d2d1cc",
  "--ink-muted": "#8c8c8a",
  "--ink-quiet": "#5c5c5a",
  "--rule": "#2c2c2f",
  "--rule-strong": "#3f3f43",
  "--accent": "#e07a5e",
  "--accent-tint": "#e07a5e26",
  "--ok": "#8baa6e",
  "--warn": "#e07a5e",
  background: "var(--paper)",
  color: "var(--ink)",
};

function parseHomeSection(value: string | null | undefined): HomeSection | null {
  if (value === "settings" || value === "templates" || value === "home") {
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

export function HomeTabContent({
  user,
  walkthroughs,
  initialWalkthroughPageInfo,
  initialTemplateCount,
  initialWorkspace,
}: {
  user: SettingsUser;
  walkthroughs: Walkthrough[];
  initialWalkthroughPageInfo: WalkthroughListPageInfo;
  initialTemplateCount: number;
  initialWorkspace: OrganizationWorkspace | null;
}) {
  const [selected, setSelected] = useState<File | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "in-flight" | "opening" | "error"
  >("idle");
  const [percent, setPercent] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [visibleWalkthroughs, setVisibleWalkthroughs] = useState(walkthroughs);
  const [walkthroughPageInfo, setWalkthroughPageInfo] = useState(
    initialWalkthroughPageInfo,
  );
  const [isLoadingMoreWalkthroughs, setIsLoadingMoreWalkthroughs] =
    useState(false);
  const [loadMoreWalkthroughsError, setLoadMoreWalkthroughsError] = useState<
    string | null
  >(null);
  const [workspace, setWorkspace] =
    useState<OrganizationWorkspace | null>(initialWorkspace);
  const [workspaceLoaded, setWorkspaceLoaded] = useState(
    initialWorkspace !== null,
  );
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [templateCount, setTemplateCount] = useState(initialTemplateCount);
  const [templatesLoaded, setTemplatesLoaded] = useState(false);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const templatesRequestRef = useRef<Promise<void> | null>(null);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [shareTargetId, setShareTargetId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [, startDeleteTransition] = useTransition();
  const router = useRouter();

  const searchParams = useSearchParams();
  const [homeSection, setHomeSection] = useState<HomeSection>(() => {
    return parseHomeSection(searchParams?.get("section")) ?? "home";
  });
  const [mountedSections, setMountedSections] = useState<Set<HomeSection>>(
    () => new Set([homeSection]),
  );

  useEffect(() => {
    const next = parseHomeSection(searchParams?.get("section"));
    if (!next) return;
    return deferStateSync(() => setHomeSection(next));
  }, [searchParams]);

  useEffect(() => {
    return deferStateSync(() => setMountedSections((prev) => {
      if (prev.has(homeSection)) return prev;
      const next = new Set(prev);
      next.add(homeSection);
      return next;
    }));
  }, [homeSection]);

  useEffect(() => {
    if (homeSection !== "settings" || workspaceLoaded) return;
    let cancelled = false;
    async function loadWorkspace() {
      try {
        const response = await fetch("/api/workspace");
        if (!response.ok) return;
        const body = (await response.json()) as
          | { ok: true; workspace: OrganizationWorkspace | null }
          | { ok: false; reason?: string };
        if (!cancelled && body.ok) {
          setWorkspace(body.workspace);
          setWorkspaceLoaded(true);
        }
      } catch {
        // Settings can still render account controls without workspace data.
      }
    }
    void loadWorkspace();
    return () => {
      cancelled = true;
    };
  }, [homeSection, workspaceLoaded]);

  useEffect(() => {
    if (
      homeSection !== "templates" ||
      templatesLoaded ||
      templatesRequestRef.current ||
      templatesError
    ) {
      return;
    }

    async function loadTemplates() {
      setTemplatesError(null);
      try {
        const response = await fetch("/api/templates");
        if (!response.ok) {
          throw new Error(`Template request failed: ${response.status}`);
        }
        const body = (await response.json()) as { templates?: TemplateRecord[] };
        const nextTemplates = body.templates ?? [];
        setTemplates(nextTemplates);
        setTemplateCount(nextTemplates.length);
        setTemplatesLoaded(true);
      } catch (error) {
        console.error("[home] templates:failed", error);
        setTemplatesError("Couldn't load templates.");
      }
    }

    const request = loadTemplates();
    templatesRequestRef.current = request;
    void request.finally(() => {
      if (templatesRequestRef.current === request) {
        templatesRequestRef.current = null;
      }
    });
  }, [homeSection, templatesError, templatesLoaded]);

  useEffect(() => {
    return deferStateSync(() => {
      const deltas = consumeWalkthroughStatDeltas();
      setVisibleWalkthroughs(
        walkthroughs.map((walkthrough) => ({
          ...walkthrough,
          stats: walkthrough.stats
            ? applyWalkthroughStatDeltas(walkthrough.stats, deltas[walkthrough.id])
            : walkthrough.stats,
        })),
      );
      setWalkthroughPageInfo(initialWalkthroughPageInfo);
      setLoadMoreWalkthroughsError(null);
      setIsLoadingMoreWalkthroughs(false);
    });
  }, [walkthroughs, initialWalkthroughPageInfo]);

  useEffect(() => {
    function updateStats(
      walkthroughId: string,
      updater: (stats: WalkthroughStats) => WalkthroughStats,
    ) {
      setVisibleWalkthroughs((prev) =>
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
        }),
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

  function openWalkthroughTab(id: string, name: string) {
    dispatchWalkthroughEvent("walkthrough.open", { walkthroughId: id, name });
    const shellMounted = (
      window as { __walkthroughTabShellMounted?: boolean }
    ).__walkthroughTabShellMounted;
    if (!shellMounted) {
      window.location.href = `/walkthroughs/${id}`;
    }
  }

  async function handleUpload(file: File) {
    console.log("[home] upload:start", { name: file.name, size: file.size });
    setSelected(file);
    setPhase("in-flight");
    setPercent(0);
    setErrorMessage(null);

    const result = await uploadAndCreateWalkthrough({
      file,
      onProgress: (p) => setPercent(p.percent),
    });

    if (!result.ok) {
      console.error("[home] upload:failed", {
        reason: result.reason,
        code: result.code,
      });
      setPhase("error");
      setErrorMessage(result.reason);
      return;
    }

    setPhase("opening");
    setTimeout(() => {
      openWalkthroughTab(
        result.walkthroughId,
        deriveWalkthroughName({ fileName: file.name }),
      );
      setPhase("idle");
      setSelected(null);
    }, 600);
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
    setDeleteError(null);
  }

  function handleDeleteSelected() {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    const confirmed = window.confirm(
      `Delete ${ids.length} walkthrough${ids.length === 1 ? "" : "s"}? This cannot be undone.`,
    );
    if (!confirmed) return;

    startDeleteTransition(async () => {
      setDeleteError(null);
      const result = await deleteWalkthroughsAction(ids);
      if (!result.ok) {
        setDeleteError(result.reason);
        return;
      }
      exitSelectMode();
      router.refresh();
    });
  }

  function handleShareSelected() {
    if (selectedIds.size !== 1) return;
    setShareTargetId([...selectedIds][0] ?? null);
  }

  async function handleLoadMoreWalkthroughs() {
    const cursor = walkthroughPageInfo.nextCursor;
    if (!walkthroughPageInfo.hasNextPage || !cursor || isLoadingMoreWalkthroughs) {
      return;
    }

    setIsLoadingMoreWalkthroughs(true);
    setLoadMoreWalkthroughsError(null);

    try {
      const params = new URLSearchParams({
        beforeUpdatedAt: cursor.updatedAt,
        beforeId: cursor.id,
      });
      const response = await fetch(`/api/walkthroughs/home?${params}`);
      if (!response.ok) {
        throw new Error(`Home page request failed: ${response.status}`);
      }
      const page = (await response.json()) as WalkthroughListPage;
      setVisibleWalkthroughs((prev) => appendNewWalkthroughs(prev, page.walkthroughs));
      setWalkthroughPageInfo(page.pageInfo);
    } catch (error) {
      console.error("[home] load-more:failed", error);
      setLoadMoreWalkthroughsError("Couldn't load more walkthroughs.");
    } finally {
      setIsLoadingMoreWalkthroughs(false);
    }
  }

  return (
    <div
      data-testid="home-tab-content"
      style={editorialVars}
      className="flex h-full min-h-0"
    >
      <EditorialSidebar
        section={homeSection}
        onChange={setHomeSection}
        templateCount={templateCount}
        walkthroughCount={visibleWalkthroughs.length}
      />

      {mountedSections.has("templates") ? (
        <div
          className="min-h-0 flex-1"
          style={{ display: homeSection === "templates" ? "block" : "none" }}
          aria-hidden={homeSection === "templates" ? undefined : true}
        >
          <main className="min-h-0 h-full overflow-y-auto">
            {templatesLoaded ? (
              <TemplatesPanel templates={templates} />
            ) : templatesError ? (
              <PanelError
                message={templatesError}
                onRetry={() => {
                  setTemplatesError(null);
                  setTemplatesLoaded(false);
                }}
              />
            ) : (
              <PanelLoading />
            )}
          </main>
        </div>
      ) : null}
      {mountedSections.has("settings") ? (
        <div
          className="min-h-0 flex-1"
          style={{ display: homeSection === "settings" ? "block" : "none" }}
          aria-hidden={homeSection === "settings" ? undefined : true}
        >
          <main className="min-h-0 h-full overflow-y-auto">
            <SettingsView user={user} workspace={workspace} />
          </main>
        </div>
      ) : null}
      {mountedSections.has("home") ? (
        <div
          className="min-h-0 flex-1"
          style={{ display: homeSection === "home" ? "flex" : "none" }}
          aria-hidden={homeSection === "home" ? undefined : true}
        >
          <HomeIndex
            walkthroughs={visibleWalkthroughs}
            templates={templates}
            selectMode={selectMode}
            selectedIds={selectedIds}
            deleteError={deleteError}
            onToggleSelect={toggleSelected}
            onOpenWalkthrough={openWalkthroughTab}
            onEnterSelectMode={() => setSelectMode(true)}
            onExitSelectMode={exitSelectMode}
            onDeleteSelected={handleDeleteSelected}
            onShareSelected={handleShareSelected}
            hasMoreWalkthroughs={walkthroughPageInfo.hasNextPage}
            isLoadingMoreWalkthroughs={isLoadingMoreWalkthroughs}
            loadMoreWalkthroughsError={loadMoreWalkthroughsError}
            onLoadMoreWalkthroughs={handleLoadMoreWalkthroughs}
            onJumpToTemplates={() => setHomeSection("templates")}
            onUpload={(f) => {
              startTransition(() => {
                void handleUpload(f);
              });
            }}
            uploadDisabled={phase === "in-flight" || phase === "opening"}
            uploadError={errorMessage}
            onRetryUpload={() => {
              setErrorMessage(null);
              setPhase("idle");
              if (selected) {
                startTransition(() => {
                  void handleUpload(selected);
                });
              }
            }}
          />
        </div>
      ) : null}

      {(phase === "in-flight" || phase === "opening") && selected ? (
        <UploadProgressOverlay
          derivedName={deriveWalkthroughName({ fileName: selected.name })}
          percent={percent}
          phase={phase === "opening" ? "opening" : "uploading"}
        />
      ) : null}

      {shareTargetId ? (
        <ShareModal
          walkthroughId={shareTargetId}
          open
          onClose={() => setShareTargetId(null)}
        />
      ) : null}
    </div>
  );
}

function PanelLoading() {
  return <div className="h-full w-full bg-[var(--paper)]" />;
}

function PanelError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex h-full w-full items-center justify-center bg-[var(--paper)]">
      <div
        role="alert"
        className="rounded-[2px] border px-4 py-3 text-[13px]"
        style={{
          borderColor: "var(--accent)",
          background: "var(--accent-tint)",
          color: "var(--ink)",
        }}
      >
        <span className="mr-3">{message}</span>
        <button
          type="button"
          onClick={onRetry}
          className="font-mono text-[11px] uppercase tracking-[0.08em]"
          style={{ color: "var(--accent)" }}
        >
          Retry
        </button>
      </div>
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
