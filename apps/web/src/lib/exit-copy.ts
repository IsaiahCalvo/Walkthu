"use client";

import { useCallback, useLayoutEffect, useRef, type Ref, type RefCallback } from "react";
import { MOTION_MS, prefersReducedMotion } from "@/lib/motion";
import { afterExit } from "@/vendor/survey-viewer/src/utils/safariFirstFrames.js";

/**
 * Things leave the way they came (SUITE-RULES Motion; Survey's MotionPresence
 * and DialogCard's playUnmountExit), one mechanism for every dialog, menu and
 * popover in Walkthru.
 *
 * Most callers drop a dialog or a menu from the page outright
 * ({open && <Menu/>}), so there is no "closing" render to animate. Instead,
 * the moment React takes the element out of the page, a lifeless copy of it
 * (typed text kept) is left where it stood, marked data-leaving and
 * data-exit-copy="<kind>", so globals.css plays its exit; the copy is gone
 * when the exit ends. It takes no clicks, no focus and no screen reader.
 * Under Reduce motion nothing is left: it goes at once, as before.
 *
 *  - dialog: the scrim fades and the card shrinks to 0.98, --motion-dialog-exit.
 *  - menu:   fades where it stands, --motion-menu-exit.
 */
export type ExitKind = "dialog" | "menu";

const EXIT_MS: Record<ExitKind, number> = {
  dialog: MOTION_MS.dialogExit,
  menu: MOTION_MS.menuExit,
};

/** Nodes whose exit has played: the ref below and the watcher may both see one go. */
const played = new WeakSet<HTMLElement>();

/** Leaves a lifeless copy of `node` on screen for its exit; returns it. */
export function playExitCopy(
  node: HTMLElement,
  kind: ExitKind,
  where?: { parent: Node | null; next: Node | null },
): HTMLElement | null {
  const doc = node.ownerDocument;
  const view = doc?.defaultView;
  // A page with no media queries (a test DOM) shows nothing, so plays nothing.
  if (!view || typeof view.matchMedia !== "function") return null;
  const ms = prefersReducedMotion(view) ? 0 : EXIT_MS[kind];
  if (ms <= 0 || !doc?.body) return null;
  // A dialog its parent kept on screen while it left (dialogLeavingProps,
  // data-dialog-leaving) has already played its exit: never play it twice.
  if (node.matches("[data-dialog-leaving]") || node.querySelector("[data-dialog-leaving]")) return null;
  if (played.has(node)) return null;
  played.add(node);
  const copy = node.cloneNode(true) as HTMLElement;
  // Typed text lives in the property, not the attribute a copy carries.
  const from = [...node.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")];
  [...copy.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].forEach((field, index) => {
    field.value = from[index]?.value ?? "";
  });
  // A copy must never answer for the live element (labels, tests, finders).
  for (const element of [copy, ...copy.querySelectorAll("[id], [data-testid]")]) {
    element.removeAttribute("id");
    element.removeAttribute("data-testid");
  }
  copy.setAttribute("data-leaving", "");
  copy.setAttribute("data-exit-copy", kind);
  copy.setAttribute("aria-hidden", "true");
  copy.setAttribute("inert", "");
  // Where it stood, so a popover placed against its parent stays put; on
  // <body> when the parent left the page with it.
  const parent = where?.parent;
  if (parent && parent.isConnected) {
    const next = where?.next && where.next.parentNode === parent ? where.next : null;
    parent.insertBefore(copy, next);
  } else {
    doc.body.appendChild(copy);
  }
  afterExit(() => copy.remove(), ms);
  return copy;
}

/**
 * A ref for the element that should play its exit when it leaves the page.
 * `forward` is the caller's own ref, if it has one. React also calls a ref
 * with null when StrictMode re-runs it on mount; the node is still in the
 * page then, so nothing plays.
 */
export function useExitCopyRef<T extends HTMLElement>(kind: ExitKind, forward?: Ref<T>): RefCallback<T> {
  const nodeRef = useRef<T | null>(null);
  const forwardRef = useRef(forward);
  useLayoutEffect(() => {
    forwardRef.current = forward;
  }, [forward]);
  return useCallback(
    (node: T | null) => {
      const target = forwardRef.current;
      if (typeof target === "function") target(node);
      else if (target) (target as { current: T | null }).current = node;
      if (node) {
        nodeRef.current = node;
        return;
      }
      const leaving = nodeRef.current;
      nodeRef.current = null;
      if (!leaving) return;
      const where = { parent: leaving.parentNode, next: leaving.nextSibling };
      // React takes the node out after it lets go of the ref: look once the
      // commit is done, before the next paint.
      queueMicrotask(() => {
        if (!leaving.isConnected) playExitCopy(leaving, kind, where);
      });
    },
    [kind],
  );
}

const MENU = '[role="menu"], [data-popover]';
const NOT_HERE = '[data-leaving], [data-motion-state], [data-menu-exit="off"]';

/**
 * Every floating menu with no exit of its own (Survey's shared menus, and any
 * of ours that is simply dropped) still leaves with one, found as it goes from
 * the page (Survey's utils/menuExitWatcher.js). The observer runs before the
 * next paint, so the menu never blinks. Installed once, in main.tsx.
 */
export function installMenuExits(root: HTMLElement = document.body): () => void {
  if (typeof MutationObserver === "undefined") return () => {};
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      const parent = record.target as Element;
      if (record.removedNodes.length === 0 || !parent.isConnected || parent.closest(NOT_HERE)) continue;
      for (const node of record.removedNodes) {
        if (!(node instanceof HTMLElement) || node.isConnected || !node.matches(MENU) || node.matches(NOT_HERE)) continue;
        const copy = playExitCopy(node, "menu", { parent, next: record.nextSibling });
        // A menu laid out in the page would push what stands after it.
        if (copy && !/^(fixed|absolute)$/.test(getComputedStyle(copy).position)) copy.remove();
      }
    }
  });
  observer.observe(root, { childList: true, subtree: true });
  return () => observer.disconnect();
}
