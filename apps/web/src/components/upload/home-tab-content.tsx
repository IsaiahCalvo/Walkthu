"use client";

import {
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { loadStripe } from "@stripe/stripe-js";
import {
  EmbeddedCheckout,
  EmbeddedCheckoutProvider,
} from "@stripe/react-stripe-js";
import { deriveWalkthroughName } from "@walkthrough/shared";
import { UploadProgressOverlay } from "./upload-progress-overlay";
import { TemplatesPanel } from "./templates-panel";
import { WalkthroughThumbnail } from "./walkthrough-thumbnail";
import { ShareModal } from "@/components/viewer/share-modal";
import { uploadAndCreateWalkthrough } from "@/lib/upload-flow";
import {
  applyWalkthroughStatDeltas,
  applyWalkthroughStatEvent,
  consumeWalkthroughStatDeltas,
  type WalkthroughStats,
} from "./home-stats";
import {
  inviteOrganizationMemberAction,
  removeOrganizationMemberAction,
  deleteWalkthroughsAction,
  updateOrganizationMemberRoleAction,
  updateAccountSettingsAction,
} from "@/app/actions";
import type { OrganizationWorkspace } from "@/lib/organizations";
import type { TemplateRecord } from "@/lib/walkthroughs";
import type { UserPreferences } from "@/lib/user-preferences";
import {
  canUseCloudTranscription,
  labelForAccountPlan,
  labelForBillingPlan,
  PLAN_CONFIGS,
  PRO_CLOUD_TIERS,
  type AccountPlan,
  type BillingPlanId,
} from "@/lib/account-plan";

type Walkthrough = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
  thumbnail?: {
    format: string;
    signedUrl: string | null;
    originalFilename: string | null;
    width: number | null;
    height: number | null;
  };
  stats?: {
    floors: number;
    nodes: number;
    notes: number;
    photos: number;
    audioMs: number;
    fileFormat: string | null;
  };
};

type SettingsUser = {
  id: string;
  email: string | null;
  displayName: string | null;
  preferences: UserPreferences;
  accountPlan: AccountPlan;
  billingPlanId: BillingPlanId;
};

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

function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function fmtUpdated(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const now = Date.now();
  const diff = (now - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// Walkthroughs can hold several recording sessions. Sum across all completed
// recordings to give a single "total field time" reading on the index card —
// matches what users intuitively read off a walkthrough card.
function fmtDuration(ms: number): string {
  if (!ms || ms < 1000) return "—";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function fmtFileType(fmt: string | null | undefined): string {
  if (!fmt) return "—";
  const m = fmt.match(/[a-z0-9]+/i);
  return (m?.[0] ?? "").slice(0, 4).toUpperCase() || "—";
}

function statOrDash(n: number | undefined | null): string {
  if (n === undefined || n === null || n === 0) return "—";
  return String(n);
}

export function HomeTabContent({
  user,
  walkthroughs,
  templates,
  initialWorkspace,
}: {
  user: SettingsUser;
  walkthroughs: Walkthrough[];
  templates: TemplateRecord[];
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
  const [workspace, setWorkspace] =
    useState<OrganizationWorkspace | null>(initialWorkspace);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [shareTargetId, setShareTargetId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [, startDeleteTransition] = useTransition();
  const router = useRouter();

  const searchParams = useSearchParams();
  const [homeSection, setHomeSection] = useState<
    "home" | "templates" | "settings"
  >(() => {
    const initial = searchParams?.get("section");
    if (initial === "settings" || initial === "templates") return initial;
    return "home";
  });

  useEffect(() => {
    const next = searchParams?.get("section");
    if (next === "settings" || next === "templates" || next === "home") {
      setHomeSection(next);
    }
  }, [searchParams]);

  useEffect(() => {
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
        }
      } catch {
        // Settings can still render account controls without workspace data.
      }
    }
    void loadWorkspace();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const deltas = consumeWalkthroughStatDeltas();
    setVisibleWalkthroughs(
      walkthroughs.map((walkthrough) => ({
        ...walkthrough,
        stats: walkthrough.stats
          ? applyWalkthroughStatDeltas(walkthrough.stats, deltas[walkthrough.id])
          : walkthrough.stats,
      })),
    );
  }, [walkthroughs]);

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

    function onNodePlaced(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string }>).detail;
      if (!detail?.walkthroughId) return;
      updateStats(detail.walkthroughId, (stats) =>
        applyWalkthroughStatEvent(stats, { nodesDelta: 1 }),
      );
    }

    function onNodeCreateFailed(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string }>).detail;
      if (!detail?.walkthroughId) return;
      updateStats(detail.walkthroughId, (stats) =>
        applyWalkthroughStatEvent(stats, { nodesDelta: -1 }),
      );
    }

    function onNodeDeleted(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string }>).detail;
      if (!detail?.walkthroughId) return;
      updateStats(detail.walkthroughId, (stats) =>
        applyWalkthroughStatEvent(stats, { nodesDelta: -1 }),
      );
    }

    function onNotesChanged(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string; delta?: number }>).detail;
      if (!detail?.walkthroughId || !detail.delta) return;
      updateStats(detail.walkthroughId, (stats) =>
        applyWalkthroughStatEvent(stats, { notesDelta: detail.delta }),
      );
    }

    function onMediaStarted(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string; kind?: string }>).detail;
      if (!detail?.walkthroughId || detail.kind !== "photo") return;
      updateStats(detail.walkthroughId, (stats) =>
        applyWalkthroughStatEvent(stats, { photosDelta: 1 }),
      );
    }

    function onMediaConfirmed(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string; kind?: string; counted?: boolean }>).detail;
      if (!detail?.walkthroughId || detail.kind !== "photo" || detail.counted) return;
      updateStats(detail.walkthroughId, (stats) =>
        applyWalkthroughStatEvent(stats, { photosDelta: 1 }),
      );
    }

    function onMediaFailed(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string; kind?: string; counted?: boolean }>).detail;
      if (!detail?.walkthroughId || detail.kind !== "photo" || !detail.counted) return;
      updateStats(detail.walkthroughId, (stats) =>
        applyWalkthroughStatEvent(stats, { photosDelta: -1 }),
      );
    }

    function onRecordingCompleted(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string; durationMs?: number | null }>).detail;
      if (!detail?.walkthroughId || !detail.durationMs) return;
      updateStats(detail.walkthroughId, (stats) =>
        applyWalkthroughStatEvent(stats, { audioMsDelta: detail.durationMs ?? 0 }),
      );
    }

    window.addEventListener("walkthrough.node.placed", onNodePlaced);
    window.addEventListener("walkthrough.node.createFailed", onNodeCreateFailed);
    window.addEventListener("walkthrough.node.deleted", onNodeDeleted);
    window.addEventListener("walkthrough.notes.changed", onNotesChanged);
    window.addEventListener("walkthrough.media.started", onMediaStarted);
    window.addEventListener("walkthrough.media.confirmed", onMediaConfirmed);
    window.addEventListener("walkthrough.media.failed", onMediaFailed);
    window.addEventListener("walkthrough.recording.completed", onRecordingCompleted);
    return () => {
      window.removeEventListener("walkthrough.node.placed", onNodePlaced);
      window.removeEventListener("walkthrough.node.createFailed", onNodeCreateFailed);
      window.removeEventListener("walkthrough.node.deleted", onNodeDeleted);
      window.removeEventListener("walkthrough.notes.changed", onNotesChanged);
      window.removeEventListener("walkthrough.media.started", onMediaStarted);
      window.removeEventListener("walkthrough.media.confirmed", onMediaConfirmed);
      window.removeEventListener("walkthrough.media.failed", onMediaFailed);
      window.removeEventListener("walkthrough.recording.completed", onRecordingCompleted);
    };
  }, []);

  function openWalkthroughTab(id: string, name: string) {
    window.dispatchEvent(
      new CustomEvent("walkthrough.open", {
        detail: { walkthroughId: id, name },
      }),
    );
    const shellMounted = (
      window as { __walkthroughTabShellMounted?: boolean }
    ).__walkthroughTabShellMounted;
    if (!shellMounted) {
      // eslint-disable-next-line react-hooks/immutability -- intentional fallback when TabShell hasn't mounted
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

  return (
    <div
      data-testid="home-tab-content"
      style={editorialVars}
      className="flex h-full min-h-0"
    >
      <EditorialSidebar
        section={homeSection}
        onChange={setHomeSection}
        templateCount={templates.length}
        walkthroughCount={visibleWalkthroughs.length}
      />

      <div
        className="min-h-0 flex-1"
        style={{ display: homeSection === "templates" ? "block" : "none" }}
        aria-hidden={homeSection === "templates" ? undefined : true}
      >
        <main className="min-h-0 h-full overflow-y-auto">
          <TemplatesPanel templates={templates} />
        </main>
      </div>
      <div
        className="min-h-0 flex-1"
        style={{ display: homeSection === "settings" ? "block" : "none" }}
        aria-hidden={homeSection === "settings" ? undefined : true}
      >
        <main className="min-h-0 h-full overflow-y-auto">
          <SettingsView user={user} workspace={workspace} />
        </main>
      </div>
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

function EditorialSidebar({
  section,
  onChange,
  templateCount,
  walkthroughCount,
}: {
  section: "home" | "templates" | "settings";
  onChange: (s: "home" | "templates" | "settings") => void;
  templateCount: number;
  walkthroughCount: number;
}) {
  const items: Array<{
    id: "home" | "templates";
    label: string;
    count: number;
  }> = [
    { id: "home", label: "Index", count: walkthroughCount },
    { id: "templates", label: "Templates", count: templateCount },
  ];
  const settingsActive = section === "settings";

  return (
    <nav
      aria-label="Home navigation"
      className="flex w-[200px] shrink-0 flex-col gap-1 border-r px-3 py-6"
      style={{ background: "var(--paper-deep)", borderColor: "var(--rule)" }}
    >
      <p
        className="px-2 pb-3 font-mono text-[10px] uppercase tracking-[0.14em]"
        style={{ color: "var(--ink-quiet)" }}
      >
        Workspace
      </p>
      {items.map((it) => {
        const active = section === it.id;
        return (
          <button
            key={it.id}
            type="button"
            onClick={() => onChange(it.id)}
            data-active={active}
            className="group relative flex items-center justify-between rounded-[2px] px-3 py-2.5 text-left transition-colors"
            style={{
              background: active ? "var(--paper)" : "transparent",
              borderLeft: active
                ? "2px solid var(--ink)"
                : "2px solid transparent",
              color: active ? "var(--ink)" : "var(--ink-muted)",
            }}
          >
            <span
              className={`text-[13.5px] ${active ? "font-medium" : ""}`}
            >
              {it.label}
            </span>
            <span
              className="font-mono text-[10px] tabular-nums uppercase tracking-[0.08em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              {String(it.count).padStart(2, "0")}
            </span>
          </button>
        );
      })}

      <div
        className="mt-auto border-t pt-3"
        style={{ borderColor: "var(--rule)" }}
      >
        <button
          type="button"
          onClick={() => onChange("settings")}
          data-active={settingsActive}
          className="group relative flex w-full items-center justify-between rounded-[2px] px-3 py-2.5 text-left transition-colors"
          style={{
            background: settingsActive ? "var(--paper)" : "transparent",
            borderLeft: settingsActive
              ? "2px solid var(--ink)"
              : "2px solid transparent",
            color: settingsActive ? "var(--ink)" : "var(--ink-muted)",
          }}
        >
          <span
            className={`text-[13.5px] ${settingsActive ? "font-medium" : ""}`}
          >
            Settings
          </span>
          <span
            className="font-mono text-[10px] uppercase tracking-[0.08em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            --
          </span>
        </button>
      </div>
    </nav>
  );
}

function HomeIndex({
  walkthroughs,
  templates,
  selectMode,
  selectedIds,
  deleteError,
  onToggleSelect,
  onOpenWalkthrough,
  onEnterSelectMode,
  onExitSelectMode,
  onDeleteSelected,
  onShareSelected,
  onJumpToTemplates,
  onUpload,
  uploadDisabled,
  uploadError,
  onRetryUpload,
}: {
  walkthroughs: Walkthrough[];
  templates: TemplateRecord[];
  selectMode: boolean;
  selectedIds: Set<string>;
  deleteError: string | null;
  onToggleSelect: (id: string) => void;
  onOpenWalkthrough: (id: string, name: string) => void;
  onEnterSelectMode: () => void;
  onExitSelectMode: () => void;
  onDeleteSelected: () => void;
  onShareSelected: () => void;
  onJumpToTemplates: () => void;
  onUpload: (f: File) => void;
  uploadDisabled: boolean;
  uploadError: string | null;
  onRetryUpload: () => void;
}) {
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "synced" | "draft">("all");

  const filtered = useMemo(() => {
    return walkthroughs.filter((w) => {
      if (filter !== "all" && w.status !== filter) return false;
      if (
        query &&
        !w.name.toLowerCase().includes(query.toLowerCase()) &&
        !(w.address ?? "").toLowerCase().includes(query.toLowerCase())
      )
        return false;
      return true;
    });
  }, [walkthroughs, query, filter]);

  const isEmpty = walkthroughs.length === 0;
  const selectedCount = selectedIds.size;

  // First-run experience — replaces the populated index with an editorial
  // hero, three-step explainer, and templates teaser. Reuses the same
  // upload pipeline so a dropped file still routes through `handleUpload`.
  if (isEmpty) {
    return (
      <EmptyHomeHero
        templates={templates}
        onUpload={onUpload}
        uploadDisabled={uploadDisabled}
        uploadError={uploadError}
        onRetryUpload={onRetryUpload}
        onJumpToTemplates={onJumpToTemplates}
      />
    );
  }

  return (
    <main className="mx-auto min-h-0 w-full max-w-[1240px] flex-1 overflow-y-auto px-10 py-10">
      <header
        className="flex items-end justify-between gap-6 border-b pb-8"
        style={{ borderColor: "var(--rule)" }}
      >
        <div>
          <p
            className="font-mono text-[11px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            Index · {walkthroughs.length} walkthrough
            {walkthroughs.length === 1 ? "" : "s"}
          </p>
          <h1
            className="mt-2 text-[44px] font-medium leading-[1.05] tracking-[-0.025em]"
            style={{ color: "var(--ink)" }}
          >
            Your walkthroughs
          </h1>
          <p
            className="mt-3 max-w-[52ch] text-[14px]"
            style={{ color: "var(--ink-muted)" }}
          >
            {isEmpty
              ? "Drop a floor plan on the right to start your first one."
              : "Open one to keep working, or drop a new floor plan on the right to start fresh."}
          </p>
        </div>
        {!isEmpty ? (
          <div className="flex shrink-0 items-center gap-2">
            {selectMode && selectedCount > 0 ? (
              <>
                <button
                  type="button"
                  data-testid="share-selected-button"
                  onClick={onShareSelected}
                  disabled={selectedCount !== 1}
                  title={
                    selectedCount === 1
                      ? "Share selected walkthrough"
                      : "Select one walkthrough to share"
                  }
                  className="rounded-[2px] px-3 py-1.5 text-[12.5px] font-medium transition-opacity disabled:opacity-45"
                  style={{
                    background: "var(--paper)",
                    color: "var(--ink)",
                    border: "1px solid var(--rule-strong)",
                  }}
                >
                  Share
                </button>
                <button
                  type="button"
                  data-testid="delete-selected-button"
                  onClick={onDeleteSelected}
                  className="rounded-[2px] px-3 py-1.5 text-[12.5px] font-medium"
                  style={{
                    background: "var(--accent-tint)",
                    color: "var(--accent)",
                    border: "1px solid var(--accent)",
                    boxShadow: "0 0 18px rgba(224, 122, 94, 0.18)",
                  }}
                >
                  Delete ({selectedCount})
                </button>
              </>
            ) : null}
            <button
              type="button"
              data-testid="select-mode-toggle"
              onClick={() => (selectMode ? onExitSelectMode() : onEnterSelectMode())}
              className="rounded-[2px] border px-3 py-1.5 text-[12.5px]"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-muted)",
              }}
            >
              {selectMode ? "Cancel" : "Select"}
            </button>
          </div>
        ) : null}
      </header>

      {deleteError ? (
        <div
          role="alert"
          className="mt-4 rounded-[2px] border px-3 py-2 text-[13px]"
          style={{
            borderColor: "var(--accent)",
            background: "var(--accent-tint)",
            color: "var(--ink)",
          }}
        >
          Couldn&rsquo;t delete: {deleteError}
        </div>
      ) : null}

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_360px]">
        <section className="min-w-0">
          <div className="flex items-center gap-2 pb-4">
            <div className="relative max-w-[360px] flex-1">
              <svg
                viewBox="0 0 16 16"
                className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                style={{ color: "var(--ink-quiet)" }}
              >
                <circle cx="7" cy="7" r="4.5" />
                <path d="M10.5 10.5 L14 14" strokeLinecap="round" />
              </svg>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search walkthroughs"
                className="w-full rounded-[2px] border bg-transparent py-2 pl-9 pr-3 text-[13px] placeholder:opacity-70 focus:outline-none"
                style={{
                  borderColor: "var(--rule)",
                  color: "var(--ink)",
                }}
              />
            </div>

            <div
              className="flex items-center gap-0.5 rounded-[2px] border p-0.5"
              style={{ borderColor: "var(--rule)" }}
            >
              {(["all", "synced", "draft"] as const).map((f) => {
                const active = filter === f;
                return (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className="rounded-[2px] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em]"
                    style={{
                      background: active ? "var(--ink)" : "transparent",
                      color: active ? "var(--paper)" : "var(--ink-muted)",
                    }}
                  >
                    {f}
                  </button>
                );
              })}
            </div>

            <div
              className="ml-auto flex items-center gap-0.5 rounded-[2px] border p-0.5"
              style={{ borderColor: "var(--rule)" }}
            >
              <button
                type="button"
                aria-label="List view"
                onClick={() => setLayout("list")}
                className="rounded-[2px] p-1.5"
                style={{
                  background: layout === "list" ? "var(--ink)" : "transparent",
                  color: layout === "list" ? "var(--paper)" : "var(--ink-muted)",
                }}
              >
                <svg
                  viewBox="0 0 16 16"
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                >
                  <line x1="2" y1="4" x2="14" y2="4" />
                  <line x1="2" y1="8" x2="14" y2="8" />
                  <line x1="2" y1="12" x2="14" y2="12" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="Grid view"
                onClick={() => setLayout("grid")}
                className="rounded-[2px] p-1.5"
                style={{
                  background: layout === "grid" ? "var(--ink)" : "transparent",
                  color: layout === "grid" ? "var(--paper)" : "var(--ink-muted)",
                }}
              >
                <svg
                  viewBox="0 0 16 16"
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                >
                  <rect x="2" y="2" width="5" height="5" />
                  <rect x="9" y="2" width="5" height="5" />
                  <rect x="2" y="9" width="5" height="5" />
                  <rect x="9" y="9" width="5" height="5" />
                </svg>
              </button>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div
              className="rounded-[2px] border border-dashed py-16 text-center"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-muted)",
              }}
            >
              <p className="text-[14px]">
                {isEmpty
                  ? "Nothing here yet — drop a file on the right."
                  : "No walkthroughs match."}
              </p>
            </div>
          ) : layout === "grid" ? (
            <div className="grid grid-cols-2 gap-4">
              {filtered.map((w) => (
                <WalkthroughCard
                  key={w.id}
                  w={w}
                  layout="grid"
                  selectMode={selectMode}
                  selected={selectedIds.has(w.id)}
                  onClick={() =>
                    selectMode
                      ? onToggleSelect(w.id)
                      : onOpenWalkthrough(w.id, w.name)
                  }
                />
              ))}
            </div>
          ) : (
            <div className="grid gap-3">
              {filtered.map((w) => (
                <WalkthroughCard
                  key={w.id}
                  w={w}
                  layout="list"
                  selectMode={selectMode}
                  selected={selectedIds.has(w.id)}
                  onClick={() =>
                    selectMode
                      ? onToggleSelect(w.id)
                      : onOpenWalkthrough(w.id, w.name)
                  }
                />
              ))}
            </div>
          )}
        </section>

        <NewWalkthroughPanel
          onUpload={onUpload}
          disabled={uploadDisabled}
          uploadError={uploadError}
          onRetry={onRetryUpload}
        />
      </div>
    </main>
  );
}

function WalkthroughCard({
  w,
  layout,
  selectMode,
  selected,
  onClick,
}: {
  w: Walkthrough;
  layout: "list" | "grid";
  selectMode: boolean;
  selected: boolean;
  onClick: () => void;
}) {
  const isSynced = w.status === "synced";
  const statusLabel = isSynced ? "Synced" : "Draft";
  const fileType = fmtFileType(w.stats?.fileFormat);
  const floors = statOrDash(w.stats?.floors);
  const nodes = statOrDash(w.stats?.nodes);
  const photos = statOrDash(w.stats?.photos);
  const audio = fmtDuration(w.stats?.audioMs ?? 0);
  const isSelected = selectMode && selected;

  if (layout === "grid") {
    return (
      <button
        type="button"
        onClick={onClick}
        data-walkthrough-card={w.id}
        aria-pressed={selectMode ? selected : undefined}
        className="group relative flex flex-col overflow-hidden rounded-[2px] border text-left transition-colors"
        style={{
          background: "var(--paper)",
          borderColor: isSelected ? "var(--accent)" : "var(--rule)",
        }}
      >
        {selectMode ? <SelectCheckbox checked={isSelected} /> : null}
        <div
          className="relative overflow-hidden border-b"
          style={{
            background: "var(--paper-deep)",
            borderColor: "var(--rule)",
          }}
        >
          <div className="w-full">
            <WalkthroughThumbnail
              walkthroughId={w.id}
              thumbnail={w.thumbnail}
            />
          </div>
          <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ background: isSynced ? "var(--ok)" : "var(--warn)" }}
            />
            <span
              className="font-mono text-[10px] uppercase tracking-[0.08em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              {statusLabel}
            </span>
          </div>
          <div
            className="absolute right-2.5 top-2.5 rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] backdrop-blur"
            style={{
              background: "var(--paper-overlay)",
              color: "var(--ink-quiet)",
            }}
          >
            {fileType}
          </div>
        </div>
        <div className="px-4 py-3.5">
          <h3
            className="truncate text-[14px] font-medium leading-snug"
            style={{ color: "var(--ink)" }}
          >
            {w.name}
          </h3>
          <p
            className="mt-0.5 truncate text-[12px]"
            style={{ color: "var(--ink-muted)" }}
          >
            {w.address || "—"}
          </p>
          <div
            className="mt-3 flex items-center gap-3 font-mono text-[10.5px] uppercase tracking-[0.06em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            <span>{floors}fl</span>
            <span>{nodes}n</span>
            <span>{photos}px</span>
            <span>{audio}</span>
            <span
              className="ml-auto lowercase tracking-normal"
              style={{ color: "var(--ink-muted)" }}
            >
              {fmtUpdated(w.updated_at)}
            </span>
          </div>
        </div>
      </button>
    );
  }

  // List
  return (
    <button
      type="button"
      onClick={onClick}
      data-walkthrough-card={w.id}
      aria-pressed={selectMode ? selected : undefined}
      className="group relative grid grid-cols-[128px_1fr_auto] items-center gap-5 rounded-[2px] border px-4 py-4 text-left transition-colors"
      style={{
        background: "var(--paper)",
        borderColor: isSelected ? "var(--accent)" : "var(--rule)",
      }}
    >
      {selectMode ? <SelectCheckbox checked={isSelected} inline /> : null}
      <div
        className="relative flex w-[128px] items-center justify-center overflow-hidden rounded-[2px] border"
        style={{
          background: "var(--paper-deep)",
          borderColor: "var(--rule)",
        }}
      >
        <WalkthroughThumbnail
          walkthroughId={w.id}
          thumbnail={w.thumbnail}
        />
      </div>
      <div className="min-w-0">
        <div className="flex items-baseline gap-3">
          <h3
            className="truncate text-[15px] font-medium"
            style={{ color: "var(--ink)" }}
          >
            {w.name}
          </h3>
          <span
            className="shrink-0 font-mono text-[10px] uppercase tracking-[0.08em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            {fileType}
          </span>
        </div>
        <p
          className="mt-0.5 truncate text-[13px]"
          style={{ color: "var(--ink-muted)" }}
        >
          {w.address || "—"}
        </p>
        <dl
          className="mt-3 flex items-center gap-6 font-mono text-[11px]"
          style={{ color: "var(--ink-muted)" }}
        >
          <Stat label="floors" value={floors} />
          <Stat label="nodes" value={nodes} />
          <Stat label="photos" value={photos} />
          <Stat label="audio" value={audio} />
        </dl>
      </div>
      <div className="flex flex-col items-end gap-2">
        <span
          className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em]"
          style={{ color: isSynced ? "var(--ok)" : "var(--warn)" }}
        >
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{ background: isSynced ? "var(--ok)" : "var(--warn)" }}
          />
          {statusLabel}
        </span>
        <span className="text-[12px]" style={{ color: "var(--ink-quiet)" }}>
          {fmtUpdated(w.updated_at)}
        </span>
      </div>
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="tabular-nums" style={{ color: "var(--ink)" }}>
        {value}
      </span>
      <span
        className="text-[10px] uppercase tracking-[0.08em]"
        style={{ color: "var(--ink-quiet)" }}
      >
        {label}
      </span>
    </div>
  );
}

function SelectCheckbox({
  checked,
  inline = false,
}: {
  checked: boolean;
  inline?: boolean;
}) {
  return (
    <span
      data-testid="walkthrough-card-checkbox"
      data-checked={checked ? "true" : "false"}
      aria-hidden="true"
      className={`absolute left-3 top-3 z-10 inline-flex h-5 w-5 items-center justify-center rounded-[2px] border text-[11px]`}
      style={{
        borderColor: checked ? "var(--accent)" : "var(--rule-strong)",
        background: checked ? "var(--accent)" : "var(--paper)",
        color: checked ? "white" : "transparent",
        boxShadow: checked
          ? "0 0 0 2px rgba(224, 122, 94, 0.22), 0 0 18px rgba(224, 122, 94, 0.5)"
          : "none",
        // inline left/top tweak for the list layout's thumb position
        ...(inline ? { left: 8, top: 8 } : {}),
      }}
    >
      ✓
    </span>
  );
}

function NewWalkthroughPanel({
  onUpload,
  disabled,
  uploadError,
  onRetry,
}: {
  onUpload: (f: File) => void;
  disabled: boolean;
  uploadError: string | null;
  onRetry: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function pick(f: File | null | undefined) {
    if (!f) return;
    setFile(f);
  }

  return (
    <aside className="sticky top-6 self-start">
      <div
        className="overflow-hidden rounded-[2px] border"
        style={{ background: "var(--paper)", borderColor: "var(--rule)" }}
      >
        <div
          className="border-b px-5 pb-4 pt-5"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-baseline justify-between">
            <p
              className="font-mono text-[10px] uppercase tracking-[0.12em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              New walkthrough
            </p>
            <p
              className="font-mono text-[10px] uppercase tracking-[0.12em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              01
            </p>
          </div>
          <h2
            className="mt-1.5 text-[20px] font-medium leading-[1.15] tracking-[-0.01em]"
            style={{ color: "var(--ink)" }}
          >
            Drop a floor&nbsp;plan.
            <br />
            Start placing pins.
          </h2>
        </div>

        <div className="p-5">
          {!file ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  inputRef.current?.click();
                }
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                pick(e.dataTransfer.files?.[0]);
              }}
              className="relative cursor-pointer rounded-[2px] border-2 border-dashed px-6 py-14 transition-all"
              style={{
                borderColor: over ? "var(--accent)" : "var(--rule-strong)",
                background: over
                  ? "var(--accent-tint)"
                  : "var(--paper-deep)",
              }}
              data-testid="dropzone"
              data-state={over ? "dragging-over" : "idle"}
            >
              <div className="flex flex-col items-center text-center">
                <svg
                  viewBox="0 0 32 32"
                  className="h-7 w-7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <path d="M16 22 V8 M10 14 L16 8 L22 14" />
                  <path d="M6 22 V25 A2 2 0 0 0 8 27 H24 A2 2 0 0 0 26 25 V22" />
                </svg>
                <p
                  className="mt-3 text-[13.5px]"
                  style={{ color: "var(--ink)" }}
                >
                  <span className="font-medium">Drop a file</span>
                  <span style={{ color: "var(--ink-muted)" }}>
                    {" "}or click to browse
                  </span>
                </p>
                <p
                  className="mt-1.5 text-[12px]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  PDF, image, or aerial shot
                </p>
                <div
                  className="mt-4 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em]"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  {[".pdf", ".jpg", ".png", ".heic"].map((ext) => (
                    <span
                      key={ext}
                      className="rounded-[2px] border px-1.5 py-0.5"
                      style={{ borderColor: "var(--rule-strong)" }}
                    >
                      {ext}
                    </span>
                  ))}
                </div>
              </div>
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/png,image/jpeg,image/heic,image/heif"
                className="hidden"
                onChange={(e) => pick(e.target.files?.[0])}
              />
            </div>
          ) : (
            <div
              className="rounded-[2px] border p-4"
              style={{
                borderColor: "var(--rule)",
                background: "var(--paper-deep)",
              }}
            >
              <div className="flex items-start gap-3">
                <div
                  className="flex h-12 w-10 shrink-0 items-center justify-center rounded-[2px] border font-mono text-[9px] uppercase tracking-[0.06em]"
                  style={{
                    background: "var(--paper)",
                    borderColor: "var(--rule)",
                    color: "var(--ink-muted)",
                  }}
                >
                  {(file.name.split(".").pop() || "?").toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className="truncate text-[13px] font-medium"
                    style={{ color: "var(--ink)" }}
                  >
                    {file.name}
                  </p>
                  <p
                    className="mt-0.5 font-mono text-[11px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {fmtBytes(file.size)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Remove file"
                  onClick={() => setFile(null)}
                  className="px-1 text-[18px] leading-none"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  ×
                </button>
              </div>
              <div
                className="mt-3 border-t pt-3"
                style={{ borderColor: "var(--rule)" }}
              >
                <p
                  className="font-mono text-[10px] uppercase tracking-[0.08em]"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  Will be named
                </p>
                <p className="mt-1 text-[14px]" style={{ color: "var(--ink)" }}>
                  {deriveWalkthroughName({ fileName: file.name })}
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (!file) return;
              onUpload(file);
              setFile(null);
            }}
            disabled={!file || disabled}
            className="mt-4 w-full rounded-[2px] py-2.5 text-[13px] font-medium transition-colors"
            style={{
              background:
                !file || disabled ? "var(--paper-deep)" : "var(--ink)",
              color:
                !file || disabled ? "var(--ink-quiet)" : "var(--paper)",
              border:
                !file || disabled ? "1px solid var(--rule)" : "1px solid var(--ink)",
              cursor: !file || disabled ? "not-allowed" : "pointer",
            }}
          >
            Open walkthrough →
          </button>

          {uploadError ? (
            <div
              role="alert"
              className="mt-3 rounded-[2px] border p-3 text-[12px]"
              style={{
                borderColor: "var(--accent)",
                background: "var(--accent-tint)",
                color: "var(--ink)",
              }}
            >
              <p>{uploadError}</p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-1 font-mono text-[11px] uppercase tracking-[0.08em]"
                style={{ color: "var(--accent)" }}
              >
                Retry →
              </button>
            </div>
          ) : null}
        </div>

      </div>
    </aside>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Settings
// ───────────────────────────────────────────────────────────────────────────

type SettingsSection =
  | "account"
  | "appearance"
  | "manage-account"
  | "sharing"
  | "capture"
  | "mobile"
  | "notifications";

function SettingsView({
  user,
  workspace,
}: {
  user: SettingsUser;
  workspace: OrganizationWorkspace | null;
}) {
  const [section, setSection] = useState<SettingsSection>("account");

  const sections: Array<{ id: SettingsSection; label: string }> = [
    { id: "account", label: "Account" },
    { id: "appearance", label: "Appearance" },
    { id: "manage-account", label: "Manage Account" },
    { id: "sharing", label: "Sharing defaults" },
    { id: "capture", label: "Capture & audio" },
    { id: "mobile", label: "Mobile sync" },
    { id: "notifications", label: "Notifications" },
  ];
  const currentLabel = sections.find((s) => s.id === section)?.label ?? "";

  return (
    <div className="mx-auto grid w-full max-w-[1180px] grid-cols-[240px_1fr]">
      <aside
        className="border-r py-14 pr-6"
        style={{ borderColor: "var(--rule)" }}
      >
        <p
          className="mb-4 px-4 font-mono text-[10.5px] uppercase tracking-[0.18em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          Settings
        </p>
        <div className="grid">
          {sections.map((s) => {
            const active = section === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className="text-left text-[13.5px] transition-colors"
                style={{
                  padding: "9px 16px",
                  borderLeft: active
                    ? "2px solid var(--ink)"
                    : "2px solid transparent",
                  color: active ? "var(--ink)" : "var(--ink-muted)",
                  fontWeight: active ? 500 : 400,
                }}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </aside>

      <main className="max-w-[760px] px-14 py-14">
        <p
          className="font-mono text-[11px] uppercase tracking-[0.18em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          Settings · {currentLabel}
        </p>
        <h1
          className="mb-3 mt-3 text-[44px] font-medium leading-[1.05] tracking-[-0.02em]"
          style={{ color: "var(--ink)" }}
        >
          {currentLabel}
        </h1>

        {section === "account" ? (
          <AccountSection user={user} />
        ) : section === "appearance" ? (
          <AppearanceSection user={user} />
        ) : section === "manage-account" ? (
          <ManageAccountSection user={user} workspace={workspace} />
        ) : section === "capture" ? (
          <CaptureAudioSection user={user} />
        ) : (
          <PlaceholderSection label={currentLabel} />
        )}
      </main>
    </div>
  );
}

function AppearanceSection({ user }: { user: SettingsUser }) {
  const initialPrefs = user.preferences;
  const [visibleCount, setVisibleCount] = useState(initialPrefs.nodeToolbarVisibleCount);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savePending, startSaveTransition] = useTransition();
  const router = useRouter();

  function handleSave() {
    setSaveError(null);
    startSaveTransition(async () => {
      const result = await updateAccountSettingsAction({
        displayName: user.displayName ?? "",
        preferences: {
          ...initialPrefs,
          nodeToolbarVisibleCount: visibleCount,
        },
      });
      if (!result.ok) {
        setSaveError(result.reason);
        return;
      }
      setVisibleCount(result.preferences.nodeToolbarVisibleCount);
      window.dispatchEvent(
        new CustomEvent("walkthrough.preferences.updated", {
          detail: { preferences: result.preferences },
        }),
      );
      setSavedAt(new Date());
      setDirty(false);
      router.refresh();
    });
  }

  return (
    <>
      <p
        className="mb-12 max-w-[56ch] text-[16px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        Control how much of the viewer interface is shown by default.
      </p>

      <SettingsBlock
        title="Node toolbar"
        sub="Choose how many node categories stay visible before the rest move into + more."
      >
        <FieldRow label="Visible categories" hint="Node tool">
          <Segment
            value={String(visibleCount)}
            onChange={(value) => {
              setVisibleCount(Number(value));
              setDirty(true);
            }}
            options={[
              { id: "5", label: "5" },
              { id: "6", label: "6" },
              { id: "8", label: "8" },
              { id: "10", label: "10" },
            ]}
          />
          <FieldDesc>
            Anything after this number appears in the plus section.
          </FieldDesc>
        </FieldRow>
      </SettingsBlock>

      <SettingsActions
        dirty={dirty}
        pending={savePending}
        savedAt={savedAt}
        error={saveError}
        onSave={handleSave}
        onDiscard={() => {
          setVisibleCount(initialPrefs.nodeToolbarVisibleCount);
          setSaveError(null);
          setDirty(false);
        }}
      />
    </>
  );
}

function PlaceholderSection({ label }: { label: string }) {
  return (
    <>
      <p
        className="mb-12 max-w-[56ch] text-[16px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        {label} settings will live here.
      </p>
      <div
        className="rounded-[2px] border border-dashed py-16 text-center text-[14px]"
        style={{
          borderColor: "var(--rule-strong)",
          color: "var(--ink-muted)",
        }}
      >
        Coming soon.
      </div>
    </>
  );
}

function CaptureAudioSection({ user }: { user: SettingsUser }) {
  const initialPrefs = user.preferences;
  const [audioQuality, setAudioQuality] = useState(initialPrefs.audioQuality);
  const [autoPause, setAutoPause] = useState(initialPrefs.autoPause);
  const [photoSize, setPhotoSize] = useState(initialPrefs.photoSize);
  const [transcriptionMode, setTranscriptionMode] = useState(
    initialPrefs.transcriptionMode,
  );
  const [offlineTranscriptionPack, setOfflineTranscriptionPack] = useState(
    initialPrefs.offlineTranscriptionPack,
  );
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savePending, startSaveTransition] = useTransition();
  const router = useRouter();
  const cloudAllowed = canUseCloudTranscription(user.accountPlan);

  function markDirty<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v);
      setDirty(true);
    };
  }

  function setMode(next: UserPreferences["transcriptionMode"]) {
    if (next === "cloud" && !cloudAllowed) {
      setSaveError("Cloud transcription is not available on this account.");
      return;
    }
    setTranscriptionMode(next);
    setDirty(true);
  }

  function handleSave() {
    setSaveError(null);
    startSaveTransition(async () => {
      const result = await updateAccountSettingsAction({
        displayName: user.displayName ?? "",
        preferences: {
          ...initialPrefs,
          audioQuality,
          autoPause,
          photoSize,
          transcriptionMode,
          offlineTranscriptionPack,
        },
      });
      if (!result.ok) {
        setSaveError(result.reason);
        return;
      }
      setAudioQuality(result.preferences.audioQuality);
      setAutoPause(result.preferences.autoPause);
      setPhotoSize(result.preferences.photoSize);
      setTranscriptionMode(result.preferences.transcriptionMode);
      setOfflineTranscriptionPack(result.preferences.offlineTranscriptionPack);
      setSavedAt(new Date());
      setDirty(false);
      router.refresh();
    });
  }

  function handleDiscard() {
    setAudioQuality(initialPrefs.audioQuality);
    setAutoPause(initialPrefs.autoPause);
    setPhotoSize(initialPrefs.photoSize);
    setTranscriptionMode(initialPrefs.transcriptionMode);
    setOfflineTranscriptionPack(initialPrefs.offlineTranscriptionPack);
    setSaveError(null);
    setDirty(false);
  }

  return (
    <>
      <p
        className="mb-12 max-w-[62ch] text-[16px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        Recording, upload, and transcription defaults for walkthrough capture.
        Transcription still runs only after recording stops.
      </p>

      <SettingsBlock
        title="Capture & audio"
        sub="Defaults for the field app — overridable per walkthrough."
      >
        <FieldRow label="Audio quality" hint="Per second">
          <Segment
            value={audioQuality}
            onChange={markDirty(setAudioQuality)}
            options={[
              { id: "low", label: "Low (32 kbps)" },
              { id: "std", label: "Standard (64 kbps)" },
              { id: "high", label: "High (128 kbps)" },
            ]}
          />
          <FieldDesc>
            Standard is right for voice memos in noisy rooms. High doubles file
            size.
          </FieldDesc>
        </FieldRow>
        <FieldRow label="Auto-pause recording" hint="When inactive">
          <Toggle
            checked={autoPause}
            onChange={markDirty(setAutoPause)}
            label="Pause after 90 seconds of silence"
          />
        </FieldRow>
        <FieldRow label="Photo size" hint="On upload">
          <Segment
            value={photoSize}
            onChange={markDirty(setPhotoSize)}
            options={[
              { id: "orig", label: "Original" },
              { id: "2400", label: "Resized 2400px" },
              { id: "1200", label: "Resized 1200px" },
            ]}
          />
        </FieldRow>
      </SettingsBlock>

      <SettingsBlock
        title="Transcription"
        sub={`${labelForAccountPlan(user.accountPlan)} account. Free includes 60 cloud minutes/month; Pro and Enterprise unlock higher limits and offline packs.`}
      >
        <FieldRow label="Mode" hint="After recording">
          <TranscriptionModePicker
            value={transcriptionMode}
            onChange={setMode}
            cloudAllowed={cloudAllowed}
          />
          <FieldDesc>
            Auto tries the offline pack first, then uses cloud transcription
            within your monthly allowance.
          </FieldDesc>
        </FieldRow>
        <FieldRow label="Offline pack" hint="Whisper + Gemma">
          <OfflinePackStatus status={offlineTranscriptionPack} />
          <FieldDesc>
            Install the offline pack from the mobile app. The web app shows the
            status here, but it cannot install native AI files from the browser.
          </FieldDesc>
        </FieldRow>
        <FieldRow label="Cloud fallback" hint="Optional">
          <FieldDesc>
            Cloud mode uses the configured hosted speech-to-text model for
            higher quality or faster processing, then the configured cloud LLM
            for meeting notes.
          </FieldDesc>
        </FieldRow>
      </SettingsBlock>

      {saveError ? (
        <div
          role="alert"
          className="mt-6 px-3 py-2 text-[13px]"
          style={{
            border: "1px solid var(--accent)",
            background: "var(--accent-tint)",
            color: "var(--ink)",
          }}
        >
          Couldn&rsquo;t save: {saveError}
        </div>
      ) : null}

      <div
        className="sticky bottom-0 z-10 mt-12 flex items-center gap-3 py-5"
        style={{
          background:
            "linear-gradient(180deg, transparent, var(--paper) 40%)",
        }}
      >
        <span
          className="mr-auto font-mono text-[11px] uppercase tracking-[0.08em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          {savePending
            ? "Saving..."
            : dirty
              ? "Unsaved changes"
              : savedAt
                ? `Saved ${fmtUpdated(savedAt.toISOString())}`
                : "No changes"}
        </span>
        <button
          type="button"
          onClick={handleDiscard}
          disabled={!dirty || savePending}
          className="px-4 py-2 text-[13px]"
          style={{
            border: "1px solid var(--rule)",
            background: "var(--paper-deep)",
            color: "var(--ink)",
            opacity: dirty && !savePending ? 1 : 0.5,
            cursor: dirty && !savePending ? "pointer" : "not-allowed",
          }}
        >
          Discard
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || savePending}
          className="px-4 py-2 text-[13px] font-medium"
          style={{
            border: "1px solid var(--ink)",
            background: "var(--ink)",
            color: "var(--paper)",
            opacity: dirty && !savePending ? 1 : 0.5,
            cursor: dirty && !savePending ? "pointer" : "not-allowed",
          }}
        >
          Save changes
        </button>
      </div>
    </>
  );
}

function ManageAccountSection({
  user,
  workspace,
}: {
  user: SettingsUser;
  workspace: OrganizationWorkspace | null;
}) {
  const [pending, startBillingTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [checkoutClientSecret, setCheckoutClientSecret] = useState<string | null>(null);
  const [stripePromise, setStripePromise] =
    useState<ReturnType<typeof loadStripe> | null>(null);
  const [planView, setPlanView] = useState<"tiers" | "pro" | "enterprise">(
    "tiers",
  );
  const [companyName, setCompanyName] = useState(workspace?.name ?? "");
  const canManageBilling =
    user.accountPlan === "pro" || user.accountPlan === "enterprise";
  const isDeveloper = user.accountPlan === "developer";

  async function openBillingEndpoint(
    endpoint: "checkout" | "portal",
    billingPlanId: BillingPlanId = "pro_50",
  ) {
    setError(null);
    startBillingTransition(async () => {
      const response = await fetch(`/api/billing/${endpoint}`, {
        method: "POST",
        headers:
          endpoint === "checkout" || endpoint === "portal"
            ? { "Content-Type": "application/json" }
            : undefined,
        body:
          endpoint === "checkout"
            ? JSON.stringify({
                billingPlanId,
                embedded: true,
                companyName: billingPlanId === "enterprise" ? companyName : undefined,
              })
            : JSON.stringify({ organizationId: workspace?.id }),
      });
      const body = (await response.json()) as
        | { ok: true; url?: string; clientSecret?: string }
        | { ok: false; reason: string };
      if (!body.ok) {
        setError(body.reason);
        return;
      }
      if (body.clientSecret) {
        const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
        if (!publishableKey) {
          setError("Stripe is not configured for checkout.");
          return;
        }
        setStripePromise(loadStripe(publishableKey));
        setCheckoutClientSecret(body.clientSecret);
        return;
      }
      if (body.url) window.location.href = body.url;
    });
  }

  const planOrder: Array<"free" | "pro" | "enterprise"> = [
    "free",
    "pro",
    "enterprise",
  ];

  return (
    <>
      <p
        className="mb-12 max-w-[56ch] text-[16px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        Manage your plan, cloud transcription access, and billing. Offline
        transcription stays free when the offline pack is installed.
      </p>

      {isDeveloper ? (
        <div
          className="mb-8 p-4"
          style={{
            border: "1px solid var(--ok)",
            background: "color-mix(in srgb, var(--ok) 14%, transparent)",
            color: "var(--ink)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[14px] font-semibold">
                Developer account active
              </div>
              <div
                className="mt-1 text-[12.5px] leading-[1.45]"
                style={{ color: "var(--ink-soft)" }}
              >
                This account can test every paid feature without Stripe billing.
              </div>
            </div>
            <span
              className="px-3 py-2 font-mono text-[10.5px] uppercase tracking-[0.08em]"
              style={{
                border: "1px solid var(--ok)",
                background: "var(--paper-deep)",
                color: "var(--ink-soft)",
              }}
            >
              Developer
            </span>
          </div>
        </div>
      ) : null}

      {workspace ? (
        <EnterpriseWorkspaceSection
          workspace={workspace}
          pending={pending}
          onOpenBilling={() => openBillingEndpoint("portal")}
        />
      ) : null}

      <SettingsBlock
        title="Current plan"
        sub="Stripe manages paid subscriptions. Developer accounts bypass billing for testing."
      >
        <FieldRow label="Plan" hint="Access">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className="px-3 py-2 font-mono text-[10.5px] uppercase tracking-[0.08em]"
              style={{
                border: "1px solid var(--rule)",
                background: "var(--paper-deep)",
                color: "var(--ink-soft)",
              }}
            >
              {labelForBillingPlan(user.billingPlanId)}
            </span>
            <FieldDesc>
              {user.accountPlan === "free"
                ? "Free includes 60 cloud transcription minutes per month."
                : "Cloud transcription is available for this account."}
            </FieldDesc>
          </div>
        </FieldRow>
        <FieldRow label="Billing" hint="Stripe">
          <div className="flex flex-wrap gap-3">
            {canManageBilling ? (
              <button
                type="button"
                onClick={() => openBillingEndpoint("portal")}
                disabled={pending}
                className="px-4 py-2 text-[13px] font-medium"
                style={{
                  border: "1px solid var(--rule)",
                  background: "var(--paper-deep)",
                  color: "var(--ink)",
                  opacity: pending ? 0.55 : 1,
                  cursor: pending ? "wait" : "pointer",
                }}
              >
                {pending ? "Opening..." : "Manage billing"}
              </button>
            ) : null}
            {user.accountPlan === "developer" ? (
              <FieldDesc>Developer accounts do not use Stripe billing.</FieldDesc>
            ) : null}
          </div>
        </FieldRow>
      </SettingsBlock>

      <SettingsBlock
        title={
          planView === "pro"
            ? "Choose Pro"
            : planView === "enterprise"
              ? "Enterprise seats"
              : "Tier list"
        }
        sub={
          planView === "pro"
            ? "Pick the monthly cloud transcription amount that fits your work."
            : planView === "enterprise"
              ? "Enterprise is billed per seat, with dynamic AI usage metered separately."
              : "A visual breakdown of what each account level unlocks."
        }
      >
        {planView !== "tiers" ? (
          <button
            type="button"
            onClick={() => setPlanView("tiers")}
            className="mb-5 px-3 py-1.5 text-[13px]"
            style={{
              border: "1px solid var(--rule)",
              background: "var(--paper-deep)",
              color: "var(--ink)",
            }}
          >
            Back to plans
          </button>
        ) : null}
        {planView === "tiers" ? (
          <div
            className="grid gap-4"
            style={{
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              width: "100%",
            }}
          >
          {planOrder.map((plan) => {
            const config = PLAN_CONFIGS[plan];
            const current = user.accountPlan === plan;
            const canUpgrade =
              plan === "pro" || plan === "enterprise"
                ? user.accountPlan !== "developer"
                : false;
            const dimmed = isDeveloper || (user.accountPlan === "enterprise" && plan !== "enterprise");
            const featureLimit =
              plan === "free"
                ? "2 walks / 1 template"
                : plan === "pro"
                  ? "Unlimited personal"
                  : "Unlimited team";
            const transcription =
              plan === "free"
                ? "60 cloud minutes/month"
                : plan === "pro"
                  ? "Cloud + offline"
                  : "Team cloud + offline";
            const storage =
              plan === "free"
                ? "2 GB"
                : plan === "pro"
                  ? "100 GB"
                  : "Scales with team";
            const features =
              plan === "free"
                ? [
                    "Create walkthroughs",
                    "Floor plans and images",
                    "Default node placement",
                    "Photos, video, notes, audio",
                    "Basic playback",
                    "One template",
                  ]
                : plan === "pro"
                  ? [
                      "Unlimited walkthroughs",
                      "Templates + node styles",
                      "Cloud transcription",
                      "Transcript + summary",
                      "Actions + next steps",
                      "Playback + exports",
                    ]
                  : [
                      "Everything in Pro",
                      "Team workspace",
                      "Collaboration + roles",
                      "Central projects",
                      "Audit logs",
                      "Branding + support",
                    ];
            return (
              <div
                key={plan}
                className="flex min-h-[440px] min-w-0 flex-col gap-4 p-4"
                style={{
                  border: current
                    ? "1px solid var(--accent)"
                    : "1px solid var(--rule)",
                  background: "var(--paper-deep)",
                  opacity: dimmed ? 0.72 : 1,
                }}
              >
                <div className="min-h-[118px]">
                  <div className="flex min-h-[28px] items-center justify-between gap-3">
                    <h3 className="whitespace-nowrap text-[15px] font-semibold">
                      {config.name}
                    </h3>
                    {current ? (
                      <span
                        className="px-2 py-1 font-mono text-[10px] uppercase"
                        style={{
                          border: "1px solid var(--accent)",
                          color: "var(--ink-soft)",
                        }}
                      >
                        Current
                      </span>
                    ) : null}
                    {plan === "pro" && user.accountPlan === "free" ? (
                      <span
                        className="px-2 py-1 font-mono text-[10px] uppercase"
                        style={{
                          border: "1px solid var(--rule)",
                          color: "var(--ink-muted)",
                        }}
                      >
                        Recommended
                      </span>
                    ) : null}
                  </div>
                  {config.audience ? (
                    <p
                      className="mt-1 text-[13px] leading-[1.45]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {config.audience}
                    </p>
                  ) : null}
                  <p className="mt-4 whitespace-nowrap text-[18px] font-semibold leading-none">
                    {config.priceLabel}
                  </p>
                </div>
                <ul
                  className="flex-1 space-y-2 text-[12px] leading-[1.45]"
                  style={{ color: "var(--ink-soft)" }}
                >
                  {[
                    `Limits: ${featureLimit}`,
                    `Transcription: ${transcription}`,
                    `Storage: ${storage}`,
                    ...features,
                  ].map((feature) => (
                    <li key={feature} className="flex min-w-0 gap-2">
                      <span style={{ color: "var(--ink-quiet)" }}>-</span>
                      <span className="min-w-0">{feature}</span>
                    </li>
                  ))}
                </ul>
                {isDeveloper ? (
                  <button
                    type="button"
                    disabled
                    className="px-4 py-2 text-[13px] font-medium"
                    style={{
                      border: "1px solid var(--rule)",
                      background: "var(--paper)",
                      color: "var(--ink-muted)",
                      cursor: "not-allowed",
                    }}
                  >
                    Developer Account
                  </button>
                ) : current && plan === "free" ? (
                  <button
                    type="button"
                    disabled
                    className="px-4 py-2 text-[13px] font-medium"
                    style={{
                      border: "1px solid var(--ok)",
                      background: "transparent",
                      color: "var(--ink-soft)",
                      cursor: "default",
                    }}
                  >
                    Current Plan
                  </button>
                ) : canUpgrade ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPlanView(plan === "enterprise" ? "enterprise" : "pro")
                    }
                    disabled={pending}
                    className="px-4 py-2 text-[13px] font-medium"
                    style={{
                      border: "1px solid var(--ink)",
                      background: "var(--ink)",
                      color: "var(--paper)",
                      opacity: pending ? 0.55 : 1,
                      cursor: pending ? "wait" : "pointer",
                    }}
                  >
                    {pending
                      ? "Opening..."
                      : plan === "enterprise"
                        ? current
                          ? "Manage Enterprise"
                          : "Start Enterprise"
                        : current
                          ? "Adjust Pro"
                          : "Upgrade to Pro"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="px-4 py-2 text-[13px] font-medium"
                    style={{
                      border: "1px solid var(--rule)",
                      background: "transparent",
                      color: "var(--ink-quiet)",
                      cursor: "not-allowed",
                    }}
                  >
                    Included
                  </button>
                )}
              </div>
            );
          })}
          </div>
        ) : planView === "pro" ? (
          <div className="grid gap-4 md:grid-cols-2">
            {PRO_CLOUD_TIERS.map((tier) => {
              const current = user.billingPlanId === tier.id;
              return (
                <div
                  key={tier.id}
                  className="flex min-h-[260px] flex-col gap-4 p-4"
                  style={{
                    border: current
                      ? "1px solid var(--accent)"
                      : "1px solid var(--rule)",
                    background: "var(--paper-deep)",
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-[15px] font-semibold">{tier.name}</h3>
                      <p
                        className="mt-2 text-[18px] font-semibold leading-none"
                        style={{ color: "var(--ink)" }}
                      >
                        {tier.priceLabel}
                      </p>
                    </div>
                    {current ? (
                      <span
                        className="px-2 py-1 font-mono text-[10px] uppercase"
                        style={{
                          border: "1px solid var(--accent)",
                          color: "var(--ink-soft)",
                        }}
                      >
                        Current
                      </span>
                    ) : null}
                  </div>
                  <ul
                    className="flex-1 space-y-2 text-[12px] leading-[1.45]"
                    style={{ color: "var(--ink-soft)" }}
                  >
                    {[
                      `${tier.cloudHours} cloud transcription hours per month`,
                      `${tier.maxTranscriptionHours} hour max per transcription`,
                      "Offline transcription pack included",
                      "Summaries, talking points, action items, and next steps",
                    ].map((feature) => (
                      <li key={feature} className="flex gap-2">
                        <span style={{ color: "var(--ink-quiet)" }}>-</span>
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => openBillingEndpoint("checkout", tier.id)}
                    disabled={pending || isDeveloper || current}
                    className="px-4 py-2 text-[13px] font-medium"
                    style={{
                      border: "1px solid var(--ink)",
                      background: current ? "transparent" : "var(--ink)",
                      color: current ? "var(--ink-soft)" : "var(--paper)",
                      opacity: pending || isDeveloper ? 0.55 : 1,
                      cursor:
                        pending || isDeveloper || current ? "default" : "pointer",
                    }}
                  >
                    {current ? "Current Plan" : pending ? "Opening..." : "Select"}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            className="p-5"
            style={{
              border: "1px solid var(--rule)",
              background: "var(--paper-deep)",
            }}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 className="text-[15px] font-semibold">Enterprise</h3>
                <p className="mt-2 text-[18px] font-semibold leading-none">
                  $20/user/month
                </p>
                <p
                  className="mt-3 max-w-[56ch] text-[13px] leading-[1.5]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Starts at 3 seats. Stripe handles the seat quantity at checkout;
                  Claude/OpenAI overages are metered separately for Enterprise
                  only.
                </p>
                {!workspace ? (
                  <label className="mt-4 block">
                    <span
                      className="mb-1.5 block text-[12px]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Company name
                    </span>
                    <input
                      value={companyName}
                      onChange={(event) => setCompanyName(event.target.value)}
                      className="w-full max-w-[360px] px-3 py-2 text-[14px] focus:outline-none"
                      style={{
                        background: "var(--paper)",
                        border: "1px solid var(--rule)",
                        color: "var(--ink)",
                      }}
                      placeholder="Calvo Electric"
                    />
                  </label>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => openBillingEndpoint("checkout", "enterprise")}
                disabled={pending || isDeveloper || (!workspace && !companyName.trim())}
                className="px-4 py-2 text-[13px] font-medium"
                style={{
                  border: "1px solid var(--ink)",
                  background: "var(--ink)",
                  color: "var(--paper)",
                  opacity: pending || isDeveloper ? 0.55 : 1,
                  cursor: pending || isDeveloper ? "wait" : "pointer",
                }}
              >
                {pending ? "Opening..." : "Start Enterprise"}
              </button>
            </div>
          </div>
        )}
      </SettingsBlock>

      {error ? (
        <div
          role="alert"
          className="mt-6 px-3 py-2 text-[13px]"
          style={{
            border: "1px solid var(--accent)",
            background: "var(--accent-tint)",
            color: "var(--ink)",
          }}
        >
          {error}
        </div>
      ) : null}
      {checkoutClientSecret && stripePromise ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{ background: "rgba(0,0,0,0.72)" }}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="max-h-[90vh] w-full max-w-[720px] overflow-y-auto"
            style={{
              border: "1px solid var(--rule)",
              background: "var(--paper)",
            }}
          >
            <div
              className="flex items-center justify-between gap-3 px-5 py-4"
              style={{ borderBottom: "1px solid var(--rule)" }}
            >
              <h3 className="text-[15px] font-semibold">Checkout</h3>
              <button
                type="button"
                onClick={() => setCheckoutClientSecret(null)}
                className="px-3 py-1.5 text-[13px]"
                style={{
                  border: "1px solid var(--rule)",
                  background: "var(--paper-deep)",
                  color: "var(--ink)",
                }}
              >
                Close
              </button>
            </div>
            <div className="p-4">
              <EmbeddedCheckoutProvider
                stripe={stripePromise}
                options={{ clientSecret: checkoutClientSecret }}
              >
                <EmbeddedCheckout />
              </EmbeddedCheckoutProvider>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function EnterpriseWorkspaceSection({
  workspace,
  pending,
  onOpenBilling,
}: {
  workspace: OrganizationWorkspace;
  pending: boolean;
  onOpenBilling: () => void;
}) {
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member">("member");
  const [message, setMessage] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [teamPending, startTeamTransition] = useTransition();
  const router = useRouter();
  const canManageTeam = workspace.role === "owner" || workspace.role === "admin";
  const canManageWorkspaceBilling = workspace.role === "owner";
  const openSeats = Math.max(
    0,
    workspace.seatCount - workspace.activeMembers - workspace.pendingInvites,
  );

  function inviteMember() {
    startTeamTransition(async () => {
      setMessage(null);
      setInviteLink(null);
      const result = await inviteOrganizationMemberAction({
        organizationId: workspace.id,
        email: inviteEmail,
        role: inviteRole,
      });
      if (!result.ok) {
        setMessage(result.reason);
        return;
      }
      setInviteEmail("");
      const absoluteInviteUrl = result.inviteUrl.startsWith("http")
        ? result.inviteUrl
        : `${window.location.origin}${result.inviteUrl}`;
      setInviteLink(absoluteInviteUrl);
      setMessage(
        result.emailSent
          ? `Invite emailed to ${result.email}.`
          : `Invite ready for ${result.email}. ${result.emailReason ?? "Email is not configured yet."}`,
      );
      router.refresh();
    });
  }

  function updateRole(memberId: string, role: "admin" | "member") {
    startTeamTransition(async () => {
      const result = await updateOrganizationMemberRoleAction({
        organizationId: workspace.id,
        memberId,
        role,
      });
      setMessage(result.ok ? "Role updated." : result.reason);
      if (result.ok) router.refresh();
    });
  }

  function removeMember(memberId: string) {
    startTeamTransition(async () => {
      const result = await removeOrganizationMemberAction({
        organizationId: workspace.id,
        memberId,
      });
      setMessage(result.ok ? "Member removed." : result.reason);
      if (result.ok) router.refresh();
    });
  }

  return (
    <SettingsBlock
      title="Workspace"
      sub="Enterprise team, seats, invites, and billing."
    >
      <FieldRow label="Company" hint="Workspace">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[14px] font-medium">{workspace.name}</span>
          <span
            className="px-2 py-1 font-mono text-[10px] uppercase"
            style={{
              border: "1px solid var(--rule)",
              color: "var(--ink-muted)",
            }}
          >
            {workspace.role}
          </span>
        </div>
      </FieldRow>
      <FieldRow label="Seats" hint="Billing">
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <span>{workspace.activeMembers} active</span>
          <span>{workspace.pendingInvites} pending</span>
          <span>{workspace.seatCount} paid</span>
          <span>{openSeats} open</span>
        </div>
      </FieldRow>
      <FieldRow label="Billing" hint={workspace.billingStatus}>
        {canManageWorkspaceBilling ? (
          <button
            type="button"
            onClick={onOpenBilling}
            disabled={pending}
            className="px-4 py-2 text-[13px] font-medium"
            style={{
              border: "1px solid var(--rule)",
              background: "var(--paper-deep)",
              color: "var(--ink)",
            }}
          >
            {pending ? "Opening..." : "Manage billing"}
          </button>
        ) : (
          <FieldDesc>Only the workspace owner can manage billing.</FieldDesc>
        )}
      </FieldRow>
      <FieldRow label="Members" hint="Team">
        <div className="flex w-full max-w-[620px] flex-col gap-2">
          {workspace.members.map((member) => (
            <div
              key={member.id}
              className="grid items-center gap-3 px-3 py-2"
              style={{
                gridTemplateColumns: "1fr auto auto",
                border: "1px solid var(--rule)",
                background: "var(--paper-deep)",
              }}
            >
              <div className="min-w-0">
                <div className="truncate text-[13px]">
                  {member.email ?? member.userId}
                </div>
                <div
                  className="font-mono text-[10px] uppercase"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  {member.role}
                </div>
              </div>
              {canManageTeam && member.role !== "owner" ? (
                <select
                  value={member.role}
                  onChange={(event) =>
                    updateRole(member.id, event.target.value as "admin" | "member")
                  }
                  className="px-2 py-1 text-[12px]"
                  style={{
                    background: "var(--paper)",
                    border: "1px solid var(--rule)",
                    color: "var(--ink)",
                  }}
                >
                  <option value="admin">Admin</option>
                  <option value="member">Member</option>
                </select>
              ) : (
                <span />
              )}
              {canManageTeam && member.role !== "owner" ? (
                <button
                  type="button"
                  onClick={() => removeMember(member.id)}
                  className="px-2 py-1 text-[12px]"
                  style={{
                    border: "1px solid var(--rule)",
                    color: "var(--ink-muted)",
                  }}
                >
                  Remove
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
        </div>
      </FieldRow>
      <FieldRow label="Invite" hint="Email">
        {canManageTeam ? (
          <div className="flex w-full max-w-[620px] flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <input
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                className="min-w-[240px] flex-1 px-3 py-2 text-[14px] focus:outline-none"
                style={{
                  background: "var(--paper-deep)",
                  border: "1px solid var(--rule)",
                  color: "var(--ink)",
                }}
                placeholder="person@company.com"
              />
              <select
                value={inviteRole}
                onChange={(event) =>
                  setInviteRole(event.target.value === "admin" ? "admin" : "member")
                }
                className="px-3 py-2 text-[13px]"
                style={{
                  background: "var(--paper-deep)",
                  border: "1px solid var(--rule)",
                  color: "var(--ink)",
                }}
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
              <button
                type="button"
                onClick={inviteMember}
                disabled={teamPending || !inviteEmail.trim() || openSeats <= 0}
                className="px-4 py-2 text-[13px] font-medium"
                style={{
                  border: "1px solid var(--ink)",
                  background: "var(--ink)",
                  color: "var(--paper)",
                  opacity: teamPending || openSeats <= 0 ? 0.55 : 1,
                }}
              >
                Invite
              </button>
            </div>
            {workspace.invites.length > 0 ? (
              <div className="flex flex-col gap-1">
                {workspace.invites.map((invite) => (
                  <span
                    key={invite.id}
                    className="font-mono text-[10.5px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Pending: {invite.email} / {invite.role}
                  </span>
                ))}
              </div>
            ) : null}
            {message ? <FieldDesc>{message}</FieldDesc> : null}
            {inviteLink ? (
              <input
                readOnly
                value={inviteLink}
                className="w-full px-3 py-2 font-mono text-[11px]"
                style={{
                  background: "var(--paper)",
                  border: "1px solid var(--rule)",
                  color: "var(--ink-muted)",
                }}
              />
            ) : null}
          </div>
        ) : (
          <FieldDesc>Only owners and admins can invite users.</FieldDesc>
        )}
      </FieldRow>
    </SettingsBlock>
  );
}

function AccountSection({ user }: { user: SettingsUser }) {
  // Display name + preferences persist to Supabase Auth `user_metadata` via
  // `updateAccountSettingsAction`. Sessions and "Delete account" are still
  // stubs — neither has a concrete back-end story yet.
  const initialName = user.displayName ?? "";
  const initialPrefs = user.preferences;
  const [displayName, setDisplayName] = useState(initialName);
  const email = user.email ?? "";

  const [studio, setStudio] = useState(initialPrefs.studio);
  const [shareExpiry, setShareExpiry] = useState(initialPrefs.shareExpiry);
  const [watermark, setWatermark] = useState(initialPrefs.watermark);
  const [download, setDownload] = useState(initialPrefs.download);

  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savePending, startSaveTransition] = useTransition();
  const router = useRouter();

  function markDirty<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v);
      setDirty(true);
    };
  }

  function currentPrefs(): UserPreferences {
    return {
      shareExpiry,
      watermark,
      download,
      audioQuality: initialPrefs.audioQuality,
      autoPause: initialPrefs.autoPause,
      photoSize: initialPrefs.photoSize,
      studio,
      transcriptionMode: initialPrefs.transcriptionMode,
      offlineTranscriptionPack: initialPrefs.offlineTranscriptionPack,
      nodeToolbarVisibleCount: initialPrefs.nodeToolbarVisibleCount,
    };
  }

  function handleSave() {
    setSaveError(null);
    const prefs = currentPrefs();
    console.log("[settings] save:start", { displayName, ...prefs });
    startSaveTransition(async () => {
      const result = await updateAccountSettingsAction({
        displayName,
        preferences: prefs,
      });
      if (!result.ok) {
        console.error("[settings] save:failed", { reason: result.reason });
        setSaveError(result.reason);
        return;
      }
      console.log("[settings] save:ok", {
        displayName: result.displayName,
        preferences: result.preferences,
      });
      setDisplayName(result.displayName);
      setStudio(result.preferences.studio);
      setShareExpiry(result.preferences.shareExpiry);
      setWatermark(result.preferences.watermark);
      setDownload(result.preferences.download);
      setSavedAt(new Date());
      setDirty(false);
      router.refresh();
    });
  }

  function handleDiscard() {
    setDisplayName(initialName);
    setStudio(initialPrefs.studio);
    setShareExpiry(initialPrefs.shareExpiry);
    setWatermark(initialPrefs.watermark);
    setDownload(initialPrefs.download);
    setSaveError(null);
    setDirty(false);
  }

  return (
    <>
      <p
        className="mb-12 max-w-[56ch] text-[16px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        Identity, signed-in devices, and the few preferences that follow you
        everywhere.
      </p>

      <SettingsBlock
        title="Identity"
        sub="Your name and email are visible on shared walkthroughs and in audit logs."
      >
        <FieldRow label="Display name" hint="Shown on shares">
          <TextInput
            value={displayName}
            onChange={markDirty(setDisplayName)}
            placeholder="—"
          />
        </FieldRow>
        <FieldRow label="Email" hint="Used to sign in">
          <TextInput value={email} onChange={() => {}} type="email" readOnly />
          <FieldDesc>
            Managed by Supabase Auth — change requires a verification flow.
          </FieldDesc>
        </FieldRow>
        <FieldRow label="Studio" hint="Workspace label">
          <SelectInput
            value={studio}
            onChange={markDirty(setStudio)}
            options={["Personal", "Carter Studio"]}
          />
        </FieldRow>
      </SettingsBlock>

      <SettingsBlock
        title="Sharing defaults"
        sub="Apply to every new share link unless you override at send time."
      >
        <FieldRow label="Default expiry" hint="Per share">
          <Segment
            value={shareExpiry}
            onChange={markDirty(setShareExpiry)}
            options={[
              { id: "24h", label: "24h" },
              { id: "3d", label: "3d" },
              { id: "7d", label: "7d" },
              { id: "30d", label: "30d" },
              { id: "never", label: "Never" },
            ]}
          />
        </FieldRow>
        <FieldRow label="Watermark" hint="On shared canvas">
          <Toggle
            checked={watermark}
            onChange={markDirty(setWatermark)}
            label="Show recipient email + walkthrough name"
          />
        </FieldRow>
        <FieldRow label="Download" hint="Recipient permission">
          <Segment
            value={download}
            onChange={markDirty(setDownload)}
            options={[
              { id: "off", label: "Off" },
              { id: "pdf", label: "PDF only" },
              { id: "pdf+img", label: "PDF + images" },
            ]}
          />
        </FieldRow>
      </SettingsBlock>

      <SettingsBlock
        title="Sessions"
        sub="Devices currently signed in to this account."
      >
        <SessionRow
          device="This browser"
          meta={user.email ?? "—"}
          when="Active now"
          current
        />
      </SettingsBlock>

      <SettingsBlock title="Danger zone" tone="accent">
        <p
          className="mb-6 max-w-[56ch] text-[14px] leading-[1.5]"
          style={{ color: "var(--ink-muted)" }}
        >
          These actions can&rsquo;t be undone. Please read carefully.
        </p>
        <div className="p-6" style={{ border: "1px solid var(--accent)" }}>
          <h4
            className="mb-1 text-[14px] font-medium"
            style={{ color: "var(--accent)" }}
          >
            Delete account
          </h4>
          <p
            className="mb-4 max-w-[56ch] text-[13px] leading-[1.5]"
            style={{ color: "var(--ink-muted)" }}
          >
            Permanently removes your account, all walkthroughs, all recordings,
            and any active share links. Files already downloaded by recipients
            are not affected.
          </p>
          <button
            type="button"
            disabled
            title="Account deletion isn’t wired yet"
            className="px-4 py-2 text-[13px]"
            style={{
              border: "1px solid var(--accent)",
              color: "var(--accent)",
              background: "transparent",
              opacity: 0.6,
              cursor: "not-allowed",
            }}
          >
            Delete this account
          </button>
        </div>
      </SettingsBlock>

      {saveError ? (
        <div
          role="alert"
          className="mt-6 px-3 py-2 text-[13px]"
          style={{
            border: "1px solid var(--accent)",
            background: "var(--accent-tint)",
            color: "var(--ink)",
          }}
        >
          Couldn&rsquo;t save: {saveError}
        </div>
      ) : null}

      <div
        className="sticky bottom-0 z-10 mt-12 flex items-center gap-3 py-5"
        style={{
          background:
            "linear-gradient(180deg, transparent, var(--paper) 40%)",
        }}
      >
        <span
          className="mr-auto font-mono text-[11px] uppercase tracking-[0.08em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          {savePending
            ? "Saving…"
            : dirty
              ? "Unsaved changes"
              : savedAt
                ? `Saved ${fmtUpdated(savedAt.toISOString())}`
                : "No changes"}
        </span>
        <button
          type="button"
          onClick={handleDiscard}
          disabled={!dirty || savePending}
          className="px-4 py-2 text-[13px]"
          style={{
            border: "1px solid var(--rule)",
            background: "var(--paper-deep)",
            color: "var(--ink)",
            opacity: dirty && !savePending ? 1 : 0.5,
            cursor: dirty && !savePending ? "pointer" : "not-allowed",
          }}
        >
          Discard
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || savePending}
          className="px-4 py-2 text-[13px] font-medium"
          style={{
            border: "1px solid var(--ink)",
            background: "var(--ink)",
            color: "var(--paper)",
            opacity: dirty && !savePending ? 1 : 0.5,
            cursor: dirty && !savePending ? "pointer" : "not-allowed",
          }}
        >
          Save changes
        </button>
      </div>
    </>
  );
}

function SettingsActions({
  dirty,
  pending,
  savedAt,
  error,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  pending: boolean;
  savedAt: Date | null;
  error: string | null;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <>
      {error ? (
        <p role="alert" className="mt-4 text-[13px]" style={{ color: "var(--accent)" }}>
          {error}
        </p>
      ) : null}
      <div className="mt-8 flex items-center gap-3 border-t pt-5" style={{ borderColor: "var(--rule)" }}>
        <span className="mr-auto font-mono text-[10.5px] uppercase tracking-[0.1em]" style={{ color: "var(--ink-quiet)" }}>
          {pending
            ? "Saving..."
            : dirty
              ? "Unsaved changes"
              : savedAt
                ? `Saved ${fmtUpdated(savedAt.toISOString())}`
                : "No changes"}
        </span>
        <button
          type="button"
          onClick={onDiscard}
          disabled={!dirty || pending}
          className="px-4 py-2 text-[13px]"
          style={{
            border: "1px solid var(--rule)",
            background: "var(--paper-deep)",
            color: "var(--ink)",
            opacity: dirty && !pending ? 1 : 0.5,
            cursor: dirty && !pending ? "pointer" : "not-allowed",
          }}
        >
          Discard
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={!dirty || pending}
          className="px-4 py-2 text-[13px] font-medium"
          style={{
            border: "1px solid var(--ink)",
            background: "var(--ink)",
            color: "var(--paper)",
            opacity: dirty && !pending ? 1 : 0.5,
            cursor: dirty && !pending ? "pointer" : "not-allowed",
          }}
        >
          Save changes
        </button>
      </div>
    </>
  );
}

function SettingsBlock({
  title,
  sub,
  tone,
  children,
}: {
  title: string;
  sub?: string;
  tone?: "accent";
  children: React.ReactNode;
}) {
  return (
    <section className="border-t py-8" style={{ borderColor: "var(--rule)" }}>
      <h3
        className="mb-1.5 text-[18px] font-medium tracking-[-0.005em]"
        style={{ color: tone === "accent" ? "var(--accent)" : "var(--ink)" }}
      >
        {title}
      </h3>
      {sub ? (
        <p
          className="mb-6 max-w-[56ch] text-[14px] leading-[1.5]"
          style={{ color: "var(--ink-muted)" }}
        >
          {sub}
        </p>
      ) : null}
      {children}
    </section>
  );
}

function FieldRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="grid items-start gap-6 py-5"
      style={{
        gridTemplateColumns: "200px 1fr",
        borderBottom: "1px solid var(--rule)",
      }}
    >
      <div className="pt-1">
        <div
          className="text-[13.5px] font-medium"
          style={{ color: "var(--ink)" }}
        >
          {label}
        </div>
        <div
          className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.06em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          {hint}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

function FieldDesc({ children }: { children: React.ReactNode }) {
  return (
    <span
      className="text-[12.5px] leading-[1.5]"
      style={{ color: "var(--ink-muted)" }}
    >
      {children}
    </span>
  );
}

function TextInput({
  value,
  onChange,
  type = "text",
  placeholder,
  readOnly,
}: {
  value: string;
  onChange: (v: string) => void;
  type?: "text" | "email";
  placeholder?: string;
  readOnly?: boolean;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      readOnly={readOnly}
      className="w-full max-w-[360px] px-3 py-2 text-[14px] focus:outline-none"
      style={{
        background: "var(--paper-deep)",
        border: "1px solid var(--rule)",
        color: readOnly ? "var(--ink-muted)" : "var(--ink)",
        cursor: readOnly ? "default" : "text",
      }}
    />
  );
}

function SelectInput({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full max-w-[360px] px-3 py-2 text-[14px] focus:outline-none"
      style={{
        background: "var(--paper-deep)",
        border: "1px solid var(--rule)",
        color: "var(--ink)",
      }}
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

function TranscriptionModePicker({
  value,
  onChange,
  cloudAllowed,
}: {
  value: UserPreferences["transcriptionMode"];
  onChange: (v: UserPreferences["transcriptionMode"]) => void;
  cloudAllowed: boolean;
}) {
  const options: Array<{
    id: UserPreferences["transcriptionMode"];
    label: string;
    disabled?: boolean;
  }> = [
    { id: "auto", label: "Auto" },
    { id: "offline", label: "Offline" },
    { id: "cloud", label: cloudAllowed ? "Cloud" : "Cloud", disabled: !cloudAllowed },
  ];

  return (
    <div
      className="inline-flex"
      style={{
        background: "var(--paper-deep)",
        border: "1px solid var(--rule)",
      }}
    >
      {options.map((o, i) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => {
              if (!o.disabled) onChange(o.id);
            }}
            disabled={o.disabled}
            className="px-3.5 py-2 text-[13px]"
            title={o.disabled ? "Cloud transcription is not available." : undefined}
            style={{
              borderRight:
                i < options.length - 1 ? "1px solid var(--rule)" : "0",
              background: active ? "var(--ink)" : "transparent",
              color: active
                ? "var(--paper-deep)"
                : o.disabled
                  ? "var(--ink-quiet)"
                  : "var(--ink-muted)",
              cursor: o.disabled ? "not-allowed" : "pointer",
              opacity: o.disabled ? 0.6 : 1,
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function OfflinePackStatus({
  status,
}: {
  status: UserPreferences["offlineTranscriptionPack"];
}) {
  const installed = status === "installed";
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span
        className="px-3 py-2 font-mono text-[10.5px] uppercase tracking-[0.08em]"
        style={{
          border: "1px solid var(--rule)",
          background: "var(--paper-deep)",
          color: installed ? "var(--ink-soft)" : "var(--ink-quiet)",
        }}
      >
        {installed ? "Installed on a device" : "Not installed"}
      </span>
      <span
        className="text-[12.5px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        {installed
          ? "Offline transcription can run on the device that has the pack."
          : "Use the mobile app to install the offline pack."}
      </span>
    </div>
  );
}

function Segment<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ id: T; label: string }>;
}) {
  return (
    <div
      className="inline-flex"
      style={{
        background: "var(--paper-deep)",
        border: "1px solid var(--rule)",
      }}
    >
      {options.map((o, i) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            className="px-3.5 py-2 text-[13px]"
            style={{
              borderRight:
                i < options.length - 1 ? "1px solid var(--rule)" : "0",
              background: active ? "var(--ink)" : "transparent",
              color: active ? "var(--paper-deep)" : "var(--ink-muted)",
              cursor: "pointer",
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="hidden"
      />
      <span
        className="relative inline-block"
        style={{
          width: 36,
          height: 20,
          background: checked ? "var(--ink)" : "var(--paper-deep)",
          border: `1px solid ${checked ? "var(--ink)" : "var(--rule-strong)"}`,
        }}
      >
        <span
          className="absolute"
          style={{
            top: 2,
            left: 2,
            width: 14,
            height: 14,
            background: checked ? "var(--paper-deep)" : "var(--ink-muted)",
            transform: checked ? "translateX(16px)" : "translateX(0)",
            transition: "transform .12s, background .12s",
          }}
        />
      </span>
      <span className="text-[13px]" style={{ color: "var(--ink)" }}>
        {label}
      </span>
    </label>
  );
}

function SessionRow({
  device,
  meta,
  when,
  current = false,
  onRevoke,
}: {
  device: string;
  meta: string;
  when: string;
  current?: boolean;
  onRevoke?: () => void;
}) {
  return (
    <div
      className="grid items-center gap-5 py-3.5"
      style={{
        gridTemplateColumns: "1fr auto auto",
        borderBottom: "1px solid var(--rule)",
      }}
    >
      <div>
        <div
          className="text-[13.5px] font-medium"
          style={{ color: "var(--ink)" }}
        >
          {device}
        </div>
        <div
          className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.06em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          {meta}
        </div>
      </div>
      {current ? (
        <span
          className="font-mono text-[10.5px] uppercase tracking-[0.1em]"
          style={{ color: "var(--accent)" }}
        >
          This device
        </span>
      ) : (
        <button
          type="button"
          onClick={onRevoke}
          className="px-2.5 py-1 text-[12px]"
          style={{
            border: "1px solid var(--rule)",
            color: "var(--ink-muted)",
            background: "var(--paper-deep)",
          }}
        >
          Revoke
        </button>
      )}
      <span
        className="font-mono text-[11px]"
        style={{ color: "var(--ink-muted)" }}
      >
        {when}
      </span>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Empty home — first-run hero
// ───────────────────────────────────────────────────────────────────────────

function EmptyHomeHero({
  templates,
  onUpload,
  uploadDisabled,
  uploadError,
  onRetryUpload,
  onJumpToTemplates,
}: {
  templates: TemplateRecord[];
  onUpload: (f: File) => void;
  uploadDisabled: boolean;
  uploadError: string | null;
  onRetryUpload: () => void;
  onJumpToTemplates: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const teaser = templates.slice(0, 3);

  function pick(file: File | null | undefined) {
    if (!file) return;
    onUpload(file);
  }

  return (
    <main
      className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-10 py-10"
      style={{ minHeight: 0 }}
    >
      <section className="grid items-end gap-12 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p
            className="font-mono text-[10.5px] uppercase tracking-[0.18em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            First walkthrough · let&rsquo;s begin
          </p>
          <h1
            className="mt-2.5 text-[44px] font-medium leading-[1.04] tracking-[-0.025em]"
            style={{ color: "var(--ink)" }}
          >
            Drop in a plan,
            <br />
            pin what{" "}
            <em
              style={{
                fontStyle: "italic",
                color: "var(--accent)",
                fontWeight: 400,
              }}
            >
              matters
            </em>
            .
          </h1>
          <p
            className="mt-2.5 max-w-[50ch] text-[14.5px] leading-[1.5]"
            style={{ color: "var(--ink-soft)" }}
          >
            Walkthrough turns a floor plan into a working surface. Pin
            observations where you saw them, attach photos and audio, hand it
            off as a clean record.
          </p>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragEnter={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          className="relative flex min-h-0 flex-col items-center justify-center px-7 py-8 text-center transition-all"
          style={{
            border: `2px dashed ${over ? "var(--accent)" : "var(--rule-strong)"}`,
            background: over ? "var(--accent-tint)" : "var(--paper-deep)",
            cursor: uploadDisabled ? "not-allowed" : "pointer",
            opacity: uploadDisabled ? 0.6 : 1,
          }}
          data-testid="dropzone"
          data-variant="empty-home"
          data-state={over ? "dragging-over" : "idle"}
        >
          <div
            className="mb-3 flex h-11 w-11 items-center justify-center"
            style={{
              border: "1px solid var(--rule-strong)",
              color: "var(--ink-soft)",
            }}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-[22px] w-[22px]"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 16V4M12 4l-5 5M12 4l5 5" />
              <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
            </svg>
          </div>
          <h2
            className="mb-1 text-[18px] font-medium tracking-[-0.01em]"
            style={{ color: "var(--ink)" }}
          >
            Drop a floor plan to start
          </h2>
          <p
            className="m-0 text-[12.5px]"
            style={{ color: "var(--ink-muted)" }}
          >
            or click anywhere to choose from your device
          </p>
          <div
            className="mt-3.5 flex w-full justify-center gap-5 border-t pt-3.5 font-mono text-[10px] uppercase tracking-[0.1em]"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-muted)",
            }}
          >
            <span>PDF</span>
            <span>PNG / JPG</span>
            <span>HEIC</span>
            <span>Multi-page</span>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/png,image/jpeg,image/heic,image/heif"
            className="hidden"
            disabled={uploadDisabled}
            onChange={(e) => pick(e.target.files?.[0])}
          />
        </div>
      </section>

      {uploadError ? (
        <div
          role="alert"
          className="px-3 py-2 text-[13px]"
          style={{
            border: "1px solid var(--accent)",
            background: "var(--accent-tint)",
            color: "var(--ink)",
          }}
        >
          <span className="mr-2">{uploadError}</span>
          <button
            type="button"
            onClick={onRetryUpload}
            className="font-mono text-[11px] uppercase tracking-[0.08em]"
            style={{ color: "var(--accent)" }}
          >
            Retry →
          </button>
        </div>
      ) : null}

      <section
        className="grid gap-8 lg:grid-cols-[1.4fr_1fr]"
        style={{ minHeight: 0 }}
      >
        <div
          className="grid"
          style={{
            gridTemplateRows: "repeat(3, 1fr)",
            borderTop: "1px solid var(--rule)",
            borderBottom: "1px solid var(--rule)",
          }}
        >
          {[
            {
              num: "01 · Upload",
              title: "Drop a plan",
              body: "Single file or multi-page PDF. Each page becomes a sheet in the rail.",
            },
            {
              num: "02 · Walk",
              title: "Pin in place",
              body: "On the field app, tap where you are. Photos, audio, and notes attach to that spot. Works offline.",
            },
            {
              num: "03 · Hand off",
              title: "Share the record",
              body: "Read-only link with expiry, or export the full report as PDF.",
            },
          ].map((step, i) => (
            <div
              key={step.num}
              className="grid items-start gap-4 py-3.5"
              style={{
                gridTemplateColumns: "120px 1fr",
                borderBottom: i < 2 ? "1px solid var(--rule)" : "0",
              }}
            >
              <span
                className="pt-0.5 font-mono text-[10.5px] uppercase tracking-[0.14em]"
                style={{ color: "var(--accent)" }}
              >
                {step.num}
              </span>
              <div>
                <h3
                  className="mb-0.5 text-[14px] font-medium tracking-[-0.005em]"
                  style={{ color: "var(--ink)" }}
                >
                  {step.title}
                </h3>
                <p
                  className="m-0 text-[12.5px] leading-[1.45]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {step.body}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex min-h-0 flex-col gap-2.5">
          <div className="flex items-baseline justify-between gap-4">
            <h3
              className="m-0 text-[14px] font-medium tracking-[-0.005em]"
              style={{ color: "var(--ink)" }}
            >
              Or start from a template
            </h3>
            <button
              type="button"
              onClick={onJumpToTemplates}
              className="font-mono text-[10.5px] uppercase tracking-[0.12em]"
              style={{ color: "var(--ink-muted)" }}
            >
              All templates →
            </button>
          </div>

          {teaser.length === 0 ? (
            <div
              className="border border-dashed py-10 text-center text-[13px]"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-muted)",
              }}
            >
              No templates yet — make one in the Templates tab.
            </div>
          ) : (
            <div
              className="grid gap-2"
              style={{
                gridTemplateRows: `repeat(${teaser.length}, 1fr)`,
              }}
            >
              {teaser.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={onJumpToTemplates}
                  className="grid items-center gap-3.5 px-3.5 py-3 text-left transition-colors"
                  style={{
                    gridTemplateColumns: "90px 1fr auto",
                    border: "1px solid var(--rule)",
                    background: "var(--paper)",
                  }}
                >
                  <span
                    className="font-mono text-[9.5px] uppercase tracking-[0.14em]"
                    style={{ color: "var(--ink-quiet)" }}
                  >
                    {t.description?.split(" ")[0] ?? "Template"}
                  </span>
                  <h4
                    className="m-0 truncate text-[13.5px] font-medium"
                    style={{ color: "var(--ink)" }}
                  >
                    {t.name}
                  </h4>
                  <span
                    className="font-mono text-[10.5px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {t.nodeTypes.length === 0
                      ? "Empty"
                      : `${t.nodeTypes.length} nodes`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
