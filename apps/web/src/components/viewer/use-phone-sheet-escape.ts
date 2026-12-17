"use client";

import { useEffect, useRef, type RefObject } from "react";
import { isPhoneWidth } from "./use-phone-width";

/**
 * On a phone the Pages and Notes panels are sheets over the drawing, so
 * Escape closes them, as it closes a dialog (Walkthru tester, Dec 8: only
 * their Close buttons did). Escape that something else already used (a
 * field, a menu, a dialog) is left alone, and so is Escape aimed at another
 * part of the page. Focus that was in the sheet goes to the button that
 * opens it again, so it is not lost with the sheet. Above a phone the
 * panels sit beside the drawing and Escape does nothing to them.
 */
export function usePhoneSheetEscape({
  open,
  sheetRef,
  onClose,
  reopenTestId,
  reopenWithin,
}: {
  open: boolean;
  sheetRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** data-testid of the button that opens the sheet again. */
  reopenTestId: string;
  /**
   * Where to look for that button first (a selector): this walk's own phone
   * dock, which stands on the page's body. Then this sheet's own viewer,
   * then the page, so another walk's hidden button never wins.
   */
  reopenWithin?: string;
}) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  // The button that opened the sheet fades out and then goes away, so focus
  // would fall to the page (Walkthru tester, Dec 8). On a phone, a sheet that
  // opens with focus on that button, or nowhere, takes it on its first button
  // (never a field, which would bring up the phone's keyboard).
  const wasOpen = useRef(open);
  useEffect(() => {
    const opened = open && !wasOpen.current;
    wasOpen.current = open;
    if (!opened || !isPhoneWidth()) return;
    const timer = window.setTimeout(() => {
      const active = document.activeElement;
      const onOpener = active instanceof Element && !!active.closest(`[data-testid="${reopenTestId}"]`);
      if (!onOpener && active && active !== document.body && active.isConnected) return;
      sheetRef.current
        ?.querySelector<HTMLElement>("button:not(:disabled)")
        ?.focus({ preventScroll: true });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, reopenTestId, sheetRef]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || !isPhoneWidth()) return;
      const sheet = sheetRef.current;
      if (!sheet) return;
      // A menu or a dialog over the page takes Escape first.
      if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      const target = event.target instanceof Node ? event.target : null;
      const inSheet = !!target && sheet.contains(target);
      const nowhere = !target || target === document.body || target === document.documentElement;
      if (!inSheet && !nowhere) return;
      event.preventDefault();
      const hadFocus = sheet.contains(document.activeElement);
      closeRef.current();
      if (!hadFocus) return;
      // The reopen button mounts with the close; focus it once it is there.
      window.setTimeout(() => {
        findReopenButton(reopenTestId, sheet, reopenWithin)?.focus({ preventScroll: true });
      }, 0);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, reopenTestId, reopenWithin, sheetRef]);
}

/**
 * The button that opens a sheet again: in `within` first (this walk's own
 * phone dock), then in the sheet's own viewer, then anywhere on the page.
 */
export function findReopenButton(reopenTestId: string, sheet: Element | null, within?: string): HTMLElement | null {
  const selector = `[data-testid="${reopenTestId}"]`;
  const places: Array<ParentNode | null | undefined> = [
    within ? document.querySelector(within) : null,
    sheet?.closest("[data-viewer-scope]"),
    document,
  ];
  for (const place of places) {
    const found = place?.querySelector<HTMLElement>(selector);
    if (found) return found;
  }
  return null;
}
