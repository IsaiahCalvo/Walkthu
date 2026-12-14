"use client";

import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";
import { fmtEditedTime, fmtLongDate, fmtSize } from "./home-formatters";
import type { Walkthrough } from "./home-types";
import { LEDGER_ROW, ledgerGridClass } from "./home-control-classes";

export function WalkthroughCard({
  w,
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
  /** Kept for callers; the list shows Survey's absolute times. */
  updatedAtReferenceTimeMs?: number;
  layout: "list" | "grid";
  selectMode: boolean;
  selected: boolean;
  /** The one shown in the Preview pane: it takes the selected fill. */
  picked?: boolean;
  /** The Preview pane is open beside the list: Survey's preview columns. */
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
  const project = w.project?.name ?? "";
  const size = fmtSize(w.size_bytes);
  const editedTime = fmtEditedTime(w.updated_at);
  const editedDate = fmtLongDate(w.updated_at);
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
        {selectMode ? (
          <span className="absolute left-2 top-2 z-10 flex">
            <SelectCheckbox checked={isSelected} />
          </span>
        ) : null}
        {/* One shape for every card, so a tall page doesn't stretch its row;
            the picture fills it and shows the page's top. */}
        <div
          className="relative aspect-[4/3] w-full overflow-hidden border-b"
          style={{
            background: "var(--paper-deep)",
            borderColor: "var(--rule)",
          }}
        >
          <WalkthroughThumbnail walkthroughId={w.id} thumbnail={w.thumbnail} variant="fill" />
        </div>
        <div className="px-3 py-2.5">
          <h3
            className="truncate text-[13px] font-semibold leading-[1.4]"
            style={{ color: "var(--ink)" }}
          >
            {w.name}
          </h3>
          {/* The list's columns in one line: Project · Last edited · Size. */}
          <p
            className="truncate text-[12px] leading-[1.4]"
            style={{ color: "var(--ink-muted)" }}
          >
            {[project || null, editedDate || null, size || null].filter(Boolean).join(" · ") || " "}
          </p>
        </div>
      </button>
      {moreButton}
      </div>
    );
  }

  // List: one row of Survey's ledger (KAL-907): select, picture, File,
  // Project, Last edited, Size and the ⋯ button. No status: Survey's list
  // has none.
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
      className={`relative w-full cursor-pointer text-left transition-colors ${LEDGER_ROW} ${ledgerGridClass(compact)}`}
      style={{ background: filled ? "var(--bg-elev-3)" : "transparent" }}
    >
      <span className="flex items-center justify-center px-2 empty:px-0" data-ledger-cell="select">
        {selectMode ? <SelectCheckbox checked={isSelected} /> : null}
      </span>
      <span className="flex items-center justify-center" data-ledger-cell="picture">
        <WalkthroughThumbnail walkthroughId={w.id} thumbnail={w.thumbnail} variant="row" />
      </span>
      <span className="flex min-w-0 flex-col justify-center px-[14px] py-3" data-ledger-cell="file">
        <span className="truncate text-[13px] font-semibold" style={{ color: "var(--ink)" }}>
          {w.name}
        </span>
        {/* A phone has no columns: the project and the date go under the name. */}
        <span
          className="hidden truncate text-[12px] leading-[1.4] max-sm:block"
          style={{ color: "var(--ink-muted)" }}
        >
          {[project || null, editedDate || null].filter(Boolean).join(" · ") || " "}
        </span>
      </span>
      <span
        className="home-col-project min-w-0 truncate py-3 pr-3 text-[12px]"
        style={{ color: "var(--ink-muted)" }}
        data-ledger-cell="project"
      >
        {project}
      </span>
      <span
        className="home-col-edited min-w-0 py-[10px] text-[11px] leading-[1.35] tabular-nums"
        data-ledger-cell="edited"
      >
        <span className="block font-semibold" style={{ color: "var(--ink)" }}>{editedTime}</span>
        <span className="block" style={{ color: "var(--ink-muted)" }}>{editedDate}</span>
      </span>
      <span
        className="home-col-size min-w-0 py-3 text-[11px] tabular-nums"
        style={{ color: "var(--ink)" }}
        data-ledger-cell="size"
      >
        {size}
      </span>
      <span aria-hidden="true" />
    </button>
    {moreButton}
    </div>
  );
}

/**
 * The ⋯ button: Survey's 24px icon button with a 14px glyph, always shown.
 * It sits beside the card button (a button cannot hold another), centred in
 * the list's last column.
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
      data-plain-states=""
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        touchRef.current = event.pointerType === "touch";
      }}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        onOpen({ x: rect.right - 180, y: rect.bottom + 4, touch: touchRef.current });
      }}
      className={`absolute z-10 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)] [&>svg]:transition-transform hover:[&>svg]:scale-[1.12] active:[&>svg]:scale-[0.88] pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] max-sm:h-11 max-sm:w-11 max-sm:min-h-[44px] max-sm:min-w-[44px] ${
        placement === "grid"
          ? "right-2 top-2 border border-[var(--rule)] bg-[var(--paper-overlay)]"
          : "right-[6px] top-1/2 -translate-y-1/2 max-sm:right-0"
      }`}
    >
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
        <circle cx="3.5" cy="8" r="1.4" />
        <circle cx="8" cy="8" r="1.4" />
        <circle cx="12.5" cy="8" r="1.4" />
      </svg>
    </button>
  );
}

/** Survey's row check (KAL-851): a 14px box, 1.4px edge, 3px corners, and a
 * short bar when picked. */
function SelectCheckbox({ checked }: { checked: boolean }) {
  return (
    <span
      data-testid="walkthrough-card-checkbox"
      data-checked={checked ? "true" : "false"}
      aria-hidden="true"
      className="inline-flex h-[14px] w-[14px] items-center justify-center rounded-[3px] border-[1.4px]"
      style={{
        borderColor: checked ? "var(--accent)" : "var(--edge)",
        background: checked ? "var(--accent)" : "var(--paper)",
        color: checked ? "var(--on-accent)" : "transparent",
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
