"use client";

import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";
import {
  cardFacts,
  fmtDuration,
  fmtFileType,
  fmtUpdated,
} from "./home-formatters";
import type { Walkthrough } from "./home-types";

export function WalkthroughCard({
  w,
  updatedAtReferenceTimeMs,
  layout,
  selectMode,
  selected,
  onClick,
  onOpenIntent,
  onOpenMenu,
}: {
  w: Walkthrough;
  updatedAtReferenceTimeMs: number;
  layout: "list" | "grid";
  selectMode: boolean;
  selected: boolean;
  onClick: () => void;
  /** Hover, press or focus: a hint that this card is about to be opened. */
  onOpenIntent?: () => void;
  /** Open this walkthrough's actions at a screen point. */
  onOpenMenu?: (at: { x: number; y: number; touch: boolean }) => void;
}) {
  const intentProps = useOpenIntent(onOpenIntent);
  const isSynced = w.status === "synced";
  const statusLabel = isSynced ? "Synced" : "Draft";
  const fileType = fmtFileType(w.stats?.fileFormat);
  const facts = cardFacts(w.stats);
  const floors = w.stats?.floors ?? 0;
  const nodes = w.stats?.nodes ?? 0;
  const photos = w.stats?.photos ?? 0;
  const audio = fmtDuration(w.stats?.audioMs ?? 0);
  const isSelected = selectMode && selected;
  const showMenu = Boolean(onOpenMenu) && !selectMode;
  const onContextMenu = showMenu
    ? (event: MouseEvent<HTMLButtonElement>) => {
        event.preventDefault();
        onOpenMenu?.({ x: event.clientX, y: event.clientY, touch: false });
      }
    : undefined;
  const moreButton = showMenu ? (
    <MoreButton
      name={w.name}
      placement={layout}
      onOpen={(at) => onOpenMenu?.(at)}
    />
  ) : null;

  if (layout === "grid") {
    return (
      <div className="group relative flex">
      <button
        type="button"
        onClick={onClick}
        {...intentProps}
        onContextMenu={onContextMenu}
        data-walkthrough-card={w.id}
        aria-pressed={selectMode ? selected : undefined}
        className="relative flex w-full flex-col overflow-hidden rounded-[2px] border text-left transition-colors"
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
        </div>
        <div className="px-4 py-3.5">
          <h3
            className="truncate text-[14px] font-medium leading-snug"
            style={{ color: "var(--ink)" }}
          >
            {w.name}
          </h3>
          {w.address ? (
            <p
              className="mt-0.5 truncate text-[12px]"
              style={{ color: "var(--ink-muted)" }}
            >
              {w.address}
            </p>
          ) : null}
          {/* Status and file type sit here, not on the thumbnail, where they
              fought the plan's own text and the select tick box. */}
          <div
            className="mt-2 flex items-center gap-1.5 text-[12px]"
            style={{ color: "var(--ink-muted)" }}
          >
            <span
              className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ background: isSynced ? "var(--ok)" : "var(--accent)" }}
            />
            <span className="truncate">
              {[statusLabel, fileType === "—" ? null : fileType, ...facts]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <span
              className="ml-auto shrink-0 pl-2"
              style={{ color: "var(--ink-quiet)" }}
            >
              {fmtUpdated(w.updated_at, updatedAtReferenceTimeMs)}
            </span>
          </div>
        </div>
      </button>
      {moreButton}
      </div>
    );
  }

  // List
  return (
    <div className="group relative grid">
    <button
      type="button"
      onClick={onClick}
      {...intentProps}
      onContextMenu={onContextMenu}
      data-walkthrough-card={w.id}
      aria-pressed={selectMode ? selected : undefined}
      // A row of the list: the thumbnail runs edge to edge, with no margin
      // round it, and the list draws the line between rows.
      className={`relative grid grid-cols-[128px_1fr_auto] items-center gap-5 pr-4 text-left transition-colors max-sm:grid-cols-[72px_1fr] max-sm:gap-3 max-sm:pr-3 ${showMenu ? "pr-14" : ""}`}
      style={{
        background: isSelected ? "var(--accent-bg)" : "var(--paper)",
      }}
    >
      {selectMode ? <SelectCheckbox checked={isSelected} inline /> : null}
      <div
        className="relative min-h-24 w-[128px] self-stretch overflow-hidden border-r max-sm:min-h-[72px] max-sm:w-[72px]"
        style={{
          background: "var(--paper-deep)",
          borderColor: "var(--rule)",
        }}
      >
        {/* The picture fills the cell whatever the page's shape; a tall page
            shows its top. */}
        <div className="absolute inset-0 [&>*]:h-full! [&>*]:aspect-auto! [&_img]:object-cover! [&_img]:object-top!">
          <WalkthroughThumbnail
            walkthroughId={w.id}
            thumbnail={w.thumbnail}
          />
        </div>
      </div>
      <div className="min-w-0 py-4 max-sm:py-3">
        <div className="flex items-baseline gap-3">
          <h3
            className="truncate text-[15px] font-medium"
            style={{ color: "var(--ink)" }}
          >
            {w.name}
          </h3>
          {fileType === "—" ? null : (
            <span
              className="shrink-0 font-mono text-[10px] uppercase tracking-[0.08em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              {fileType}
            </span>
          )}
        </div>
        {w.address ? (
          <p
            className="mt-0.5 truncate text-[13px]"
            style={{ color: "var(--ink-muted)" }}
          >
            {w.address}
          </p>
        ) : null}
        {/* The status column is hidden on a phone; its facts move here. */}
        <p
          className="mt-0.5 hidden items-center gap-1.5 text-[12px] max-sm:flex"
          style={{ color: "var(--ink-quiet)" }}
        >
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{ background: isSynced ? "var(--ok)" : "var(--accent)" }}
          />
          {statusLabel} · {fmtUpdated(w.updated_at, updatedAtReferenceTimeMs)}
        </p>
        <dl
          className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 font-mono text-[11px] max-sm:mt-2 max-sm:gap-x-3"
          style={{ color: "var(--ink-muted)" }}
        >
          <Stat label={floors === 1 ? "plan" : "plans"} value={floors} />
          <Stat label={nodes === 1 ? "node" : "nodes"} value={nodes} />
          <Stat label={photos === 1 ? "photo" : "photos"} value={photos} />
          {audio === "—" ? null : <Stat label="audio" value={audio} />}
        </dl>
      </div>
      <div className="flex flex-col items-end gap-2 max-sm:hidden">
        <span
          className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em]"
          style={{ color: isSynced ? "var(--ok)" : "var(--accent)" }}
        >
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{ background: isSynced ? "var(--ok)" : "var(--accent)" }}
          />
          {statusLabel}
        </span>
        <span className="text-[12px]" style={{ color: "var(--ink-quiet)" }}>
          {fmtUpdated(w.updated_at, updatedAtReferenceTimeMs)}
        </span>
      </div>
    </button>
    {moreButton}
    </div>
  );
}

/**
 * The ⋯ button. It sits beside the card button (a button cannot hold
 * another), shows on hover or focus with a mouse and always on touch.
 */
function MoreButton({
  name,
  placement,
  onOpen,
}: {
  name: string;
  placement: "list" | "grid";
  onOpen: (at: { x: number; y: number; touch: boolean }) => void;
}) {
  const touchRef = useRef(false);
  return (
    <button
      type="button"
      aria-label={`More actions for ${name}`}
      aria-haspopup="menu"
      data-testid="walkthrough-card-more"
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        touchRef.current = event.pointerType === "touch";
      }}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        onOpen({ x: rect.right - 180, y: rect.bottom + 4, touch: touchRef.current });
      }}
      className={`absolute z-10 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[2px] border bg-[var(--paper-overlay)] opacity-0 transition-opacity hover:bg-[var(--bg-elev-3)] active:bg-[var(--state-pressed)] focus-visible:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100 pointer-coarse:h-10 pointer-coarse:w-10 pointer-coarse:opacity-100 ${
        placement === "grid" ? "right-2 top-2" : "right-3 top-1/2 -translate-y-1/2"
      }`}
      style={{
        borderColor: "var(--rule-strong)",
        color: "var(--ink-soft)",
      }}
    >
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
        <circle cx="3.5" cy="8" r="1.4" />
        <circle cx="8" cy="8" r="1.4" />
        <circle cx="12.5" cy="8" r="1.4" />
      </svg>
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
        borderColor: checked ? "var(--accent)" : "var(--edge)",
        background: checked ? "var(--accent)" : "var(--paper)",
        color: checked ? "var(--on-accent)" : "transparent",
        // Lifts the box off a white plan thumbnail.
        boxShadow: "0 1px 3px rgba(0, 0, 0, 0.35)",
        // inline left/top tweak for the list layout's thumb position
        ...(inline ? { left: 8, top: 8 } : {}),
      }}
    >
      ✓
    </span>
  );
}

// A pointer resting on a card for a moment, a press, or keyboard focus. A
// pointer sweeping across the grid does not count.
const HOVER_INTENT_DELAY_MS = 90;

function useOpenIntent(onOpenIntent: (() => void) | undefined) {
  const timerRef = useRef<number | null>(null);
  const callbackRef = useRef(onOpenIntent);
  useEffect(() => {
    callbackRef.current = onOpenIntent;
  });
  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );
  const clear = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };
  const fire = () => {
    clear();
    callbackRef.current?.();
  };
  return {
    onPointerEnter: () => {
      if (timerRef.current !== null) return;
      timerRef.current = window.setTimeout(fire, HOVER_INTENT_DELAY_MS);
    },
    onPointerLeave: clear,
    onPointerDown: fire,
    onFocus: fire,
  };
}
