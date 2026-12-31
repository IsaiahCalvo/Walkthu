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
import { EASE_OUT, MOTION_MS, TOAST_DURATION_MS, prefersReducedMotion, type ToastKind } from "@/lib/motion";
import { besideSidePanels, inFrontTab, viewerBounds } from "@/lib/keep-on-screen";
import { glideByAdding } from "@/lib/layout-glide";
import { isPhoneLayout } from "@/lib/phone-layout";
import { toastShift } from "@/vendor/survey-home/toastShift.js";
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
 *    (translate only, FLIP) instead of jumping;
 *  - one clock for every toast (Survey utils/motion.js, ToastHost): news
 *    stays 3s, a warning or an error 9s, and the mouse over a toast, focus
 *    in it or a finger held on it pauses it. A caller passes its kind and
 *    what to do when the time is up;
 *  - in a small window the stack moves aside for an open side panel, and
 *    glides with one that opens or closes (Survey utils/toastShift.js);
 *  - on a phone the stack hangs from the top, just under the top bar, so the
 *    bottom bars, an open sheet and the keyboard can never cover it (Survey
 *    styles.css, PHONE TOASTS). It drops in from above;
 *  - on a phone a toast with an Undo stands at the foot instead, by the
 *    thumb: just over the dock or the tabs, and clear of an open sheet's
 *    bottom row (Survey UndoToast.css; globals.css [data-toast-foot]).
 *
 * Reduce motion: everything changes at once.
 */

const LEAVING = { role: undefined, "aria-hidden": true, inert: true, "data-leaving": "" } as const;

let stack: HTMLElement | null = null;
let footStack: HTMLElement | null = null;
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

/** Bars along a desk's bottom edge that the stack stands clear of. */
const BOTTOM_BARS = "[data-toast-bottom-chrome]";

/** Selectors of the bars a phone's toasts hang under. */
const TOP_BARS = '[data-testid="viewer-toolbar"], [data-testid="tab-strip"], [data-toast-chrome]';

/** A tab behind the open one keeps its bars laid out but hidden (Survey's isElementVisible). */
const barsOnScreen = (doc: Document, bars: string) =>
  Array.from(doc.querySelectorAll<HTMLElement>(bars)).filter((bar) => getComputedStyle(bar).visibility !== "hidden");

/**
 * On a phone, where the stack's top goes: just under the lowest top bar on
 * screen (one that starts in the top half), and never under the status bar.
 */
export function placeToastStack(host: HTMLElement, doc: Document = host.ownerDocument) {
  const view = doc.defaultView;
  if (!view) return;
  if (!isPhoneLayout(view)) {
    host.removeAttribute("data-phone");
    host.style.removeProperty("--toast-chrome-bottom");
    // A desk (Survey's ToastHost, #1788): lift the stack clear of any bar
    // along the bottom (the pinned tools bar), 12px above its top edge.
    let chromeTop = view.innerHeight;
    for (const bar of barsOnScreen(doc, BOTTOM_BARS)) {
      const rect = bar.getBoundingClientRect();
      if (rect.height <= 0 || rect.width <= 0 || rect.top <= view.innerHeight / 2 || rect.bottom > view.innerHeight + 2) continue;
      chromeTop = Math.min(chromeTop, rect.top);
    }
    if (chromeTop < view.innerHeight) {
      host.style.setProperty("--toast-bottom", `${Math.max(24, Math.round(view.innerHeight - chromeTop) + 12)}px`);
    } else {
      host.style.removeProperty("--toast-bottom");
    }
    return;
  }
  host.style.removeProperty("--toast-bottom");
  host.setAttribute("data-phone", "");
  let bottom = 0;
  for (const bar of barsOnScreen(doc, TOP_BARS)) {
    const rect = bar.getBoundingClientRect();
    if (rect.height <= 0 || rect.top > view.innerHeight / 2) continue;
    bottom = Math.max(bottom, rect.bottom);
  }
  if (bottom > 0) host.style.setProperty("--toast-chrome-bottom", `${Math.round(bottom)}px`);
  else host.style.removeProperty("--toast-chrome-bottom");
}

/** In a small window the middle lies partly over an open side panel, and a
 * notice that stays covered the panel's rows: how far the stack moves aside. */
export function placeBesidePanels(host: HTMLElement, glide = false, doc: Document = host.ownerDocument) {
  const view = doc.defaultView;
  if (!view) return;
  const viewer = isPhoneLayout(view)
    ? undefined
    : Array.from(doc.querySelectorAll<HTMLElement>('[data-testid="viewer-viewport"]'))
        .find((node) => inFrontTab(node) && node.getClientRects().length > 0);
  let shift = 0;
  if (viewer) {
    const { left, right } = besideSidePanels(viewerBounds(viewer), 0);
    const width = Math.max(0, ...Array.from(host.children, (row) => (row as HTMLElement).offsetWidth));
    shift = toastShift({ width, window: view.innerWidth, left, right: view.innerWidth - right });
  }
  const before = parseFloat(host.style.translate) || 0;
  if (shift === before) return;
  if (shift) host.style.translate = `${shift}px`;
  else host.style.removeProperty("translate");
  if (glide) glideByAdding(host, before - shift, 0, MOTION_MS.panel);
}

/** Keeps the stack beside the side panels while a toast is up. */
function watchPanels(host: HTMLElement): () => void {
  let frame = 0;
  const again = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      placeBesidePanels(host, true);
    });
  };
  const panels = typeof MutationObserver === "function" ? new MutationObserver(again) : null;
  panels?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-viewer-occluder"] });
  const room = typeof ResizeObserver === "function" ? new ResizeObserver(again) : null;
  document.querySelectorAll('[data-testid="viewer-viewport"]').forEach((node) => room?.observe(node));
  return () => {
    cancelAnimationFrame(frame);
    panels?.disconnect();
    room?.disconnect();
  };
}

/** The one stack on the page (and a phone's second, at its foot), made on first use. */
export function toastStack(foot = false): HTMLElement {
  const made = foot ? footStack : stack;
  if (made?.isConnected) return made;
  const host = document.createElement("div");
  host.className = TOAST_SPOT;
  host.setAttribute("data-toast-stack", "");
  if (foot) host.setAttribute("data-toast-foot", "");
  document.body.appendChild(host);
  // Runs before the next paint, after React has added or removed a row.
  if (typeof MutationObserver === "function") {
    new MutationObserver(() => settleToastStack(host)).observe(host, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
  if (foot) footStack = host;
  else stack = host;
  placeToastStack(host);
  // A turned phone, a window made narrow or wide: the bars move, so does it.
  const view = host.ownerDocument.defaultView;
  view?.addEventListener("resize", () => {
    if (!host.isConnected) return;
    placeToastStack(host);
    placeBesidePanels(host);
  });
  return host;
}

/**
 * A toast's clock: `onDone` after its kind's time, paused while `paused`
 * (the mouse over it) and resumed with what was left.
 */
export function useToastClock(
  active: boolean,
  kind: ToastKind | undefined,
  paused: boolean,
  onDone?: () => void,
  /** A new value starts the clock again (the same toast shown anew). */
  clockKey?: unknown,
  /** Its own time instead of its kind's. */
  ms?: number,
) {
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);
  const left = useRef(0);
  const shownAs = useRef<{ kind?: ToastKind; key: unknown } | null>(null);
  useEffect(() => {
    if (!active || !kind) {
      shownAs.current = null;
      return;
    }
    // A toast shown anew (or of another kind) gets its full time again.
    if (!shownAs.current || shownAs.current.kind !== kind || shownAs.current.key !== clockKey) {
      shownAs.current = { kind, key: clockKey };
      left.current = ms ?? TOAST_DURATION_MS[kind];
    }
    if (paused || !doneRef.current) return;
    const started = Date.now();
    const timer = window.setTimeout(() => doneRef.current?.(), Math.max(0, left.current));
    return () => {
      window.clearTimeout(timer);
      left.current -= Date.now() - started;
    };
  }, [active, kind, paused, clockKey, ms]);
}

/**
 * A toast that comes and goes with `show`. `children` is the toast card
 * (TOAST or TOAST_ERROR); while it leaves, the last card shown stays, so its
 * words do not change under the fade.
 */
export function StackedToast({
  show,
  kind,
  onDone,
  clockKey,
  ms,
  undo = false,
  children,
}: {
  show: boolean;
  /** The shared clock's time: 3s for info and success, 9s for a warning or an error. */
  kind?: ToastKind;
  /** Called when the time is up (the caller hides it). Without it the toast stays until `show` turns off. */
  onDone?: () => void;
  /** A new value starts the clock again (the same toast shown anew). */
  clockKey?: unknown;
  /** Its own time instead of its kind's. */
  ms?: number;
  /** It carries an Undo: on a phone it stands at the foot, by the thumb. */
  undo?: boolean;
  children: ReactElement<Record<string, unknown>>;
}) {
  const [shown, leaving] = useExitPresence(show, MOTION_MS.toastExit);
  // Survey's ToastHost: the mouse over it, focus in it (Tab to its button) or
  // a finger held on it pauses its clock.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pressed, setPressed] = useState(false);
  useToastClock(show, kind, hovered || focused || pressed, onDone, clockKey, ms);
  const held = useRef(children);
  useLayoutEffect(() => {
    if (show) held.current = children;
  });
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setHost(toastStack(undo && isPhoneLayout(window)));
  }, [undo]);
  useLayoutEffect(() => {
    if (show && host) placeToastStack(host);
  }, [show, host]);
  useLayoutEffect(() => {
    if (!shown || !host) return;
    placeBesidePanels(host);
    return watchPanels(host);
  }, [shown, host]);
  if (!shown || !host) return null;
  const card = cloneElement(show ? children : held.current, {
    // On a phone the stack hangs from the top bar, so a toast drops in.
    "data-toast-motion": host.hasAttribute("data-phone") && !host.hasAttribute("data-toast-foot") ? "down" : "",
    ...(leaving ? LEAVING : null),
  });
  return createPortal(
    <div
      data-toast-row=""
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
        setPressed(false);
      }}
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      {card}
    </div>,
    host,
  );
}
