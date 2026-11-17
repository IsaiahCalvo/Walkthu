"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { TemplateRecord } from "@/lib/walkthroughs";
import type { Walkthrough } from "./home-types";
import { EmptyHomeHero } from "./empty-home-hero";
import { NewWalkthroughPanel } from "./new-walkthrough-panel";
import { WalkthroughCard } from "./walkthrough-card";
import { warmWalkthroughOpen } from "@/lib/walkthrough-open-warmup";
import {
  WalkthroughCardMenu,
  type WalkthroughCardAction,
  type WalkthroughCardMenuState,
} from "./walkthrough-card-menu";

export function HomeIndex({
  initialUpdatedAtReferenceTimeMs,
  walkthroughs,
  templates,
  selectMode,
  selectedIds,
  deleteError,
  actionNotice = null,
  onToggleSelect,
  onOpenWalkthrough,
  onEnterSelectMode,
  onExitSelectMode,
  onDeleteSelected,
  onShareSelected,
  onWalkthroughAction,
  hasMoreWalkthroughs,
  isLoadingMoreWalkthroughs,
  loadMoreWalkthroughsError,
  onLoadMoreWalkthroughs,
  onJumpToTemplates,
  onUpload,
  uploadDisabled,
  uploadError,
  onRetryUpload,
}: {
  initialUpdatedAtReferenceTimeMs: number;
  walkthroughs: Walkthrough[];
  templates: TemplateRecord[];
  selectMode: boolean;
  selectedIds: Set<string>;
  deleteError: string | null;
  /** Progress or a failure from a walkthrough's menu action, such as Duplicate. */
  actionNotice?: { kind: "busy" | "error"; text: string } | null;
  onToggleSelect: (id: string) => void;
  onOpenWalkthrough: (id: string, name: string) => void;
  onEnterSelectMode: () => void;
  onExitSelectMode: () => void;
  onDeleteSelected: () => void;
  onShareSelected: () => void;
  /** One walkthrough's ⋯ / right-click menu. Without it cards show no menu. */
  onWalkthroughAction?: (action: WalkthroughCardAction, walkthrough: Walkthrough) => void;
  hasMoreWalkthroughs: boolean;
  isLoadingMoreWalkthroughs: boolean;
  loadMoreWalkthroughsError: string | null;
  onLoadMoreWalkthroughs: () => void;
  onJumpToTemplates: () => void;
  onUpload: (f: File) => void;
  uploadDisabled: boolean;
  uploadError: string | null;
  onRetryUpload: () => void;
}) {
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "synced" | "draft">("all");
  const [cardMenu, setCardMenu] = useState<WalkthroughCardMenuState | null>(null);
  const closeCardMenu = useCallback(() => setCardMenu(null), []);
  const openCardMenu = onWalkthroughAction
    ? (walkthroughId: string) =>
        (at: { x: number; y: number; touch: boolean }) =>
          setCardMenu({ walkthroughId, ...at })
    : null;
  // The server serializes one request-scoped clock value, so SSR and hydration
  // use the same relative-date thresholds. Refresh only after hydration.
  const [updatedAtReferenceTimeMs, setUpdatedAtReferenceTimeMs] = useState(
    initialUpdatedAtReferenceTimeMs,
  );

  useEffect(() => {
    let cancelled = false;
    const refreshTime = () => {
      if (!cancelled) setUpdatedAtReferenceTimeMs(Date.now());
    };
    queueMicrotask(refreshTime);
    const timer = window.setInterval(refreshTime, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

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
    <main className="mx-auto min-h-0 w-full max-w-[1240px] flex-1 overflow-y-auto px-10 py-10 max-sm:px-4 max-sm:py-6 [@media(max-height:500px)]:py-6">
      <header
        className="flex items-end justify-between gap-6 border-b pb-8 max-sm:flex-wrap max-sm:gap-4 max-sm:pb-6 [@media(max-height:500px)]:pb-5"
        style={{ borderColor: "var(--rule)" }}
      >
        <div>
          <p
            className="font-mono text-[11px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            Index · {walkthroughs.length}
            {hasMoreWalkthroughs ? "+" : ""} walkthrough
            {walkthroughs.length === 1 ? "" : "s"}
          </p>
          <h1
            className="mt-2 text-[44px] font-medium leading-[1.05] tracking-[-0.025em] max-sm:text-[32px] [@media(max-height:500px)]:text-[28px]"
            style={{ color: "var(--ink)" }}
          >
            Your walkthroughs
          </h1>
          <p
            className="mt-3 max-w-[52ch] text-[14px]"
            style={{ color: "var(--ink-muted)" }}
          >
            {isEmpty
              ? "Drop a floor plan "
              : "Open one to keep working, or drop a new floor plan "}
            {/* The drop panel sits below the list until the lg breakpoint. */}
            <span className="max-lg:hidden">on the right</span>
            <span className="hidden max-lg:inline">below</span>
            {isEmpty ? " to start your first one." : " to start fresh."}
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
                    boxShadow: "0 0 18px rgba(var(--viewer-accent-rgb), 0.18)",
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
      {actionNotice ? (
        <div
          role={actionNotice.kind === "error" ? "alert" : "status"}
          data-testid="home-action-notice"
          className="mt-4 rounded-[2px] border px-3 py-2 text-[13px]"
          style={{
            borderColor: actionNotice.kind === "error" ? "var(--accent)" : "var(--rule)",
            background: actionNotice.kind === "error" ? "var(--accent-tint)" : "transparent",
            color: actionNotice.kind === "error" ? "var(--ink)" : "var(--ink-muted)",
          }}
        >
          {actionNotice.text}
        </div>
      ) : null}

      <div className="mt-8 grid gap-10 max-sm:mt-6 lg:grid-cols-[1fr_360px]">
        <section className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 pb-4">
            <div className="relative max-w-[360px] flex-1 max-sm:max-w-none max-sm:basis-full">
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
            <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
              {filtered.map((w) => (
                <WalkthroughCard
                  key={w.id}
                  w={w}
                  updatedAtReferenceTimeMs={updatedAtReferenceTimeMs}
                  layout="grid"
                  selectMode={selectMode}
                  selected={selectedIds.has(w.id)}
                  onOpenMenu={openCardMenu?.(w.id)}
                  onClick={() =>
                    selectMode
                      ? onToggleSelect(w.id)
                      : onOpenWalkthrough(w.id, w.name)
                  }
                  onOpenIntent={
                    selectMode ? undefined : () => warmWalkthroughOpen(w.id)
                  }
                />
              ))}
            </div>
          ) : (
            <div
              className="grid divide-y divide-[var(--rule)] overflow-hidden rounded-[2px] border"
              style={{ borderColor: "var(--rule)" }}
            >
              {filtered.map((w) => (
                <WalkthroughCard
                  key={w.id}
                  w={w}
                  updatedAtReferenceTimeMs={updatedAtReferenceTimeMs}
                  layout="list"
                  selectMode={selectMode}
                  selected={selectedIds.has(w.id)}
                  onOpenMenu={openCardMenu?.(w.id)}
                  onClick={() =>
                    selectMode
                      ? onToggleSelect(w.id)
                      : onOpenWalkthrough(w.id, w.name)
                  }
                  onOpenIntent={
                    selectMode ? undefined : () => warmWalkthroughOpen(w.id)
                  }
                />
              ))}
            </div>
          )}

          {hasMoreWalkthroughs || loadMoreWalkthroughsError ? (
            <div
              className="mt-6 flex items-center justify-between gap-3 border-t pt-5"
              style={{ borderColor: "var(--rule)" }}
            >
              {loadMoreWalkthroughsError ? (
                <p
                  role="alert"
                  className="text-[13px]"
                  style={{ color: "var(--accent)" }}
                >
                  {loadMoreWalkthroughsError}
                </p>
              ) : (
                <span />
              )}
              {hasMoreWalkthroughs ? (
                <button
                  type="button"
                  onClick={onLoadMoreWalkthroughs}
                  disabled={isLoadingMoreWalkthroughs}
                  className="ml-auto rounded-[2px] border px-3 py-1.5 text-[12.5px] transition-opacity disabled:opacity-50"
                  style={{
                    borderColor: "var(--rule-strong)",
                    color: "var(--ink)",
                  }}
                >
                  {isLoadingMoreWalkthroughs ? "Loading..." : "Load more"}
                </button>
              ) : null}
            </div>
          ) : null}
        </section>

        <NewWalkthroughPanel
          onUpload={onUpload}
          disabled={uploadDisabled}
          uploadError={uploadError}
          onRetry={onRetryUpload}
        />
      </div>
      {cardMenu && onWalkthroughAction ? (
        <WalkthroughCardMenu
          menu={cardMenu}
          onClose={closeCardMenu}
          onAction={(action, id) => {
            const walkthrough = walkthroughs.find((item) => item.id === id);
            if (walkthrough) onWalkthroughAction(action, walkthrough);
          }}
        />
      ) : null}
    </main>
  );
}
