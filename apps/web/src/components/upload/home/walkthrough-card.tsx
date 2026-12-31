"use client";

import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";
import { PHONE_ROW_HEIGHT, PHONE_ROW_PICTURE, RowPictureHeight, RowPictureMaxWidth } from "../row-picture-height";
import { useHomePhone } from "./home-pointer";
import { contentsLine, fmtEditedTime, fmtLongDate, fmtSize, relativeTime } from "./home-formatters";
import type { Walkthrough } from "./home-types";
import { DOCUMENT_ROW_BUTTON, DOCUMENT_ROW_GRID, DOCUMENT_PICTURE, DOCUMENT_FILE } from "./home-control-classes";
import { DEFAULT_HOME_COLUMNS, DENSITY_ROW, homeLedgerColumns, type HomeDensity, type LedgerColumns } from "./home-columns";
import { LabelCell, LabelChip } from "./home-label-bits";
import type { AnchorRect } from "./home-popover";
import { SelectCheckbox } from "./select-mode-bar";
import { menuAtButton, ROW_MORE_BUTTON, type RowMenuAt } from "./home-row-menu";
import { MoreDots } from "@/components/ui/action-icons";
import { CARD_MENU_WIDTH } from "./walkthrough-card-menu";
import type { RowDrag } from "./document-drag";
import { splitFileNameLines } from "./file-name-display";
import { useTouchLongPress } from "@/components/viewer/touch-long-press";
import type { HomeSort } from "./home-sort";
import { LockedBadge, OfflineBadge } from "./row-badges";

export function WalkthroughCard({
  w,
  layout,
  selectMode,
  selected,
  picked = false,
  onCheck,
  onClick,
  onOpen,
  onOpenIntent,
  onOpenMenu,
  drag,
  density = "medium",
  columns = DEFAULT_LEDGER,
  labels = NO_LABELS,
  onLabels,
  nowMs,
  meta,
  sortKey,
  nameSiblings,
  offline = false,
}: {
  w: Walkthrough;
  /** Kept for callers; the list shows Survey's absolute times. */
  updatedAtReferenceTimeMs?: number;
  /** list: one row of the list; grid: a tile (Survey's Tiles). */
  layout: "list" | "grid";
  selectMode: boolean;
  selected: boolean;
  /** The one shown in the Preview pane: it takes the selected fill. */
  picked?: boolean;
  /** Kept for callers: the columns now come from `columns`. */
  compact?: boolean;
  /** Several rows are picked: this row shows its box, and a click on it
   * adds or takes away the row. */
  onCheck?: (event: MouseEvent<HTMLElement>) => void;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  /** Double-click or Enter: open it, whatever a single click does. */
  onOpen?: () => void;
  /** Hover, press or focus: a hint that this card is about to be opened. */
  onOpenIntent?: () => void;
  /** Open this walkthrough's actions at a screen point. */
  onOpenMenu?: (at: RowMenuAt) => void;
  /** Desktop: the row can be dragged onto a project (KAL-932). */
  drag?: RowDrag;
  /** The list size (KAL-907 round 4): the row's padding and picture. */
  density?: Exclude<HomeDensity, "tiles">;
  /** The shown columns and their grid (Survey's homeLedgerColumns). */
  columns?: LedgerColumns;
  /** This person's labels on it. */
  labels?: readonly string[];
  /** The Labels cell was pressed: open the label popover there. */
  onLabels?: (rect: AnchorRect, opener: HTMLElement) => void;
  /** Now, for Last opened and Created ("3 mins ago"). */
  nowMs?: number;
  /** Tiles: the line under the name. */
  meta?: string;
  /** The list's sort: a phone card's date says Opened or Created when the
   * list is sorted by it (Survey's mobileDocMeta). */
  sortKey?: HomeSort["key"];
  /** The listed names: a phone card cuts its name in the middle where
   * the names share a start (Survey's splitFileNameLines). */
  nameSiblings?: readonly string[];
  /** Kept on this device: the small mark beside the name (Survey's). */
  offline?: boolean;
}) {
  const intentProps = useOpenIntent(onOpenIntent);
  const phone = useHomePhone();
  const project = w.project?.name ?? "";
  const size = fmtSize(w.size_bytes);
  const editedTime = fmtEditedTime(w.updated_at);
  const editedDate = fmtLongDate(w.updated_at);
  const now = nowMs ?? Date.now();
  // A desktop click picks rows without Select mode (Survey's list), so a
  // picked row takes the selected fill either way; the box shows in Select
  // mode only.
  const isSelected = selected;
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
  // Select mode keeps each row's ⋯; a right-click or a hold is for picking.
  const showMenu = Boolean(onOpenMenu);
  const pressMenu = showMenu && !selectMode;
  // KAL-963 (Drawboard phone audit): press and hold a walk with a finger or
  // a pen to open its menu where the finger is, as Drawboard's Dashboard
  // (and Survey's phone list, rowLongPress.js) does. The click that ends the
  // hold does nothing, so the walk does not open under its menu.
  const holdTargetRef = useRef<HTMLButtonElement | null>(null);
  const heldAtRef = useRef(0);
  const hold = useTouchLongPress((press) => {
    if (!pressMenu) return;
    heldAtRef.current = Date.now();
    try { navigator.vibrate?.(10); } catch { /* no haptics */ }
    onOpenMenu?.({ x: press.x, y: press.y, touch: true, trigger: holdTargetRef.current });
  });
  const onPressDown = (event: PointerEvent<HTMLButtonElement>) => {
    intentProps.onPointerDown();
    if (!pressMenu) return;
    holdTargetRef.current = event.currentTarget;
    hold.onPointerDown(event);
  };
  const onCardClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (hold.consumeClick()) {
      event.preventDefault();
      return;
    }
    onClick(event);
  };
  const onContextMenu = pressMenu
    ? (event: MouseEvent<HTMLButtonElement>) => {
        event.preventDefault();
        // Android sends its own contextmenu for a held finger after ours
        // has already opened the menu: keep that one.
        if (Date.now() - heldAtRef.current < 1500) return;
        hold.cancelForNativeMenu();
        const row = event.currentTarget;
        // The keyboard's menu key comes with no pointer place.
        const byKey = event.button !== 2 && event.clientX === 0 && event.clientY === 0;
        const box = row.getBoundingClientRect();
        // 2px off the pointer, so letting go never lands on the first row.
        const point = byKey
          ? { x: box.left + 280, y: box.top + box.height / 2 }
          : { x: event.clientX + 2, y: event.clientY + 2 };
        onOpenMenu?.({ ...point, touch: false, trigger: row, fromPointer: true });
      }
    : undefined;
  // A desktop row drags onto a project in the side menu (Survey's list). The
  // picture under it must not start a drag of its own (or a file drag).
  const dragProps = drag
    ? {
        draggable: true,
        onDragStart: drag.onDragStart,
        onDragEnd: drag.onDragEnd,
        "data-dragging": drag.dragging ? "true" : undefined,
      }
    : {};
  const dragClass = drag ? "[&_img]:pointer-events-none" : "";
  const moreButton = showMenu ? (
    <MoreButton
      name={w.name}
      placement={layout}
      hideOnPhone={selectMode}
      onOpen={(at) => onOpenMenu?.(at)}
    />
  ) : null;

  if (layout === "grid") {
    // Survey's Tiles (HomeLibraryBits HomeTiles): the first page in a 150px
    // box, the name and one line under it, up to three label chips, the ⋯
    // at the picture's foot.
    return (
      <div className={`home-tile group${filled ? " is-selected" : ""}`} data-home-card={w.id} data-home-tile="">
        <button
          type="button"
          onClick={onCardClick}
          {...openProps}
          {...intentProps}
          onPointerDown={onPressDown}
          onContextMenu={onContextMenu}
          {...dragProps}
          data-walkthrough-card={w.id}
          data-picked={!selectMode && picked ? "true" : undefined}
          data-selected={selected ? "true" : undefined}
          aria-pressed={selected}
          aria-label={w.name}
          className={`flex w-full min-w-0 flex-1 cursor-pointer flex-col items-stretch rounded-[inherit] text-left transition-opacity ${dragClass}`}
          style={{ opacity: drag?.dragging ? 0.5 : undefined }}
        >
          {/* Survey's tiles show no check in Select mode: a picked tile
              takes the selected fill and edge (KAL-907 round 5). */}
          <span className="home-tile__thumb">
            <WalkthroughThumbnail walkthroughId={w.id} thumbnail={w.thumbnail} variant="fill" />
          </span>
          <span className="home-tile__foot">
            <span className="home-tile__text">
              <span className="home-tile__name">{w.name}</span>
              <span className="home-tile__meta">{meta ?? ([project || null, editedDate || null].filter(Boolean).join(" · ") || "\u00a0")}</span>
              {labels.length ? (
                <span className="home-tile__tags">
                  {labels.slice(0, 3).map((label) => <LabelChip key={label} label={label} />)}
                </span>
              ) : null}
            </span>
          </span>
        </button>
        {showMenu ? (
          <span className="home-tile__more">
            <MoreButton name={w.name} placement="tile" onOpen={(at) => onOpenMenu?.(at)} />
          </span>
        ) : null}
      </div>
    );
  }

  // List: one row of Survey's ledger (KAL-907): select, picture, File, the
  // shown columns and the ⋯ button. The row's grid lives on its wrapper so
  // the Labels cell (a button of its own) can sit in its column over the
  // row's button; the row's button takes the same tracks (subgrid).
  const row = DENSITY_ROW[density];
  const nameParts = splitFileNameLines(w.name, nameSiblings ?? null);
  const phoneMeta = [
    project || null,
    sortKey === "opened" && w.opened_at
      ? `Opened ${relativeTime(w.opened_at, now).toLowerCase()}`
      : sortKey === "created" && w.created_at
        ? `Created ${relativeTime(w.created_at, now).toLowerCase()}`
        // KAL-963: "8 mins ago", as Drawboard's phone list (and Survey's) reads.
        : relativeTime(w.updated_at, now) || editedDate || null,
    size && size !== "—" ? size : null,
  ].filter(Boolean).join(" · ") || "No details";
  const cell = (key: LedgerColumns["keys"][number]) => {
    if (key === "project") {
      return (
        // No project: an empty cell, as Survey's.
        <span key={key} className="min-w-0 truncate pr-3 text-[12px] phone:hidden" style={{ color: "var(--ink-muted)" }} data-ledger-cell="project" data-empty={project ? undefined : ""}>
          {project}
        </span>
      );
    }
    if (key === "opened") {
      return (
        <span key={key} className="home-rel-time min-w-0 phone:hidden" data-ledger-cell="opened" data-home-opened={w.opened_at ? "yes" : "no"}>
          {w.opened_at ? relativeTime(w.opened_at, now) : "—"}
        </span>
      );
    }
    if (key === "created") {
      return (
        <span key={key} className="home-rel-time min-w-0 phone:hidden" data-ledger-cell="created">
          {w.created_at ? relativeTime(w.created_at, now) : "—"}
        </span>
      );
    }
    if (key === "edited") {
      return density === "compact" ? (
        <span key={key} className="home-rel-time min-w-0 phone:hidden" data-ledger-cell="edited">
          {relativeTime(w.updated_at, now) || "—"}
        </span>
      ) : (
        <span key={key} className="min-w-0 py-1.5 text-[11px] leading-[1.35] tabular-nums phone:hidden" data-ledger-cell="edited">
          <span className="block font-semibold" style={{ color: "var(--ink)" }}>{editedTime}</span>
          <span className="block" style={{ color: "var(--ink-muted)" }}>{editedDate}</span>
        </span>
      );
    }
    if (key === "size") {
      return (
        // The plan files' size when the server could read it; a dash when not.
        <span key={key} className="min-w-0 text-[11px] tabular-nums phone:hidden" style={{ color: size ? "var(--ink)" : "var(--ink-muted)" }} data-ledger-cell="size" data-empty={size ? undefined : ""}>
          {size || "—"}
        </span>
      );
    }
    // Labels: the cell is a button, so it sits over the row's button in the
    // same column; the row's own cell holds the room.
    return <span key={key} aria-hidden="true" className="phone:hidden" data-ledger-cell="labels-room" />;
  };
  // The compact list is one line a row, so it shows the name alone.
  const contents = density === "compact" ? "" : contentsLine(w.stats);
  // Two lines keep the row as tall as one line does.
  const filePad = contents ? row.pad - 4 : row.pad;
  // The name's line, the contents line, the padding and the row's own line.
  const heldHeight = density === "large" ? row.height : 2 * filePad + (contents ? 34 : 19.2);
  const labelsColumn = columns.keys.indexOf("labels");
  return (
    <div
      className={`group relative grid transition-[background-color] ${DOCUMENT_ROW_GRID}`}
      data-home-card={w.id}
      data-home-row=""
      data-density={density}
      data-filled={filled ? "true" : undefined}
      // The fill runs under the 2px edge too, as Survey's row's does.
      style={{
        gridTemplateColumns: columns.template,
        background: filled ? "var(--bg-elev-3)" : undefined,
        // Rows off the screen are neither laid out nor painted, as in Survey,
        // so a list of hundreds stays quick. They hold their own height.
        contentVisibility: "auto",
        containIntrinsicSize: `auto ${phone ? PHONE_ROW_HEIGHT : heldHeight}px`,
      }}
    >
    <button
      type="button"
      onClick={onCardClick}
      {...openProps}
      {...intentProps}
      onPointerDown={onPressDown}
      onContextMenu={onContextMenu}
      {...dragProps}
      data-walkthrough-card={w.id}
      data-picked={!selectMode && picked ? "true" : undefined}
      data-selected={selected ? "true" : undefined}
      aria-pressed={selected}
      className={`relative col-span-full row-start-1 grid w-full cursor-pointer grid-cols-subgrid items-center text-left transition-[background-color,opacity] ${DOCUMENT_ROW_BUTTON} ${dragClass}`}
      style={{
        background: "transparent",
        opacity: drag?.dragging ? 0.5 : undefined,
        minHeight: density === "large" ? row.height : undefined,
      }}
    >
      <span className="flex items-center justify-center px-2 empty:px-0 phone:-ml-1 phone:-mr-2 phone:px-0" data-ledger-cell="select">
        {selectMode ? <SelectCheckbox checked={isSelected} /> : null}
      </span>
      <span className={DOCUMENT_PICTURE} data-ledger-cell="picture">
        <RowPictureHeight.Provider value={phone ? PHONE_ROW_PICTURE.height : row.thumb}>
          <RowPictureMaxWidth.Provider value={phone ? PHONE_ROW_PICTURE.width : null}>
            <WalkthroughThumbnail walkthroughId={w.id} thumbnail={w.thumbnail} variant="row" />
          </RowPictureMaxWidth.Provider>
        </RowPictureHeight.Provider>
      </span>
      <span className={DOCUMENT_FILE} data-ledger-cell="file" style={{ paddingTop: filePad, paddingBottom: filePad }}>
        {/* Survey's 13px/600 name on the hub's 1.4 line (KAL-907 round 5). */}
        <span className="flex min-w-0 items-center phone:hidden">
          {/* Two lines before a name is cut: a drawing's name says its floor and trade at the end (KAL-1076). */}
          <span className={`${density === "compact" ? "truncate" : "line-clamp-2 [overflow-wrap:anywhere]"} text-[13px] font-semibold leading-[1.4]`} style={{ color: "var(--ink)" }}>
            {w.name}
          </span>
          {w.lock ? <LockedBadge lock={w.lock} className="ml-1.5" /> : null}
          {offline ? <OfflineBadge className="ml-1.5" /> : null}
        </span>
        {contents ? (
          <span className="truncate text-[11px] leading-[1.35] phone:hidden" style={{ color: "var(--ink-muted)" }} data-ledger-contents="">
            {contents}
          </span>
        ) : null}
        {/* A phone card (Survey's .mobile-doc-file-name): 13px bold; a
            long name's distinguishing end takes a second line. */}
        <span className="home-mid-name hidden text-[13px] font-bold leading-[1.4] phone:flex" style={{ color: "var(--ink)" }} data-phone-name="">
          <span className="home-mid-name__head">{nameParts.head}</span>
          {nameParts.tail ? <span className="home-mid-name__tail">{nameParts.tail}</span> : null}
        </span>
        {/* A phone has no columns: project · date · size go under the name
            (11px), and its labels under them (Survey's phone card). */}
        <span
          className="hidden truncate text-[11px] leading-[1.35] phone:block"
          style={{ color: "var(--ink-muted)" }}
          data-phone-meta=""
        >
          {w.lock ? <LockedBadge lock={w.lock} className="mr-[5px] align-[-2px]" /> : null}
          {offline ? <OfflineBadge className="mr-[5px] align-[-2px]" /> : null}
          {phoneMeta}
        </span>
        {labels.length ? (
          <span className="mt-1 hidden gap-1 overflow-hidden phone:flex" data-phone-labels="">
            {labels.slice(0, 3).map((label) => <LabelChip key={label} label={label} />)}
          </span>
        ) : null}
      </span>
      {columns.keys.map(cell)}
      <span aria-hidden="true" className="phone:hidden" />
    </button>
    {onCheck && !selectMode ? (
      <button
        type="button"
        role="checkbox"
        aria-checked={isSelected}
        aria-label={`Select ${w.name}`}
        data-plain-states=""
        data-testid="walkthrough-card-check"
        // Shift-click picks a range; it must not paint a text selection.
        onMouseDown={(event) => { if (event.shiftKey) event.preventDefault(); }}
        onClick={onCheck}
        className="group relative z-[1] col-start-1 row-start-1 flex h-7 w-7 cursor-pointer items-center justify-center self-center justify-self-center rounded-[6px] phone:hidden"
      >
        <SelectCheckbox checked={isSelected} />
      </button>
    ) : null}
    {labelsColumn >= 0 && onLabels ? (
      <span
        className="relative z-[1] row-start-1 flex min-w-0 items-center self-center pr-2 phone:hidden"
        style={{ gridColumn: labelsColumn + 4 }}
        data-ledger-cell="labels"
      >
        <LabelCell labels={labels} compact={density === "compact"} onOpen={onLabels} />
      </span>
    ) : null}
    {moreButton}
    </div>
  );
}

const NO_LABELS: readonly string[] = [];
const DEFAULT_LEDGER: LedgerColumns = homeLedgerColumns({ shown: DEFAULT_HOME_COLUMNS });

/**
 * The ⋯ button: Survey's 24px icon button with a 14px glyph, always shown.
 * It sits beside the card button (a button cannot hold another), centred in
 * the list's last column.
 */
function MoreButton({
  name,
  placement,
  hideOnPhone = false,
  onOpen,
}: {
  name: string;
  /** Select mode on a phone puts the check in its place. */
  hideOnPhone?: boolean;
  placement: "list" | "grid" | "tile";
  onOpen: (at: RowMenuAt) => void;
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
      onClick={(event) => onOpen(menuAtButton(event.currentTarget, touchRef.current, CARD_MENU_WIDTH))}
      data-tip="More"
      data-tip-side="below"
      // Home's one ⋯ (home-row-menu.tsx), placed on the card.
      className={`${ROW_MORE_BUTTON} phone:min-h-[44px] phone:min-w-[44px] ${hideOnPhone ? "phone:hidden" : ""} ${
        placement === "tile"
          ? "relative"
          : placement === "grid"
            ? "absolute z-10 right-2 top-2 border border-[var(--rule)] bg-[var(--paper-overlay)]"
            : // On a phone the name starts 34px in. The dots stand in the
              // middle of that strip (17px), as Survey's (KAL-1068); the
              // tap box still runs 44px from the card's edge.
              "absolute z-10 right-[6px] top-1/2 -translate-y-1/2 phone:right-auto phone:left-0 phone:pr-[10px]"
      }`}
    >
      <MoreDots />
    </button>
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
