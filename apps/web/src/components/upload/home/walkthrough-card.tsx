"use client";

import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";
import {
  cardFacts,
  fmtDuration,
  fmtFileType,
  fmtUpdated,
} from "./home-formatters";
import type { Walkthrough } from "./home-types";
import { walkthroughStatusDot, walkthroughStatusHint, walkthroughStatusLabel } from "./walkthrough-status";
import { LIST_COLUMNS, LIST_COLUMNS_PREVIEW } from "./home-control-classes";

export function WalkthroughCard({
  w,
  updatedAtReferenceTimeMs,
  layout,
  selectMode,
  selected,
  picked = false,
  compact = false,
  onClick,
  onOpen,
  onOpenIntent,
  onOpenMenu,
}: {
  w: Walkthrough;
  updatedAtReferenceTimeMs: number;
  layout: "list" | "grid";
  selectMode: boolean;
  selected: boolean;
  /** The one shown in the Preview pane: it takes the selected fill. */
  picked?: boolean;
  /** The Preview pane is open beside the list: the count columns step
   * aside for it (they show in the pane), as Survey drops Size. */
  compact?: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  /** Double-click or Enter: open it, whatever a single click does. */
  onOpen?: () => void;
  /** Hover, press or focus: a hint that this card is about to be opened. */
  onOpenIntent?: () => void;
  /** Open this walkthrough's actions at a screen point. */
  onOpenMenu?: (at: { x: number; y: number; touch: boolean }) => void;
}) {
  const intentProps = useOpenIntent(onOpenIntent);
  const statusLabel = walkthroughStatusLabel(w.status);
  const fileType = fmtFileType(w.stats?.fileFormat);
  const facts = cardFacts(w.stats);
  const floors = w.stats?.floors ?? 0;
  const nodes = w.stats?.nodes ?? 0;
  const photos = w.stats?.photos ?? 0;
  const audio = fmtDuration(w.stats?.audioMs ?? 0);
  const isSelected = selectMode && selected;
  const filled = isSelected || (!selectMode && picked);
  const openProps = onOpen && !selectMode
    ? {
        onDoubleClick: () => onOpen(),
        onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
          if (event.key !== "Enter" || event.defaultPrevented) return;
          event.preventDefault();
          onOpen();
        },
      }
    : {};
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
      <div className="group relative flex self-start" data-home-card={w.id}>
      <button
        type="button"
        onClick={onClick}
        {...openProps}
        {...intentProps}
        onContextMenu={onContextMenu}
        data-walkthrough-card={w.id}
        data-picked={!selectMode && picked ? "true" : undefined}
        aria-pressed={selectMode ? selected : undefined}
        className="relative flex w-full flex-col overflow-hidden rounded-[8px] border text-left transition-colors"
        style={{
          background: filled ? "var(--bg-elev-3)" : "var(--paper)",
          borderColor: isSelected ? "var(--accent)" : "var(--rule)",
        }}
      >
        {selectMode ? <SelectCheckbox checked={isSelected} /> : null}
        {/* One shape for every card, so a tall page doesn't stretch its row;
            the picture fills it and shows the page's top. */}
        <div
          className="relative aspect-[4/3] w-full overflow-hidden border-b"
          style={{
            background: "var(--paper-deep)",
            borderColor: "var(--rule)",
          }}
        >
          <div className="absolute inset-0 [&>*]:h-full! [&>*]:aspect-auto! [&_img]:object-cover! [&_img]:object-top!">
            <WalkthroughThumbnail
              walkthroughId={w.id}
              thumbnail={w.thumbnail}
            />
          </div>
        </div>
        <div className="px-3 py-2.5">
          <h3
            className="truncate text-[13px] font-semibold leading-[1.4]"
            style={{ color: "var(--ink)" }}
          >
            {w.name}
          </h3>
          {w.address ? (
            <p
              className="truncate text-[12px] leading-[1.4]"
              style={{ color: "var(--ink-muted)" }}
            >
              {w.address}
            </p>
          ) : null}
          {/* Status and file type sit here, not on the thumbnail, where they
              fought the plan's own text and the select tick box. */}
          <div
            className="mt-1 flex items-center gap-1.5 text-[12px] leading-[1.4]"
            style={{ color: "var(--ink-muted)" }}
          >
            <StatusDot status={w.status} />
            <span className="truncate">{statusLabel}</span>
            <span className="ml-auto shrink-0 pl-2">
              {fmtUpdated(w.updated_at, updatedAtReferenceTimeMs)}
            </span>
          </div>
          {/* The counts get their own line: beside the status and date a
              narrow card cut them to "1 no…". */}
          <p
            className="truncate text-[12px] leading-[1.4]"
            style={{ color: "var(--ink-muted)" }}
          >
            {[fileType === "—" ? null : fileType, ...facts]
              .filter(Boolean)
              .join(" · ") || "\u00a0"}
          </p>
        </div>
      </button>
      {moreButton}
      </div>
    );
  }

  // List: one row of Survey's ledger (KAL-789). The thumbnail runs edge to
  // edge in its cell, with no margin round it, and the list draws the line
  // between rows.
  return (
    <div className="group relative grid" data-home-card={w.id}>
    <button
      type="button"
      onClick={onClick}
      {...openProps}
      {...intentProps}
      onContextMenu={onContextMenu}
      data-walkthrough-card={w.id}
      data-picked={!selectMode && picked ? "true" : undefined}
      aria-pressed={selectMode ? selected : undefined}
      className={`relative grid h-[62px] items-center text-left transition-colors ${LIST_COLUMNS} ${compact ? LIST_COLUMNS_PREVIEW : ""}`}
      style={{
        background: filled ? "var(--bg-elev-3)" : "transparent",
      }}
    >
      {selectMode ? <SelectCheckbox checked={isSelected} inline /> : null}
      <div
        className="relative h-full overflow-hidden border-r"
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
      <div className="min-w-0 px-3">
        <h3
          className="truncate text-[13px] font-semibold leading-[1.4]"
          style={{ color: "var(--ink)" }}
        >
          {w.name}
        </h3>
        <p
          className="truncate text-[12px] leading-[1.4] max-sm:hidden"
          style={{ color: "var(--ink-muted)" }}
        >
          {w.address ||
            [fileType === "—" ? null : fileType, `${floors} ${floors === 1 ? "plan" : "plans"}`]
              .filter(Boolean)
              .join(" · ")}
        </p>
        {/* The facts columns are hidden on a phone; the main ones move here. */}
        <p
          className="hidden items-center gap-1.5 truncate text-[12px] leading-[1.4] max-sm:flex"
          style={{ color: "var(--ink-muted)" }}
        >
          <StatusDot status={w.status} />
          {statusLabel} · {nodes} {nodes === 1 ? "node" : "nodes"} ·{" "}
          {fmtUpdated(w.updated_at, updatedAtReferenceTimeMs)}
        </p>
      </div>
      <span
        className="flex items-center gap-1.5 text-[12px] max-sm:hidden"
        style={{ color: "var(--ink-soft)" }}
        title={walkthroughStatusHint(w.status)}
      >
        <StatusDot status={w.status} />
        {statusLabel}
      </span>
      <Fact value={nodes} compact={compact} />
      <Fact value={photos} compact={compact} />
      <Fact value={audio} compact={compact} />
      <span
        className="truncate text-[12px] max-sm:hidden"
        style={{ color: "var(--ink-soft)" }}
      >
        {fmtUpdated(w.updated_at, updatedAtReferenceTimeMs)}
      </span>
      <span aria-hidden="true" />
    </button>
    {moreButton}
    </div>
  );
}

/**
 * The list's columns, shared with the column heads in HomeIndex: thumbnail,
 * name, status, nodes, photos, audio, last edited, and room for the ⋯ button.
 */
export { LIST_COLUMNS };

function StatusDot({ status }: { status: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
      style={{ background: walkthroughStatusDot(status) }}
    />
  );
}

function Fact({ value, compact = false }: { value: string | number; compact?: boolean }) {
  const empty = value === 0 || value === "—";
  return (
    <span
      className={`text-[12px] tabular-nums max-sm:hidden ${compact ? "md:hidden" : ""}`}
      style={{ color: empty ? "var(--ink-muted)" : "var(--ink-soft)" }}
    >
      {value}
    </span>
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
      className={`absolute z-10 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100 pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] pointer-coarse:opacity-100 max-sm:h-11 max-sm:w-11 max-sm:min-h-[44px] max-sm:min-w-[44px] max-sm:opacity-100 ${
        placement === "grid"
          ? "right-2 top-2 border border-[var(--rule)] bg-[var(--paper-overlay)]"
          : "right-2 top-1/2 -translate-y-1/2 max-sm:right-0"
      }`}
      style={{ color: "var(--ink-muted)" }}
    >
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
        <circle cx="3.5" cy="8" r="1.4" />
        <circle cx="8" cy="8" r="1.4" />
        <circle cx="12.5" cy="8" r="1.4" />
      </svg>
    </button>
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
      // Survey's row check (KAL-851): a 14px box, 1.4px edge, 3px corners, and
      // a short bar when picked. It keeps a fill and shadow over a white plan.
      className="absolute left-3 top-3 z-10 inline-flex h-[14px] w-[14px] items-center justify-center rounded-[3px] border-[1.4px]"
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
      {checked ? (
        <span className="block h-[1.6px] w-2 rounded-[1px]" style={{ background: "var(--on-accent)" }} />
      ) : null}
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
