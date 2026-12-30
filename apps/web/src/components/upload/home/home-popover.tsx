"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBackLayer } from "@/lib/back-layer";
import { registerModalLayer } from "@/lib/dismiss-rules";
import { leavingProps, useExitPresence } from "@/components/viewer/use-exit-presence";
import { screenEdges } from "@/lib/keep-on-screen";

/**
 * A popover's last open value, kept for the menu exit time after it closes
 * (null once it has gone), so the popover can fade out where it was
 * (KAL-907 round 5, Survey's MotionPresence on its popovers).
 */
export function useKeptWhileLeaving<T>(value: T | null, exitMs?: number): T | null {
  const [shown] = useExitPresence(value !== null, exitMs);
  const [kept, setKept] = useState<T | null>(value);
  if (value !== null && kept !== value) setKept(value);
  return value ?? (shown ? kept : null);
}

export type AnchorRect = Pick<DOMRect, "top" | "bottom" | "left" | "right">;

/**
 * A popover under a Home control (Survey's TagPopover frame): 300px, the
 * raised card with its 1px line, 8px corners and the popover shadow, 12px
 * in. It sits 6px under its anchor, its left edge on the anchor's (or its
 * right edge on the anchor's, `align="end"`), and flips above when there is
 * no room below. Escape, Back or a press outside closes it, and focus goes
 * back to what opened it.
 */
export function HomePopover({
  anchor,
  label,
  onClose,
  opener,
  align = "start",
  className = "",
  testId,
  initialFocus,
  leaving = false,
  children,
}: {
  /** Closed and fading out: takes no clicks, keys or focus. */
  leaving?: boolean;
  anchor: AnchorRect;
  label: string;
  onClose: () => void;
  /** What opened it: focus goes back there, and a press on it is its own toggle. */
  opener?: HTMLElement | null;
  align?: "start" | "end";
  className?: string;
  testId?: string;
  /** A selector inside the popover to focus when it opens; else the first control. */
  initialFocus?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const openerRef = useRef(opener ?? null);
  openerRef.current = opener ?? null;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth || 300;
    const h = el.offsetHeight || 200;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const side = screenEdges();
    let top = anchor.bottom + 6;
    // One that scrolls (Filter) stays under its button, as Survey's does: it
    // only grows to the room there. A plain one flips above.
    const scrolls = getComputedStyle(el).overflowY === "auto" && vh - top >= 240;
    if (!scrolls && top + h > vh - side.bottom) top = Math.max(side.top, anchor.top - h - 6);
    const wanted = align === "end" ? anchor.right - w : anchor.left;
    const left = Math.max(side.left, Math.min(wanted, vw - w - side.right));
    setPos({ top, left });
  }, [anchor, align]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      const target = (initialFocus ? el.querySelector<HTMLElement>(initialFocus) : null)
        ?? el.querySelector<HTMLElement>("input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex='-1'])");
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [initialFocus]);

  useEffect(() => {
    if (leaving) return;
    const close = (refocus: boolean) => {
      closeRef.current();
      const back = openerRef.current;
      if (refocus && back?.isConnected) requestAnimationFrame(() => back.focus({ preventScroll: true }));
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target)) return;
      if (openerRef.current?.contains(target)) return;
      close(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    // One stack for Escape: only the topmost thing closes.
    const leaveStack = registerModalLayer({
      contains: (target) => Boolean(ref.current?.contains(target)),
      close: () => close(true),
    });
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      leaveStack();
    };
  }, [leaving]);
  useBackLayer(!leaving, onClose);

  return createPortal(
    <div
      ref={ref}
      role={leaving ? undefined : "dialog"}
      aria-label={label}
      data-testid={leaving ? undefined : testId}
      data-menu-motion=""
      {...leavingProps(leaving)}
      className={`home-popover ${className}`}
      style={{
        ...(pos ? { top: pos.top, left: pos.left } : { top: -9999, left: -9999 }),
        // The room under its button, for one that scrolls (Filter): it runs
        // to the foot of the window before it scrolls.
        ["--popover-room" as string]: `${Math.max(0, window.innerHeight - anchor.bottom - 14)}px`,
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
