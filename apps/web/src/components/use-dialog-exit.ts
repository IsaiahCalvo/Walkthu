"use client";

import { useEffect, useRef, type RefObject } from "react";
import { handFocusToTopDialog } from "@/lib/dialog-focus";
import { MOTION_MS, prefersReducedMotion } from "@/lib/motion";
import { afterExit } from "@/vendor/survey-viewer/src/utils/safariFirstFrames.js";

/**
 * Opens a native <dialog> as a modal while `open`, and closes it on the
 * dialog exit time instead of in one frame: the card fades and shrinks over
 * its fading scrim (globals.css, dialog[data-leaving]) and only then does
 * the browser close it. Opening again mid-exit keeps it open. Under Reduce
 * motion it closes at once.
 *
 * When it closes, focus goes back to what opened it (Walkthru tester, Dec 8:
 * Escape on the Share dialog left focus on the page body). The browser gives
 * focus back to the element focused before showModal, but a dialog opened
 * from a menu row loses that row with the menu, so focus fell to the body.
 * Then `returnFocus` (the menu's own button) takes it instead.
 */
export function useNativeDialogPresence(
  dialogRef: RefObject<HTMLDialogElement | null>,
  open: boolean,
  returnFocus?: RefObject<HTMLElement | null>,
) {
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const close = () => {
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
      giveFocusBack(dialog, opener.current, returnFocus?.current ?? null);
      opener.current = null;
    };
    if (open) {
      dialog.removeAttribute("data-leaving");
      if (!dialog.open) {
        const active = document.activeElement;
        opener.current =
          active instanceof HTMLElement && active !== document.body && !dialog.contains(active)
            ? active
            : null;
        // jsdom and very old browsers have no showModal: open it plainly.
        if (typeof dialog.showModal === "function") dialog.showModal();
        else dialog.setAttribute("open", "");
      }
      return;
    }
    if (!dialog.open) return;
    if (prefersReducedMotion()) {
      close();
      return;
    }
    dialog.setAttribute("data-leaving", "");
    return afterExit(() => {
      dialog.removeAttribute("data-leaving");
      close();
    }, MOTION_MS.dialogExit);
  }, [dialogRef, open, returnFocus]);
}

/** Only steps in when the browser left focus nowhere (the body) or in the closed dialog. */
function giveFocusBack(dialog: HTMLElement, opener: HTMLElement | null, fallback: HTMLElement | null) {
  if (handFocusToTopDialog(opener)) return;
  const active = document.activeElement;
  if (active && active !== document.body && !dialog.contains(active)) return;
  const target = opener?.isConnected ? opener : fallback?.isConnected ? fallback : null;
  target?.focus({ preventScroll: true });
}
