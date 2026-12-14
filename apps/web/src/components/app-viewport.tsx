"use client";

import { useLayoutEffect, type ReactNode } from "react";

const properties = ["--app-viewport-width", "--app-viewport-height", "--app-viewport-left", "--app-viewport-top"] as const;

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

    const measure = () => {
      frame = null;
      // Native page zoom must keep its layout. Canvas zoom does not change
      // visualViewport.scale; Safari chrome and the keyboard change its size.
      if (viewport && Math.abs(viewport.scale - 1) > .01) return;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      if (![width, height].every(value => Number.isFinite(value) && value > 0)) return;
      const values = [width, height, Math.max(0, viewport?.offsetLeft ?? 0), Math.max(0, viewport?.offsetTop ?? 0)];
      properties.forEach((name, index) => root.style.setProperty(name, `${values[index]}px`));
      if (measureKeyboardInset(window) > 0) root.setAttribute(KEYBOARD_OPEN_ATTR, "true");
      else root.removeAttribute(KEYBOARD_OPEN_ATTR);
    };
    const schedule = () => {
      if (frame === null) frame = window.requestAnimationFrame(measure);
    };

    measure();
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    window.addEventListener("pageshow", schedule);
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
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
