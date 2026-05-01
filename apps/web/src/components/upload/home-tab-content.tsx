"use client";

import {
  type CSSProperties,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { deriveWalkthroughName } from "@walkthrough/shared";
import { UploadProgressOverlay } from "./upload-progress-overlay";
import { TemplatesPanel } from "./templates-panel";
import { FloorPlanThumb, kindForId } from "./floor-plan-thumb";
import { uploadAndCreateWalkthrough } from "@/lib/upload-flow";
import { deleteWalkthroughsAction } from "@/app/actions";
import type { TemplateRecord } from "@/lib/walkthroughs";

type Walkthrough = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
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

export function HomeTabContent({
  walkthroughs,
  templates,
}: {
  user: { id: string; email: string | null };
  walkthroughs: Walkthrough[];
  templates: TemplateRecord[];
}) {
  const [selected, setSelected] = useState<File | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "in-flight" | "opening" | "error"
  >("idle");
  const [percent, setPercent] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [, startDeleteTransition] = useTransition();
  const router = useRouter();

  const [homeSection, setHomeSection] = useState<"home" | "templates">("home");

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
        walkthroughCount={walkthroughs.length}
      />

      {homeSection === "templates" ? (
        <main className="min-h-0 flex-1 overflow-y-auto">
          <TemplatesPanel templates={templates} />
        </main>
      ) : (
        <HomeIndex
          walkthroughs={walkthroughs}
          selectMode={selectMode}
          selectedIds={selectedIds}
          deleteError={deleteError}
          onToggleSelect={toggleSelected}
          onOpenWalkthrough={openWalkthroughTab}
          onEnterSelectMode={() => setSelectMode(true)}
          onExitSelectMode={exitSelectMode}
          onDeleteSelected={handleDeleteSelected}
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
      )}

      {(phase === "in-flight" || phase === "opening") && selected ? (
        <UploadProgressOverlay
          derivedName={deriveWalkthroughName({ fileName: selected.name })}
          percent={percent}
          phase={phase === "opening" ? "opening" : "uploading"}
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
  section: "home" | "templates";
  onChange: (s: "home" | "templates") => void;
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
    </nav>
  );
}

function HomeIndex({
  walkthroughs,
  selectMode,
  selectedIds,
  deleteError,
  onToggleSelect,
  onOpenWalkthrough,
  onEnterSelectMode,
  onExitSelectMode,
  onDeleteSelected,
  onUpload,
  uploadDisabled,
  uploadError,
  onRetryUpload,
}: {
  walkthroughs: Walkthrough[];
  selectMode: boolean;
  selectedIds: Set<string>;
  deleteError: string | null;
  onToggleSelect: (id: string) => void;
  onOpenWalkthrough: (id: string, name: string) => void;
  onEnterSelectMode: () => void;
  onExitSelectMode: () => void;
  onDeleteSelected: () => void;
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
              <button
                type="button"
                data-testid="delete-selected-button"
                onClick={onDeleteSelected}
                className="rounded-[2px] px-3 py-1.5 text-[12.5px] font-medium"
                style={{
                  background: "var(--accent-tint)",
                  color: "var(--accent)",
                  border: "1px solid var(--accent)",
                }}
              >
                Delete ({selectedCount})
              </button>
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
  const kind = kindForId(w.id);
  const fileType = "—"; // unknown until floor-plan asset surfaces it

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
          borderColor: selected ? "var(--ink)" : "var(--rule)",
        }}
      >
        {selectMode ? <SelectCheckbox checked={selected} /> : null}
        <div
          className="relative aspect-[4/3] overflow-hidden border-b"
          style={{
            background: "var(--paper-deep)",
            borderColor: "var(--rule)",
          }}
        >
          <div
            className="absolute inset-0 flex items-center justify-center"
            style={{ color: "var(--rule-strong)" }}
          >
            <FloorPlanThumb kind={kind} className="h-[80%] w-[60%]" />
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
            <span>—fl</span>
            <span>—n</span>
            <span>—px</span>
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
      className="group relative grid grid-cols-[88px_1fr_auto] items-center gap-5 rounded-[2px] border px-4 py-4 text-left transition-colors"
      style={{
        background: "var(--paper)",
        borderColor: selected ? "var(--ink)" : "var(--rule)",
      }}
    >
      {selectMode ? <SelectCheckbox checked={selected} inline /> : null}
      <div
        className="relative flex h-[110px] w-[88px] items-center justify-center overflow-hidden rounded-[2px] border"
        style={{
          background: "var(--paper-deep)",
          borderColor: "var(--rule)",
          color: "var(--rule-strong)",
        }}
      >
        <FloorPlanThumb kind={kind} className="h-[88%] w-[78%]" />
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
          <Stat label="floors" value="—" />
          <Stat label="nodes" value="—" />
          <Stat label="photos" value="—" />
          <Stat label="audio" value="—" />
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
        borderColor: checked ? "var(--ink)" : "var(--rule-strong)",
        background: checked ? "var(--ink)" : "var(--paper)",
        color: checked ? "var(--paper)" : "transparent",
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

        <div
          className="border-t px-5 py-4"
          style={{
            background: "var(--paper-deep)",
            borderColor: "var(--rule)",
          }}
        >
          <p
            className="font-mono text-[10px] uppercase tracking-[0.12em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            What happens next
          </p>
          <ol
            className="mt-2 space-y-1 text-[12.5px]"
            style={{ color: "var(--ink-muted)" }}
          >
            <li className="flex gap-2">
              <span className="font-mono" style={{ color: "var(--ink-quiet)" }}>
                1.
              </span>
              <span>Walkthrough is named from your file.</span>
            </li>
            <li className="flex gap-2">
              <span className="font-mono" style={{ color: "var(--ink-quiet)" }}>
                2.
              </span>
              <span>Open it like a PDF and start placing pins.</span>
            </li>
            <li className="flex gap-2">
              <span className="font-mono" style={{ color: "var(--ink-quiet)" }}>
                3.
              </span>
              <span>Rename or add an address anytime.</span>
            </li>
          </ol>
        </div>
      </div>
    </aside>
  );
}
