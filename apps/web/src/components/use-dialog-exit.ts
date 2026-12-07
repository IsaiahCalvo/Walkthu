"use client";

import { useEffect, type RefObject } from "react";
import { MOTION_MS, prefersReducedMotion } from "@/lib/motion";

/**
 * Opens a native <dialog> as a modal while `open`, and closes it on the
 * dialog exit time instead of in one frame: the card fades and shrinks over
 * its fading scrim (globals.css, dialog[data-leaving]) and only then does
 * the browser close it. Opening again mid-exit keeps it open. Under Reduce
 * motion it closes at once.
 */
export function useNativeDialogPresence(
  dialogRef: RefObject<HTMLDialogElement | null>,
  open: boolean,
) {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      dialog.removeAttribute("data-leaving");
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (!dialog.open) return;
    if (prefersReducedMotion()) {
      dialog.close();
      return;
    }
    dialog.setAttribute("data-leaving", "");
    const timer = window.setTimeout(() => {
      dialog.removeAttribute("data-leaving");
      dialog.close();
    }, MOTION_MS.dialogExit);
    return () => window.clearTimeout(timer);
  }, [dialogRef, open]);
}
