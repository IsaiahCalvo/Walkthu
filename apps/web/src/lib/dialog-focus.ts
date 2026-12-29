"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { hasOpenLightPopover, isInsideOpenLayer } from "./dismiss-rules";
import { tabStops } from "./menu-keyboard";

/**
 * Focus outside the dialog but inside another open layer (a list or menu
 * portaled out of it, on top): that layer keeps its own Tab. Focus on the
 * page itself, or on nothing, is pulled back into the dialog.
 */
function focusInAnotherLayer(dialog: HTMLElement, at: Element | null): boolean {
  if (!at || dialog.contains(at)) return false;
  if (at === document.body || at === document.documentElement) return false;
  return isInsideOpenLayer(at);
}

/** Open dialogs that use `useDialogFocus`, oldest first. */
const cards: RefObject<HTMLElement | null>[] = [];

/**
 * A dialog keeps focus as Survey's do (#951). Tab and Shift+Tab wrap inside
 * it: a native modal dialog lets Tab out to the browser's own bar once a
 * round. When it goes, focus goes back to what had it before it opened (the
 * button that opened it): a dialog React takes out of the page never closes
 * itself, so the browser can't do that for it. Spread the returned handler
 * on the dialog as `onKeyDown`.
 */
export function useDialogFocus(dialogRef: RefObject<HTMLElement | null>, active = true) {
  const beforeRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    beforeRef.current = before;
    const node = dialogRef.current;
    return () => {
      // While a modal dialog is open the page behind it is inert and
      // focus() there does nothing, so close it first (#951, tester on 956).
      const dialog = node ?? dialogRef.current;
      if (typeof HTMLDialogElement !== "undefined" && dialog instanceof HTMLDialogElement && dialog.open) {
        dialog.close?.();
      }
      if (handFocusToTopDialog(before)) return;
      if (before && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [dialogRef]);
  // `active` false (a dialog that is fading out, KAL-907 round 5) gives focus
  // back at once, not when the fade ends and it leaves the page. After the
  // commit, so React's own focus keeping doesn't put it back in the dialog.
  useEffect(() => {
    if (active) return;
    const before = beforeRef.current;
    const dialog = dialogRef.current;
    if (dialog && !dialog.contains(document.activeElement) && document.activeElement !== document.body) return;
    if (before && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
  }, [active, dialogRef]);

  // A button that turns off while it works drops focus on the page, so Escape
  // never reached the dialog after a refused Move. The top dialog takes it.
  useEffect(() => {
    if (!active) return;
    cards.push(dialogRef);
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (event.key !== "Escape" || event.defaultPrevented || !dialog || cards[cards.length - 1] !== dialogRef) return;
      if (typeof HTMLDialogElement !== "undefined" && dialog instanceof HTMLDialogElement) return;
      // The key passed on below comes through here again.
      if (event.target instanceof Node && dialog.contains(event.target)) return;
      if (openDialogs.length || hasOpenLightPopover() || (document.activeElement && document.activeElement !== document.body)) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      dialog.dispatchEvent(new globalThis.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      const index = cards.lastIndexOf(dialogRef);
      if (index !== -1) cards.splice(index, 1);
    };
  }, [active, dialogRef]);

  return useTabKeptIn(dialogRef);
}

/**
 * Only the Tab part of `useDialogFocus`, for a native dialog that hands focus
 * back itself (`useNativeDialogPresence`). Left to the browser, Tab went out of
 * a photo opened full size and never came back in.
 */
export function useTabKeptIn(dialogRef: RefObject<HTMLElement | null>) {
  return useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      const dialog = dialogRef.current;
      const stops = tabStops(dialog);
      if (!dialog || !stops.length) return;
      const at = document.activeElement;
      if (focusInAnotherLayer(dialog, at)) return;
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

/** Open modal dialogs, oldest first. Only the last one answers Tab (R5). */
const openDialogs: { moveIn: () => void; opener: HTMLElement | null }[] = [];

/**
 * A native modal dialog that closes while the next dialog is already up (New
 * / Import hands over to New blank document): the page was inert until now,
 * so the next one could not take focus. It takes it here, and gives it back
 * to `opener` when it goes. False when no dialog is up.
 */
export function handFocusToTopDialog(opener: HTMLElement | null): boolean {
  const top = openDialogs[openDialogs.length - 1];
  if (!top) return false;
  if (opener?.isConnected && opener !== document.body && !top.opener?.isConnected) top.opener = opener;
  top.moveIn();
  return true;
}

/** How many modal dialogs are open (tests). */
export function openDialogCount(): number {
  return openDialogs.length;
}

/**
 * The whole focus contract of a modal dialog, as Survey's useFocusTrap gives
 * DialogCard: while it is up, Tab and Shift+Tab wrap inside `containerRef`
 * (only the topmost dialog answers, so a dialog over a dialog keeps Tab); if
 * nothing inside has focus once it is shown, `[data-autofocus]` takes it, else
 * the first field to type in, else the first control; when it goes, focus goes
 * back to what had it before it opened, unless focus has already moved on to
 * something else that is still on the page (a dialog that hands over to the
 * next one).
 *
 * The opener is noted in the first render, before any effect of the dialog's
 * own (a field it focuses on mount) has moved focus in.
 */
export function useModalTrap(containerRef: RefObject<HTMLElement | null>) {
  const [opener] = useState<HTMLElement | null>(() =>
    typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null),
  );
  useEffect(() => {
    const node = containerRef.current;
    const moveIn = () => {
      const container = containerRef.current;
      if (!container || container.contains(document.activeElement)) return;
      const stops = tabStops(container);
      const target =
        container.querySelector<HTMLElement>("[data-autofocus]") ??
        stops.find((stop) => /^(INPUT|TEXTAREA|SELECT)$/.test(stop.tagName)) ??
        stops[0];
      target?.focus({ preventScroll: true });
    };
    // What a leaving dialog held is not where focus goes back to.
    const token = { moveIn, opener: opener?.closest("dialog[data-leaving]") ? null : opener };
    openDialogs.push(token);
    moveIn();
    // Content that arrives a tick late (a portal, a list still loading).
    const retry = setTimeout(moveIn, 0);
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      if (openDialogs[openDialogs.length - 1] !== token) return;
      const container = containerRef.current;
      if (!container) return;
      if (focusInAnotherLayer(container, document.activeElement)) return;
      const stops = tabStops(container);
      if (!stops.length) {
        // Nothing to land on: keep focus where it is, never on the page behind.
        event.preventDefault();
        return;
      }
      const at = document.activeElement;
      const inside = !!at && container.contains(at);
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (event.shiftKey ? !inside || at === first : !inside || at === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      clearTimeout(retry);
      const index = openDialogs.indexOf(token);
      if (index !== -1) openDialogs.splice(index, 1);
      // The node the effect saw: by now React has let go of the ref.
      const container = node;
      const at = document.activeElement;
      const lost = !at || at === document.body || Boolean(container?.contains(at));
      const back = token.opener;
      if (lost && back && back !== document.body && back.isConnected && !container?.contains(back)) {
        back.focus({ preventScroll: true });
      }
    };
  }, [containerRef, opener]);
}
