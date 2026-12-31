"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { leavingProps, useExitPresence } from "@/components/viewer/use-exit-presence";
import { useBackLayer } from "@/lib/back-layer";
import { screenEdges } from "@/lib/keep-on-screen";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { swallowTrailingClicks } from "@/lib/swallow-trailing-clicks";
import { HomeIcon } from "./home-icons";
import { MoreDots } from "@/components/ui/action-icons";
import { MenuGlide } from "@/components/ui/menu-glide";
import { menuCutHeight } from "@/vendor/survey-viewer/src/utils/menuCut.js";

export type RowMenuItem = {
  key: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  /** Set: the row is off and says why, in its tooltip and on a tap. */
  reason?: string | null;
  /** A pick among choices (List view): a menuitemradio with aria-checked. */
  checked?: boolean;
  /** A quiet heading over this row, naming the group it starts ("Show"). */
  heading?: string;
  /** A line above this row, which starts a group. A red row brings its own,
   * unless the row before it (Leave project) already did. */
  line?: boolean;
};

export type RowMenuAt = {
  x: number;
  y: number;
  /** Opened by touch: finger-sized rows. */
  touch: boolean;
  /** What opened it (the ⋯ button, the row): focus goes back there. */
  trigger?: HTMLElement | null;
  /** A button's menu: its right edge sits here, under the button's right
   * edge, whatever width its words give it (Survey's menuAtButton). */
  endX?: number;
  /** A right-click on a row (or the menu key), not its ⋯ button. */
  fromPointer?: boolean;
};

/** Survey's row menu (.hub-menu): at least 168px, wider when its words are. */
export const ROW_MENU_WIDTH = 168;

type View = { at: RowMenuAt | null; label: string; items: RowMenuItem[] };

/**
 * Home's one row menu (KAL-932), for Documents, a project's files, Projects
 * and, later, Templates: Survey's 28px rows of 13px words behind a 14px
 * icon, a line above the red row, finger-sized rows when opened by touch.
 *
 * It opens on `at` and closes on null, sliding 8px and fading as the
 * viewer's menus do (SUITE-RULES Motion, menu). Opened from the keyboard,
 * focus starts on the first row that can run; opened with the mouse it rests
 * on the menu, no row lit, and the arrow down goes to the first (Survey's
 * hub menu). The arrows, Home and End move between rows, and Escape or Tab
 * close it and put focus back on what opened it. An off row stays, dimmed; its reason is
 * its tooltip and its description, and a tap on it shows the reason through
 * `onExplain`, since a finger never sees a tooltip.
 */
export function HomeRowMenu({
  at,
  label,
  items,
  onPick,
  onClose,
  onExplain,
  width = ROW_MENU_WIDTH,
  testId,
}: {
  at: RowMenuAt | null;
  label: string;
  items: RowMenuItem[];
  onPick: (key: string) => void;
  onClose: () => void;
  onExplain?: (reason: string) => void;
  width?: number;
  testId?: string;
}) {
  const open = at !== null;
  const [shown, leaving] = useExitPresence(open);
  // While it leaves it keeps what it showed, so nothing changes under the fade.
  const [kept, setKept] = useState<View>({ at, label, items });
  if (open && (kept.at !== at || kept.label !== label || kept.items !== items)) setKept({ at, label, items });
  const view: View = open ? { at, label, items } : kept;

  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  /** The button that opened it, if any: a press on it is its own toggle. */
  const openerRef = useRef<HTMLElement | null>(null);
  // Runs before the keyboard hook moves focus into the menu: a menu opened
  // with no trigger (a right-click) gives focus back to whatever had it.
  useLayoutEffect(() => {
    if (!at) return;
    triggerRef.current = at.trigger ?? (document.activeElement as HTMLElement | null);
    openerRef.current = at.trigger ?? null;
    const byKeyboard = triggerRef.current?.matches(":focus-visible") ?? false;
    if (!byKeyboard) menuRef.current?.focus({ preventScroll: true });
  }, [at, shown]);

  const close = useCallback((refocus: boolean) => {
    onClose();
    if (refocus) triggerRef.current?.focus({ preventScroll: true });
  }, [onClose]);
  const menuKeys = useMenuKeyboard({ open, menuRef, triggerRef, onClose });
  // Back (the gesture or Android's button) closes an open menu first.
  useBackLayer(open, onClose);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target)) return;
      // The ⋯ that opened it shuts it with its own click (useRowMenu's open
      // toggles); closing here too would let that click open it again.
      if (openerRef.current?.contains(target)) return;
      close(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") close(true);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  // Keep the whole menu on screen once its real height is known; a menu
  // pushed up above its point slides up instead of down.
  const [up, setUp] = useState(false);
  const y = view.at?.y ?? 0;
  const rows = view.items.length;
  const touch = view.at?.touch ?? false;
  const endX = view.at?.endX;
  const x = view.at?.x ?? 0;
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || !open) return;
    const { height: full, width: measured } = el.getBoundingClientRect();
    const side = screenEdges();
    // Taller than the room: it scrolls, and ends mid-row, so a finger sees there is more below.
    const room = Math.max(0, window.innerHeight - side.top - side.bottom);
    const height = full > room ? menuCutHeight(el, room) ?? room : full;
    if (full > room) Object.assign(el.style, { maxHeight: `${height}px`, overflowY: "auto" });
    const top = Math.max(side.top, Math.min(y, window.innerHeight - side.bottom - height));
    el.style.top = `${top}px`;
    const realWidth = measured || width;
    const wanted = endX != null ? endX - realWidth : x;
    el.style.left = `${Math.max(side.left, Math.min(wanted, window.innerWidth - realWidth - side.right))}px`;
    setUp(top < y);
  }, [open, y, x, endX, touch, rows, width]);

  const reasonId = useId();
  if (!shown || !view.at) return null;
  const side = screenEdges();
  const left = Math.max(side.left, Math.min(view.at.endX != null ? view.at.endX - width : view.at.x, window.innerWidth - width - side.right));

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      event.preventDefault();
      close(true);
      return;
    }
    menuKeys(event);
  };

  return (
    <div
      ref={menuRef}
      role={leaving ? undefined : "menu"}
      tabIndex={-1}
      aria-label={view.label}
      data-testid={leaving ? undefined : testId}
      data-menu-motion={up ? "up" : ""}
      {...leavingProps(leaving)}
      // Survey's .hub-menu: 4px in, --surface-2, a 1px line, 8px corners,
      // the popover shadow; at least `width` wide, wider for longer words.
      className="fixed z-[200] w-max max-w-[calc(100vw-16px)] rounded-[8px] border p-1 shadow-[var(--shadow-popover)] outline-none"
      style={{ left, top: view.at.y, minWidth: width, background: "var(--surface-2)", borderColor: "var(--border)" }}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {/* Survey's MenuGlide: one strip glides to the row under the mouse. */}
      <MenuGlide />
      {view.items.map((item, index) => {
        const off = Boolean(item.reason);
        const describedBy = off ? `${reasonId}-${index}` : undefined;
        const radio = item.checked !== undefined;
        return (
          <Fragment key={item.key}>
            {item.heading ? (
              <div role="presentation" className="px-[var(--menu-item-pad-x)] pb-1 pt-1.5 text-[11px] font-semibold leading-[1.4]" style={{ color: "var(--text-3)" }}>
                {item.heading}
              </div>
            ) : null}
            {item.line || (item.danger && view.items[index - 1]?.key !== "leave") ? <div role="separator" className="my-1 h-px" style={{ background: "var(--border)" }} /> : null}
            <button
              type="button"
              role={radio ? "menuitemradio" : "menuitem"}
              aria-checked={radio ? item.checked : undefined}
              aria-disabled={off || undefined}
              aria-describedby={describedBy}
              data-menu-item={item.key}
              data-tip={item.reason || undefined}
              data-tip-side={off ? "left" : undefined}
              data-danger={item.danger ? "true" : undefined}
              data-plain-states=""
              onClick={() => {
                if (off) {
                  if (item.reason) onExplain?.(item.reason);
                  return;
                }
                // A double-clicked row must not also open the row under it.
                swallowTrailingClicks();
                close(true);
                onPick(item.key);
              }}
              // Survey's .hub-menu__item: 28px, 13px words, a 14px glyph in
              // --text-3 (an empty 14px slot keeps the words in line), 44px to
              // a finger. Keyboard focus is the suite's 2px ring.
              className={`hub-menu-row ${item.danger ? "is-danger" : ""} ${off ? "cursor-not-allowed text-[var(--disabled-ink)]!" : ""} ${touch ? "min-h-[44px]!" : ""}`}
            >
              {item.icon ?? (item.checked ? <HomeIcon name="check" /> : <span aria-hidden="true" className="inline-block h-[14px] w-[14px] shrink-0" />)}
              {item.label}
            </button>
            {off ? <span id={describedBy} hidden>{item.reason}</span> : null}
          </Fragment>
        );
      })}
    </div>
  );
}

/** Opens a row's menu: the ⋯ button below itself, a right-click where it is.
 * `open` and `close` keep one identity, so effects keyed on them stay put. */
export function useRowMenu<T>() {
  const [menu, setMenu] = useState<{ row: T; at: RowMenuAt } | null>(null);
  const close = useCallback(() => setMenu(null), []);
  // A second press on the ⋯ that opened the menu shuts it.
  const open = useCallback(
    (row: T, at: RowMenuAt) =>
      setMenu((was) => (was && at.trigger && was.at.trigger === at.trigger ? null : { row, at })),
    [],
  );
  return { menu, close, open };
}

/** Where a menu opened by a button sits: under it, right edges lined up. */
export function menuAtButton(button: HTMLElement, touch: boolean, width = ROW_MENU_WIDTH): RowMenuAt {
  const rect = button.getBoundingClientRect();
  return { x: rect.right - width, endX: rect.right, y: rect.bottom + 4, touch, trigger: button };
}

/** The one ⋮ look, for every row in Home and Templates: Survey's 24px
 * .hub-icon-btn, 44px for a finger, quiet ink that brightens on hover while
 * the glyph grows to 112% (88% on a press), never a plate. */
export const ROW_MORE_BUTTON =
  "touch-hit home-icon-btn inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--ink)] phone:h-11 phone:w-11";

/** The ⋯ button at a row's right end: 24px, 44px for a finger. */
export function RowMoreButton({
  name,
  onOpen,
  onPress,
  label,
  open,
  menuId,
  className = "",
}: {
  name: string;
  onOpen?: (at: RowMenuAt) => void;
  /** In place of onOpen: the click itself, for a caller that places its own menu. */
  onPress?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  /** The row's id, so a menu can tell its own ⋯. */
  menuId?: string;
  /** Its words when "More actions for …" doesn't fit the row. */
  label?: string;
  /** The menu it opened is showing. */
  open?: boolean;
  className?: string;
}) {
  const touch = useRef(false);
  return (
    <button
      type="button"
      aria-label={label ?? `More actions for ${name}`}
      aria-haspopup="menu"
      aria-expanded={open}
      data-tip="More"
      data-tip-side="below"
      data-plain-states=""
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        touch.current = event.pointerType === "touch";
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (onPress) onPress(event);
        else onOpen?.(menuAtButton(event.currentTarget, touch.current));
      }}
      data-menu-opener={menuId}
      // `relative` holds the wider touch area; a caller that places the dots
      // itself (`absolute`) must not be overruled by it.
      className={`${ROW_MORE_BUTTON} ${/\babsolute\b/.test(className) ? "" : "relative "}${className}`}
    >
      <MoreDots />
    </button>
  );
}
