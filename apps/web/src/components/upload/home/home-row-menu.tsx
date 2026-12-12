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
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { swallowTrailingClicks } from "@/lib/swallow-trailing-clicks";
import { MoreDots } from "@/components/ui/action-icons";

export type RowMenuItem = {
  key: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  /** Set: the row is off and says why, in its tooltip and on a tap. */
  reason?: string | null;
};

export type RowMenuAt = {
  x: number;
  y: number;
  /** Opened by touch: finger-sized rows. */
  touch: boolean;
  /** What opened it (the ⋯ button, the row): focus goes back there. */
  trigger?: HTMLElement | null;
};

export const ROW_MENU_WIDTH = 200;

type View = { at: RowMenuAt | null; label: string; items: RowMenuItem[] };

/**
 * Home's one row menu (KAL-932), for Documents, a project's files, Projects
 * and, later, Templates: Survey's 28px rows of 13px words behind a 14px
 * icon, a line above the red row, finger-sized rows when opened by touch.
 *
 * It opens on `at` and closes on null, sliding 8px and fading as the
 * viewer's menus do (SUITE-RULES Motion, menu). From the keyboard (as
 * lib/menu-keyboard.ts): focus starts on the first row that can run, the
 * arrows, Home and End move between rows, and Escape or Tab close it and
 * put focus back on what opened it. An off row stays, dimmed; its reason is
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
  }, [at]);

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
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || !open) return;
    const { height } = el.getBoundingClientRect();
    const top = Math.max(8, Math.min(y, window.innerHeight - 8 - height));
    el.style.top = `${top}px`;
    setUp(top < y);
  }, [open, y, touch, rows]);

  const reasonId = useId();
  if (!shown || !view.at) return null;
  const left = Math.max(8, Math.min(view.at.x, window.innerWidth - width - 8));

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
      aria-label={view.label}
      data-testid={leaving ? undefined : testId}
      data-menu-motion={up ? "up" : ""}
      {...leavingProps(leaving)}
      className="fixed z-[200] rounded-[8px] border p-1 shadow-[var(--shadow-popover)]"
      style={{ left, top: view.at.y, width, background: "var(--paper)", borderColor: "var(--rule)" }}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {view.items.map((item, index) => {
        const off = Boolean(item.reason);
        const ink = off ? "var(--disabled-ink)" : item.danger ? "var(--danger-text)" : "var(--ink)";
        const describedBy = off ? `${reasonId}-${index}` : undefined;
        return (
          <Fragment key={item.key}>
            {item.danger ? <div role="separator" className="my-1 h-px" style={{ background: "var(--rule)" }} /> : null}
            <button
              type="button"
              role="menuitem"
              aria-disabled={off || undefined}
              aria-describedby={describedBy}
              data-menu-item={item.key}
              data-tip={item.reason || undefined}
              data-tip-side={off ? "left" : undefined}
              data-danger={item.danger ? "true" : undefined}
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
              // Keyboard focus is the suite's 2px ring (globals.css), never
              // the selected fill: --bg-elev-3 means "chosen" only.
              className={`menu-row flex w-full items-center rounded-[4px] text-left [&_svg]:h-[14px] [&_svg]:w-[14px] ${
                off ? "cursor-not-allowed" : "cursor-pointer"
              } ${touch ? "min-h-[44px] text-[14px]" : "h-7 pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:text-[14px] phone:h-auto phone:min-h-[44px] phone:text-[14px]"}`}
              style={{ color: ink }}
            >
              <span className="inline-flex shrink-0" style={{ color: off || item.danger ? ink : "var(--ink-muted)" }}>{item.icon}</span>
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
  return { x: rect.right - width, y: rect.bottom + 4, touch, trigger: button };
}

/** The one ⋯ look, for every row in Home and Templates: 24px, 44px for a
 * finger, 6px corners, quiet ink that darkens on hover. */
export const ROW_MORE_BUTTON =
  "inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--ink)] pointer-coarse:h-11 pointer-coarse:w-11 phone:h-11 phone:w-11";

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
      data-tip="More actions"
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
      className={`${ROW_MORE_BUTTON} ${className}`}
    >
      <MoreDots />
    </button>
  );
}
