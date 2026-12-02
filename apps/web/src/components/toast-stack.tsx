"use client";

import {
  cloneElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { createPortal } from "react-dom";
import { EASE_OUT, MOTION_MS, prefersReducedMotion } from "@/lib/motion";
import { useExitPresence } from "./viewer/use-exit-presence";
import { TOAST_SPOT } from "./toast-look";

/**
 * The viewer's toasts share one stack at the bottom centre (owner 2026-12-02:
 * nothing jumps; SUITE-RULES Motion, toast). Before, each toast took the same
 * fixed spot, so one covered another, and a toast whose reason went away
 * vanished in one frame. Now:
 *
 *  - every toast is a row of one stack, so two never overlap;
 *  - a toast rises 8px as it fades in (toast-look.ts), and when it goes it
 *    stays drawn, unchanged, for --motion-toast-exit while it sinks 8px and
 *    fades (globals.css, [data-toast-motion][data-leaving]). A leaving toast
 *    is hidden from assistive tech and takes no clicks;
 *  - when a toast comes or goes, the ones that stay glide to their new rows
 *    (translate only, FLIP) instead of jumping.
 *
 * Reduce motion: everything changes at once.
 */

const LEAVING = { role: undefined, "aria-hidden": true, inert: true, "data-leaving": "" } as const;

let stack: HTMLElement | null = null;
const lastTop = new WeakMap<Element, number>();

/** The rows that stay slide from their last row to their new one. */
export function settleToastStack(host: HTMLElement) {
  const reduce = prefersReducedMotion();
  for (const row of Array.from(host.children) as HTMLElement[]) {
    // offsetTop is the laid-out row, unmoved by a glide or an entrance.
    const top = row.offsetTop;
    const from = lastTop.get(row);
    lastTop.set(row, top);
    if (reduce || from === undefined || Math.abs(from - top) < 0.5) continue;
    if (typeof row.animate !== "function") continue;
    row.animate([{ translate: `0 ${from - top}px` }, { translate: "0 0" }], {
      duration: MOTION_MS.toast,
      easing: EASE_OUT,
    });
  }
}

/** The one stack on the page, made on first use. */
export function toastStack(): HTMLElement {
  if (stack?.isConnected) return stack;
  const host = document.createElement("div");
  host.className = TOAST_SPOT;
  host.setAttribute("data-toast-stack", "");
  document.body.appendChild(host);
  // Runs before the next paint, after React has added or removed a row.
  if (typeof MutationObserver === "function") {
    new MutationObserver(() => settleToastStack(host)).observe(host, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
  stack = host;
  return host;
}

/**
 * A toast that comes and goes with `show`. `children` is the toast card
 * (TOAST or TOAST_ERROR); while it leaves, the last card shown stays, so its
 * words do not change under the fade.
 */
export function StackedToast({
  show,
  children,
}: {
  show: boolean;
  children: ReactElement<Record<string, unknown>>;
}) {
  const [shown, leaving] = useExitPresence(show, MOTION_MS.toastExit);
  const held = useRef(children);
  useLayoutEffect(() => {
    if (show) held.current = children;
  });
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setHost(toastStack());
  }, []);
  if (!shown || !host) return null;
  const card = cloneElement(show ? children : held.current, {
    "data-toast-motion": "",
    ...(leaving ? LEAVING : null),
  });
  return createPortal(<div data-toast-row="">{card}</div>, host);
}
