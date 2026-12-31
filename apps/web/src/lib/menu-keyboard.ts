"use client";

import { useCallback, useEffect, useRef, type KeyboardEvent, type RefObject } from "react";
import { registerModalLayer } from "./dismiss-rules";

const ROWS = '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]';

/** Not hidden by CSS (a row only a phone shows). */
function shown(node: HTMLElement) {
  return typeof node.checkVisibility === "function" ? node.checkVisibility() : true;
}

/** The rows of `menu` that can take focus now, in screen order. */
export function menuRows(menu: HTMLElement | null, rows: string = ROWS): HTMLElement[] {
  if (!menu) return [];
  return Array.from(menu.querySelectorAll<HTMLElement>(rows)).filter(
    (row) => !row.matches(':disabled, [aria-disabled="true"]') && !row.closest("[inert]") && shown(row),
  );
}

const STOPS =
  'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** What Tab stops on inside `root` now, in markup order. */
export function tabStops(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(STOPS)).filter(
    (node) =>
      node.tabIndex >= 0 &&
      !node.matches(':disabled, input[type="hidden"]') &&
      !node.closest("[inert]") &&
      shown(node),
  );
}

/**
 * A menu opened from a button works from the keyboard as Survey's and Plot's
 * menus do (#952): focus goes to the first row when it opens, the arrows
 * (and Home, End) move between rows (left and right too where the menu lays
 * them side by side, aria-orientation="horizontal"), Escape closes it and puts focus back on
 * the button, and Tab out of it closes it onto the button. Spread the
 * returned handler on the menu as `onKeyDown`. `rows` picks the rows where
 * they are not ARIA menu rows (Home's account list keeps its buttons).
 */
export function useMenuKeyboard({
  open,
  menuRef,
  triggerRef,
  onClose,
  rows = ROWS,
}: {
  open: boolean;
  menuRef: RefObject<HTMLElement | null>;
  triggerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  rows?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    // A row already focused (a row that reopened its own menu) stays.
    if (menu?.contains(document.activeElement)) return;
    menuRows(menu, rows)[0]?.focus({ preventScroll: true });
  }, [open, menuRef, rows]);

  // R5: a menu over a dialog is the topmost thing, so Escape closes the menu
  // and the dialog stays (Manage team closed with its own row menu).
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    return registerModalLayer({
      contains: (target) => Boolean(menuRef.current?.contains(target)),
      close: () => {
        closeRef.current();
        triggerRef.current?.focus({ preventScroll: true });
      },
    });
  }, [open, menuRef, triggerRef]);

  return useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      // Keys from a dialog a row opened arrive here through React's portal
      // bubbling; they belong to the dialog.
      if (!menuRef.current?.contains(event.target as Node)) return;
      const list = menuRows(menuRef.current, rows);
      const at = list.indexOf(document.activeElement as HTMLElement);
      const go = (index: number) => {
        event.preventDefault();
        list[(index + list.length) % list.length]?.focus();
      };
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        triggerRef.current?.focus();
        return;
      }
      if (event.key === "Tab") {
        // Tab goes through everything in the menu (a row's own buttons and
        // fields too). Leaving it, either way, closes it with focus back on
        // the button, so the next Tab goes on from there.
        const stops = tabStops(menuRef.current);
        const i = stops.indexOf(document.activeElement as HTMLElement);
        if (event.shiftKey ? i <= 0 : i === stops.length - 1) {
          event.preventDefault();
          onClose();
          triggerRef.current?.focus();
        }
        return;
      }
      // Arrows step between rows; a field in a row keeps its own keys.
      if (at < 0 && event.target !== menuRef.current) return;
      if (!list.length) return;
      const across = menuRef.current.getAttribute("aria-orientation") === "horizontal";
      if (event.key === "ArrowDown" || (across && event.key === "ArrowRight")) go(at + 1);
      else if (event.key === "ArrowUp" || (across && event.key === "ArrowLeft")) go(at < 0 ? list.length - 1 : at - 1);
      else if (event.key === "Home") go(0);
      else if (event.key === "End") go(list.length - 1);
    },
    [menuRef, triggerRef, onClose, rows],
  );
}
