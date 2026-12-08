"use client";

import { useCallback, useLayoutEffect, type KeyboardEvent, type RefObject } from "react";
import { tabStops } from "./menu-keyboard";

/**
 * A dialog keeps focus as Survey's do (#951). Tab and Shift+Tab wrap inside
 * it: a native modal dialog lets Tab out to the browser's own bar once a
 * round. When it goes, focus goes back to what had it before it opened (the
 * button that opened it): a dialog React takes out of the page never closes
 * itself, so the browser can't do that for it. Spread the returned handler
 * on the dialog as `onKeyDown`.
 */
export function useDialogFocus(dialogRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const node = dialogRef.current;
    return () => {
      // While a modal dialog is open the page behind it is inert and
      // focus() there does nothing, so close it first (#951, tester on 956).
      const dialog = node ?? dialogRef.current;
      if (typeof HTMLDialogElement !== "undefined" && dialog instanceof HTMLDialogElement && dialog.open) {
        dialog.close?.();
      }
      if (before && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [dialogRef]);

  return useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      const dialog = dialogRef.current;
      const stops = tabStops(dialog);
      if (!dialog || !stops.length) return;
      const at = document.activeElement;
      const first = stops[0];
      const last = stops[stops.length - 1];
      const inside = !!at && dialog.contains(at) && at !== dialog;
      if (event.shiftKey ? !inside || at === first : !inside || at === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    },
    [dialogRef],
  );
}
