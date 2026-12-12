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
  type PointerEvent,
  type ReactNode,
} from "react";
import { leavingProps, useExitPresence } from "@/components/viewer/use-exit-presence";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { swallowTrailingClicks } from "@/lib/swallow-trailing-clicks";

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
  // Runs before the keyboard hook moves focus into the menu: a menu opened
  // with no trigger (a right-click) gives focus back to whatever had it.
  useLayoutEffect(() => {
    if (at) triggerRef.current = at.trigger ?? (document.activeElement as HTMLElement | null);
  }, [at]);

  const close = useCallback((refocus: boolean) => {
    onClose();
    if (refocus) triggerRef.current?.focus({ preventScroll: true });
  }, [onClose]);
  const menuKeys = useMenuKeyboard({ open, menuRef, triggerRef, onClose });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) close(false);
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
              className={`menu-row flex w-full items-center rounded-[4px] text-left focus:outline-none [&_svg]:h-[14px] [&_svg]:w-[14px] ${
                off ? "cursor-not-allowed" : "cursor-pointer focus-visible:bg-[var(--bg-elev-3)]"
              } ${touch ? "min-h-[44px] text-[14px]" : "h-7 pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:text-[14px] max-sm:h-auto max-sm:min-h-[44px] max-sm:text-[14px]"}`}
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
  const open = useCallback((row: T, at: RowMenuAt) => setMenu({ row, at }), []);
  return { menu, close, open };
}

/** Where a menu opened by a button sits: under it, right edges lined up. */
export function menuAtButton(button: HTMLElement, touch: boolean, width = ROW_MENU_WIDTH): RowMenuAt {
  const rect = button.getBoundingClientRect();
  return { x: rect.right - width, y: rect.bottom + 4, touch, trigger: button };
}

/** The ⋯ button at a row's right end: 24px, 44px for a finger. */
export function RowMoreButton({ name, onOpen }: { name: string; onOpen: (at: RowMenuAt) => void }) {
  const touch = useRef(false);
  return (
    <button
      type="button"
      aria-label={`More actions for ${name}`}
      aria-haspopup="menu"
      data-plain-states=""
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        touch.current = event.pointerType === "touch";
      }}
      onClick={(event) => {
        event.stopPropagation();
        onOpen(menuAtButton(event.currentTarget, touch.current));
      }}
      className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)] pointer-coarse:h-11 pointer-coarse:w-11 max-md:h-11 max-md:w-11"
    >
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
        <circle cx="3.5" cy="8" r="1.4" />
        <circle cx="8" cy="8" r="1.4" />
        <circle cx="12.5" cy="8" r="1.4" />
      </svg>
    </button>
  );
}
