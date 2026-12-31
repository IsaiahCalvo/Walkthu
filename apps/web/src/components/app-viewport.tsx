"use client";

import { useLayoutEffect, type ReactNode } from "react";
import { PHONE_WEB_SHELL_EVENT, parseShellToWeb } from "@walkthrough/shared";
import { PHONE_KEYBOARD_INSET_VAR } from "@/lib/phone-foot-inset";
import { releaseKeyboardRoom, revealAfterTurn, revealFocusedField } from "@/lib/keyboard-reveal";
import { installFocusWithoutPan, isAppleTouchWebKit, isKeyboardEditable, startKeyboardClock } from "@/vendor/survey-viewer/src/mobile/keyboardViewport";

const properties = ["--app-viewport-width", "--app-viewport-height", "--app-viewport-left", "--app-viewport-top", "--app-shell-height", "--keyboard-inset"] as const;

/** Marks the page while the on-screen keyboard is up, for CSS (Survey's
 * keyboardViewport.js KEYBOARD_OPEN_ATTR): a phone sheet then caps itself to
 * the strip above the keys and drops its home-bar padding. */
export const KEYBOARD_OPEN_ATTR = "data-keyboard-open";

/** A collapsing URL bar or a rounding wobble is not a keyboard; the shortest
 * phone keyboard is far taller (Survey's KEYBOARD_MIN_INSET_PX). */
export const KEYBOARD_MIN_INSET_PX = 80;

/** Height the on-screen keyboard covers, in CSS px, or 0 when it is down. */
export function measureKeyboardInset(win: { innerHeight?: number; visualViewport?: { height?: number; offsetTop?: number; scale?: number } | null } | undefined): number {
  const viewport = win?.visualViewport;
  if (!viewport) return 0;
  // A pinch-zoomed page is never a keyboard.
  if (typeof viewport.scale === "number" && Math.abs(viewport.scale - 1) > .01) return 0;
  const covered = (Number(win?.innerHeight) || 0) - ((Number(viewport.height) || 0) + (Number(viewport.offsetTop) || 0));
  if (!Number.isFinite(covered) || covered < KEYBOARD_MIN_INSET_PX) return 0;
  return Math.round(covered);
}

export function AppViewport({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    const previous = properties.map(name => [name, root.style.getPropertyValue(name), root.style.getPropertyPriority(name)] as const);
    const previousKeyboard = root.getAttribute(KEYBOARD_OPEN_ATTR);
    let frame: number | null = null;
    let keyboardWas = 0;
    // The keyboard's height from the phone app (Android), and the page's own
    // height with no field in use. A phone that made the page shorter for the
    // keyboard has taken that much off already.
    let nativeKeyboard = 0;
    let nativeToldUs = false;
    let restHeight = window.innerHeight;

    const measure = () => {
      frame = null;
      // Native page zoom must keep its layout. Canvas zoom does not change
      // visualViewport.scale; Safari chrome and the keyboard change its size.
      if (viewport && Math.abs(viewport.scale - 1) > .01) return;
      const width = viewport?.width ?? window.innerWidth;
      const seen = viewport?.height ?? window.innerHeight;
      if (nativeKeyboard === 0 && !isKeyboardEditable(document.activeElement)) restHeight = window.innerHeight;
      const covered = nativeKeyboard - Math.max(0, restHeight - window.innerHeight);
      const native = covered >= KEYBOARD_MIN_INSET_PX ? Math.round(covered) : 0;
      if (native > 0) root.style.setProperty(PHONE_KEYBOARD_INSET_VAR, `${native}px`);
      else if (nativeToldUs) root.style.removeProperty(PHONE_KEYBOARD_INSET_VAR);
      const height = native > 0 ? Math.min(seen, window.innerHeight - native) : seen;
      if (![width, height].every(value => Number.isFinite(value) && value > 0)) return;
      // The keyboard slides OVER the app (Apple's rule, Survey's
      // keyboardViewport.js): the shell keeps its height, so the bars stay put
      // and the plan keeps its zoom. Only what holds the field moves, by as
      // much as it must (lib/keyboard-reveal.ts), and sheets stand on the
      // keyboard through --app-viewport-height. Shrinking the shell to the
      // strip above the keys refitted the plan and lost the text box being
      // typed (KAL-970).
      const keyboard = Math.max(measureKeyboardInset(window), native);
      const values = [width, height, Math.max(0, viewport?.offsetLeft ?? 0), Math.max(0, viewport?.offsetTop ?? 0), height + keyboard, keyboard];
      properties.forEach((name, index) => root.style.setProperty(name, `${values[index]}px`));
      if (keyboard > 0) root.setAttribute(KEYBOARD_OPEN_ATTR, "true");
      else root.removeAttribute(KEYBOARD_OPEN_ATTR);
      // The keyboard came up or changed height: whatever field has the focus
      // moves above it, by as little as it must. It went down: give back
      // any pan the reveal took.
      if (keyboard !== keyboardWas) {
        // Survey's clock: what rides on the keyboard's edge (a comment's card) reads it.
        startKeyboardClock(keyboard > 0 ? "show" : "hide", keyboardWas, keyboard, performance.now());
        if (keyboard > 0) revealFocusedField();
        else releaseKeyboardRoom();
      }
      keyboardWas = keyboard;
    };
    // A field focused while the keyboard is already up (Next, or a tap on
    // another field) needs the same check; wait a frame for its sheet or
    // pop-up to settle.
    const onFocusIn = () => {
      if (keyboardWas > 0) window.requestAnimationFrame(() => revealFocusedField());
    };
    const schedule = () => {
      if (frame === null) frame = window.requestAnimationFrame(measure);
    };

    // A phone turned on its side, or a window sized: the shell takes its new
    // size at once. Everything else that listens (the plan's fit, the rail's
    // open menu) measures itself on this same event, and would read the old
    // size if the shell only changed on the next frame.
    let widthWas = window.innerWidth;
    const onWindowResize = () => {
      if (window.innerWidth !== widthWas) {
        widthWas = window.innerWidth;
        if (frame !== null) window.cancelAnimationFrame(frame);
        if (keyboardWas > 0) revealAfterTurn();
        measure();
      }
      schedule();
    };

    const onNative = (event: Event) => {
      const message = parseShellToWeb((event as CustomEvent).detail);
      if (message?.type !== "keyboard") return;
      nativeToldUs = true;
      nativeKeyboard = message.height;
      measure();
      // Sheets and pop-ups place themselves again on this event.
      viewport?.dispatchEvent(new Event("resize"));
    };

    // iPhone and iPad only (SUITE-RULES, The phone keyboard, step 5): a tap
    // on a field, or our own focus() on one, focuses it without WebKit's own
    // scroll, or WebKit pans the whole app, bars and all, to centre the field
    // and leaves a blank band. Survey's own code, copied byte for byte
    // (KAL-966); the reveal above then moves only what holds the field.
    const focusTakeover = isAppleTouchWebKit(window)
      ? installFocusWithoutPan(window, { desktop: !window.matchMedia?.("(max-width: 767px)")?.matches })
      : null;

    measure();
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    window.addEventListener("resize", onWindowResize);
    window.addEventListener("orientationchange", schedule);
    window.addEventListener("pageshow", schedule);
    document.addEventListener("focusin", onFocusIn);
    window.addEventListener(PHONE_WEB_SHELL_EVENT, onNative);
    return () => {
      focusTakeover?.dispose();
      document.removeEventListener("focusin", onFocusIn);
      window.removeEventListener(PHONE_WEB_SHELL_EVENT, onNative);
      if (nativeToldUs) root.style.removeProperty(PHONE_KEYBOARD_INSET_VAR);
      if (frame !== null) window.cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", onWindowResize);
      window.removeEventListener("orientationchange", schedule);
      window.removeEventListener("pageshow", schedule);
      if (previousKeyboard === null) root.removeAttribute(KEYBOARD_OPEN_ATTR);
      else root.setAttribute(KEYBOARD_OPEN_ATTR, previousKeyboard);
      previous.forEach(([name, value, priority]) => {
        if (value) root.style.setProperty(name, value, priority);
        else root.style.removeProperty(name);
      });
    };
  }, []);

  return <div className="app-viewport" data-testid="app-viewport">{children}</div>;
}
