"use client";

import { useLayoutEffect, type ReactNode } from "react";

const properties = ["--app-viewport-width", "--app-viewport-height", "--app-viewport-left", "--app-viewport-top"] as const;

export function AppViewport({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    const previous = properties.map(name => [name, root.style.getPropertyValue(name), root.style.getPropertyPriority(name)] as const);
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
      previous.forEach(([name, value, priority]) => {
        if (value) root.style.setProperty(name, value, priority);
        else root.style.removeProperty(name);
      });
    };
  }, []);

  return <div className="app-viewport" data-testid="app-viewport">{children}</div>;
}
