"use client";

import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";
import {
  fmtDuration,
  fmtFileType,
  fmtUpdated,
  statOrDash,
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
  const floors = statOrDash(w.stats?.floors);
  const nodes = statOrDash(w.stats?.nodes);
  const photos = statOrDash(w.stats?.photos);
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
          <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ background: isSynced ? "var(--ok)" : "var(--accent)" }}
            />
            <span
              className="font-mono text-[10px] uppercase tracking-[0.08em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              {statusLabel}
            </span>
          </div>
          <div
            className={`absolute top-2.5 rounded-[2px] px-1.5 py-0.5 font-mono ${showMenu ? "right-12" : "right-2.5"} text-[10px] uppercase tracking-[0.08em] backdrop-blur`}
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
            <span>{floors}pl</span>
            <span>{nodes}n</span>
            <span>{photos}px</span>
            <span>{audio}</span>
            <span
              className="ml-auto lowercase tracking-normal"
              style={{ color: "var(--ink-muted)" }}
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
      className={`relative grid grid-cols-[128px_1fr_auto] items-center gap-5 rounded-[2px] border px-4 py-4 text-left transition-colors max-sm:grid-cols-[72px_1fr] max-sm:gap-3 max-sm:px-3 max-sm:py-3 ${showMenu ? "pr-14" : ""}`}
      style={{
        background: "var(--paper)",
        borderColor: isSelected ? "var(--accent)" : "var(--rule)",
      }}
    >
      {selectMode ? <SelectCheckbox checked={isSelected} inline /> : null}
      <div
        className="relative flex w-[128px] items-center justify-center overflow-hidden rounded-[2px] border max-sm:w-[72px]"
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
          <Stat label="plans" value={floors} />
          <Stat label="nodes" value={nodes} />
          <Stat label="photos" value={photos} />
          <Stat label="audio" value={audio} />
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
      className={`absolute z-10 inline-flex h-8 w-8 items-center justify-center rounded-[2px] border opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100 pointer-coarse:h-10 pointer-coarse:w-10 pointer-coarse:opacity-100 ${
        placement === "grid" ? "right-2 top-2" : "right-3 top-1/2 -translate-y-1/2"
      }`}
      style={{
        background: "var(--paper-overlay)",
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
        borderColor: checked ? "var(--accent)" : "var(--rule-strong)",
        background: checked ? "var(--accent)" : "var(--paper)",
        color: checked ? "white" : "transparent",
        boxShadow: checked
          ? "0 0 0 2px rgba(var(--viewer-accent-rgb), 0.22), 0 0 18px rgba(var(--viewer-accent-rgb), 0.5)"
          : "none",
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
