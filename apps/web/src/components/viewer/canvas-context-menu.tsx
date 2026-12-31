"use client";

import { usePhoneBackLayer } from "@/lib/back-layer";
import { usePhoneLayout } from "@/lib/phone-layout";
import { watchLightPopover } from "@/lib/dismiss-rules";
import { useExitCopyRef } from "@/lib/exit-copy";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { placeMenuAtPoint, placeSubmenu } from "@/lib/keep-on-screen";
import { placeSelectionMenu } from "./selection/clear-menu-placement";
import { RailIcon, type RailIconName } from "./floor-rail-icons";
import "./canvas-context-menu.css";

export type CanvasMenuAction = {
  label: string;
  icon?: RailIconName;
  /** Shown on the right, e.g. "⌘C". */
  shortcut?: string;
  disabled?: boolean;
  destructive?: boolean;
  onSelect: () => void;
};

/** A row that opens rarer rows beside it (on touch: in place, with a back row). */
export type CanvasMenuSubmenu = {
  label: string;
  icon?: RailIconName;
  disabled?: boolean;
  submenu: CanvasMenuItem[];
};

export type CanvasMenuItem = CanvasMenuAction | CanvasMenuSubmenu | "separator";

function isSubmenu(item: CanvasMenuItem): item is CanvasMenuSubmenu {
  return item !== "separator" && "submenu" in item;
}

/**
 * Drops submenus with no rows, turns a one-row submenu into that row, and
 * trims separators at the ends or side by side.
 */
export function tidyCanvasMenu(items: readonly CanvasMenuItem[]): CanvasMenuItem[] {
  const out: CanvasMenuItem[] = [];
  for (const item of items) {
    if (isSubmenu(item)) {
      const rows = tidyCanvasMenu(item.submenu);
      if (rows.length === 0) continue;
      if (rows.length === 1 && rows[0] !== "separator" && !isSubmenu(rows[0])) {
        out.push(rows[0]);
        continue;
      }
      // Nothing inside can run: the row says so instead of opening a list of greyed rows.
      const allOff = rows.every((row) => row === "separator" || row.disabled);
      out.push({ ...item, disabled: item.disabled || allOff, submenu: rows });
      continue;
    }
    if (item === "separator" && (out.length === 0 || out[out.length - 1] === "separator")) continue;
    out.push(item);
  }
  while (out[out.length - 1] === "separator") out.pop();
  return out;
}

type RowBox = { left: number; top: number; right: number };

/** The row's top, with the menu's own sides, so a submenu sits clear of the menu. */
function besideRow(row: HTMLElement): RowBox {
  const box = row.getBoundingClientRect();
  const menu = row.closest(".canvas-menu")?.getBoundingClientRect() ?? box;
  return { left: menu.left, top: box.top, right: menu.right };
}

function enabledRows(root: HTMLElement | null): HTMLButtonElement[] {
  return Array.from(root?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
}

function stepFocus(root: HTMLElement | null, step: 1 | -1) {
  const rows = enabledRows(root);
  const at = rows.indexOf(document.activeElement as HTMLButtonElement);
  // From the menu itself, Down goes to the first row and Up to the last.
  const next = at < 0 ? (step > 0 ? 0 : rows.length - 1) : (at + step + rows.length) % rows.length;
  rows[next]?.focus();
}

function MenuRows({
  items,
  touch,
  openIndex,
  onAction,
  onSubmenu,
  onHoverRow,
}: {
  items: CanvasMenuItem[];
  touch: boolean;
  openIndex: number | null;
  onAction: (item: CanvasMenuAction) => void;
  onSubmenu: (index: number, row: HTMLButtonElement, focusFirst: boolean) => void;
  onHoverRow: (index: number, row: HTMLButtonElement) => void;
}) {
  return (
    <>
      {items.map((item, index) => {
        if (item === "separator") return <div key={`separator-${index}`} className="canvas-menu-sep" />;
        const sub = isSubmenu(item);
        return (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            aria-haspopup={sub ? "menu" : undefined}
            aria-expanded={sub ? openIndex === index : undefined}
            data-open={sub && openIndex === index ? "" : undefined}
            className={`canvas-menu-row${!sub && item.destructive ? " is-danger" : ""}`}
            disabled={item.disabled}
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse") onHoverRow(index, event.currentTarget);
            }}
            onKeyDown={(event) => {
              if (sub && (event.key === "ArrowRight" || event.key === "Enter" || event.key === " ")) {
                event.preventDefault();
                event.stopPropagation();
                onSubmenu(index, event.currentTarget, true);
              }
            }}
            onClick={(event) => {
              if (sub) onSubmenu(index, event.currentTarget, event.detail === 0);
              else onAction(item);
            }}
          >
            {item.icon ? <RailIcon name={item.icon} size={14} color="currentColor" /> : null}
            <span className="canvas-menu-label">{item.label}</span>
            {sub ? (
              <RailIcon name="chevronRight" size={14} color="currentColor" />
            ) : item.shortcut && !touch ? (
              <span className="canvas-menu-key">{item.shortcut}</span>
            ) : null}
          </button>
        );
      })}
    </>
  );
}

/**
 * The right-click menu on the page and on marks, in Survey's menu look. It
 * opens at the pointer and flips left or up where there is no room; rarer
 * rows sit in submenus that open beside their row and flip the same way.
 * Taller than the window, it scrolls (KAL-793).
 */
/** A menu that scrolls ends half way down a row, so the rows under it show. */
function cutThroughRow(menu: HTMLElement, room: number) {
  let cut = room;
  for (const row of menu.querySelectorAll<HTMLElement>(".canvas-menu-row")) {
    const middle = row.offsetTop + row.offsetHeight / 2;
    if (middle > 0 && middle <= room) cut = middle;
  }
  return cut;
}

/** The phone's docked pick bar, while it shows. */
function phoneQuickBarBox() {
  const bar = document.querySelector(".selection-quick-bar");
  if (!bar || getComputedStyle(bar).visibility === "hidden") return null;
  const r = bar.getBoundingClientRect();
  return r.width > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
}

export function CanvasContextMenu({
  x,
  y,
  touch,
  label,
  heading,
  groupLabel,
  selectionTarget,
  vertexMenu,
  quickActions,
  items: rawItems,
  onClose,
}: {
  x: number;
  y: number;
  /** A finger or pen opened it: finger-sized rows, submenus open in place. */
  touch: boolean;
  label: string;
  /** A title over the rows, as Survey's page menu ("Page 3"). */
  heading?: string;
  groupLabel?: string;
  /** Survey-style top icon strip (Duplicate, Cut, Copy, Paste, Delete). */
  quickActions?: CanvasMenuAction[];
  items: CanvasMenuItem[];
  selectionTarget?: () => Element | null;
  vertexMenu?: boolean;
  onClose: () => void;
}) {
  const items = tidyCanvasMenu(rawItems);
  const ref = useRef<HTMLDivElement | null>(null);
  const subRef = useRef<HTMLDivElement | null>(null);
  // It leaves the way it came (lib/exit-copy.ts), and the phone's back
  // gesture closes it before it leaves the walk.
  const menuExitRef = useExitCopyRef("menu", ref);
  const subExitRef = useExitCopyRef("menu", subRef);
  usePhoneBackLayer(true, onClose);
  // A phone keeps the menu on the plan, clear of the pick bar, and scrolls it
  // there, never over the top bar (Survey's phone menu, polish round 6).
  const phone = usePhoneLayout();
  const [open, setOpen] = useState<{ index: number; row: RowBox; focusFirst: boolean } | null>(null);
  const openRowRef = useRef<HTMLButtonElement | null>(null);
  const wholeWidthRef = useRef(0);
  const hoverTimer = useRef<number | null>(null);
  const [turns, setTurns] = useState(0);
  const placedTurns = useRef(0);

  const clearHoverTimer = () => {
    if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  };
  useEffect(() => clearHoverTimer, []);

  const closeSub = useCallback((refocus: boolean) => {
    setOpen(null);
    if (refocus) openRowRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const inside = (target: EventTarget | null) =>
      Boolean(
        (ref.current && ref.current.contains(target as Node)) ||
          (subRef.current && subRef.current.contains(target as Node)),
      );
    // The shared dismiss rules (lib/dismiss-rules.ts): a press outside closes
    // the menu and still does its job (R1), a press on the bare page only
    // closes it (R2), and Escape closes only the topmost thing (R5).
    const stopWatching = watchLightPopover({
      contains: (target) => inside(target),
      close: () => onClose(),
    });
    const onScroll = (event: Event) => {
      if (inside(event.target)) return;
      onClose();
    };
    // A mark's menu stays with its mark when the phone is turned (Survey). The
    // page takes its new place over two frames, so the menu is placed after.
    let turning = 0;
    const onResize = () => {
      if (!(phone || touch) || !selectionTarget?.()) return onClose();
      cancelAnimationFrame(turning);
      let frames = 3;
      const wait = () => {
        frames -= 1;
        if (frames > 0) turning = requestAnimationFrame(wait);
        else setTurns((count) => count + 1);
      };
      turning = requestAnimationFrame(wait);
    };
    window.addEventListener("wheel", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onResize);
    // The keys start from the menu, and no row lights up until one is used.
    ref.current?.focus({ preventScroll: true });
    return () => {
      stopWatching();
      window.removeEventListener("wheel", onScroll, true);
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(turning);
    };
  }, [onClose, phone, selectionTarget, touch]);

  const drilledIndex = touch ? open?.index : undefined;
  // Measure the rendered rows before the browser paints the menu.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // A row that opens its rows in the same box keeps the box where it is,
    // under the finger. Only one too tall for that spot is placed again.
    const turned = placedTurns.current !== turns;
    placedTurns.current = turns;
    if (drilledIndex !== undefined && el.style.left && !turned) {
      el.style.minWidth = `${wholeWidthRef.current}px`;
      if (el.scrollHeight <= el.clientHeight) return;
    } else el.style.minWidth = "";
    el.style.maxHeight = "";
    const box = el.getBoundingClientRect();
    if (drilledIndex === undefined) wholeWidthRef.current = box.width;
    const place = placeMenuAtPoint({
      x,
      y,
      width: box.width,
      height: el.scrollHeight + (box.height - el.clientHeight),
      viewport: { width: window.innerWidth, height: window.innerHeight },
    });
    const frame = selectionTarget?.();
    const naturalHeight = el.scrollHeight + (box.height - el.clientHeight);
    const bar = phone ? phoneQuickBarBox() : null;
    const clear = frame ? placeSelectionMenu(frame, { width: box.width, height: naturalHeight }, place,
      {
        scrollable: true,
        stayInBounds: phone,
        extra: bar ? [bar] : [],
        // At a mouse it has the whole window, the bars at the top too (Survey).
        ...(phone ? {} : { bounds: { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight } }),
      }) : null;
    el.style.left = `${clear?.left ?? place.left}px`;
    el.style.top = `${clear?.top ?? place.top}px`;
    const room = clear?.height ?? place.maxHeight;
    el.style.maxHeight = `${room < naturalHeight ? cutThroughRow(el, room) : room}px`;
    el.style.visibility = "visible";
  }, [x, y, items.length, touch, drilledIndex, selectionTarget, phone, turns]);

  useLayoutEffect(() => {
    const el = subRef.current;
    if (!el || !open || touch) return;
    el.style.maxHeight = "";
    const box = el.getBoundingClientRect();
    const place = placeSubmenu({
      row: open.row,
      width: box.width,
      height: el.scrollHeight + (box.height - el.clientHeight),
      viewport: { width: window.innerWidth, height: window.innerHeight },
    });
    const frame = selectionTarget?.();
    const naturalHeight = el.scrollHeight + (box.height - el.clientHeight);
    const clear = frame ? placeSelectionMenu(frame, { width: box.width, height: naturalHeight }, place,
      { scrollable: true, extra: ref.current ? [ref.current.getBoundingClientRect()] : [] }) : null;
    el.style.left = `${clear?.left ?? place.left}px`;
    el.style.top = `${clear?.top ?? place.top}px`;
    el.style.maxHeight = `${clear?.height ?? place.maxHeight}px`;
    el.style.visibility = "visible";
    if (open.focusFirst) enabledRows(el)[0]?.focus({ preventScroll: true });
  }, [open, touch, selectionTarget]);

  useEffect(() => {
    if (!touch || !open) return;
    enabledRows(ref.current)[0]?.focus({ preventScroll: true });
  }, [open, touch]);

  const runAction = (item: CanvasMenuAction) => {
    onClose();
    item.onSelect();
  };

  const openSubmenu = (index: number, row: HTMLButtonElement, focusFirst: boolean) => {
    clearHoverTimer();
    openRowRef.current = row;
    setOpen((prev) =>
      prev?.index === index && !focusFirst && !touch
        ? prev
        : { index, row: besideRow(row), focusFirst },
    );
  };

  // Mouse: a submenu opens after a short rest on its row, and closes when
  // the pointer settles on another row of the main menu.
  const hoverRow = (index: number, row: HTMLButtonElement) => {
    if (touch) return;
    clearHoverTimer();
    const item = items[index];
    if (item && isSubmenu(item) && !item.disabled) {
      hoverTimer.current = window.setTimeout(() => openSubmenu(index, row, false), 120);
    } else if (open) {
      hoverTimer.current = window.setTimeout(() => setOpen(null), 160);
    }
  };

  const found = open ? items[open.index] : null;
  const openItem = found && isSubmenu(found) ? found : null;
  const subItems = openItem ? openItem.submenu : null;
  const drilled = touch && subItems && openItem ? { label: openItem.label, items: subItems } : null;

  return createPortal(
    <>
      <div
        ref={menuExitRef}
        role="menu"
        tabIndex={-1}
        aria-label={drilled ? drilled.label : label}
        data-canvas-menu=""
        data-poly-vertex-menu={vertexMenu ? "" : undefined}
        data-keep-on-screen={selectionTarget ? "off" : undefined}
        data-touch-menu={touch ? "" : undefined}
        data-phone-menu={phone ? "" : undefined}
        className="canvas-menu"
        // Unseen until it is placed: the turn handle looks for its own spot
        // first, and would hop out of the way of a menu that is about to move.
        style={{ left: x, top: y, visibility: "hidden" }}
        onContextMenu={(event) => event.preventDefault()}
        onPointerEnter={() => {
          if (open && !touch) clearHoverTimer();
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            stepFocus(ref.current, event.key === "ArrowDown" ? 1 : -1);
          } else if (drilled && event.key === "ArrowLeft") {
            event.preventDefault();
            closeSub(true);
          }
        }}
      >
        {!drilled && heading && <div className="canvas-menu-group">{heading}</div>}
        {!drilled && groupLabel && <div className="canvas-menu-group">{groupLabel}</div>}
        {!drilled && quickActions && quickActions.length > 0 ? (
          <>
            <div role="group" aria-label="Edit" className="canvas-menu-quick" data-canvas-menu-quick="">
              {quickActions.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  role="menuitem"
                  aria-label={action.label}
                  data-tip={touch ? undefined : action.shortcut ? `${action.label} (${action.shortcut})` : action.label}
                  data-tip-side="above"
                  className={`canvas-menu-icon${action.destructive ? " is-danger" : ""}`}
                  disabled={action.disabled}
                  onPointerEnter={() => {
                    if (open && !touch) {
                      clearHoverTimer();
                      setOpen(null);
                    }
                  }}
                  onClick={() => runAction(action)}
                >
                  {action.icon ? <RailIcon name={action.icon} size={16} color="currentColor" /> : action.label}
                </button>
              ))}
            </div>
            {items.length > 0 ? <div className="canvas-menu-sep" /> : null}
          </>
        ) : null}
        {drilled ? (
          <>
            <button type="button" role="menuitem" className="canvas-menu-row canvas-menu-back" onClick={() => closeSub(true)}>
              <RailIcon name="chevronLeft" size={14} color="currentColor" />
              <span className="canvas-menu-label">{heading ?? drilled.label}</span>
            </button>
            <div className="canvas-menu-sep" />
            <MenuRows
              items={drilled.items}
              touch
              openIndex={null}
              onAction={runAction}
              onSubmenu={() => undefined}
              onHoverRow={() => undefined}
            />
          </>
        ) : (
          <MenuRows
            items={items}
            touch={touch}
            openIndex={open?.index ?? null}
            onAction={runAction}
            onSubmenu={openSubmenu}
            onHoverRow={hoverRow}
          />
        )}
      </div>
      {subItems && openItem && !touch ? (
        <div
          ref={subExitRef}
          data-keep-on-screen={selectionTarget ? "off" : undefined}
          role="menu"
          aria-label={openItem.label}
          data-canvas-menu=""
          data-submenu=""
          className="canvas-menu"
          style={{ left: open?.row.right ?? 0, top: open?.row.top ?? 0, visibility: "hidden" }}
          onContextMenu={(event) => event.preventDefault()}
          onPointerEnter={clearHoverTimer}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              stepFocus(subRef.current, event.key === "ArrowDown" ? 1 : -1);
            } else if (event.key === "ArrowLeft") {
              event.preventDefault();
              closeSub(true);
            }
          }}
        >
          <MenuRows
            items={subItems}
            touch={false}
            openIndex={null}
            onAction={runAction}
            onSubmenu={() => undefined}
            onHoverRow={() => undefined}
          />
        </div>
      ) : null}
    </>,
    document.body,
  );
}
