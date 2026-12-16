"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBackLayer } from "@/lib/back-layer";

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
  children,
}: {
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
    let top = anchor.bottom + 6;
    if (top + h > vh - 8) top = Math.max(8, anchor.top - h - 6);
    const wanted = align === "end" ? anchor.right - w : anchor.left;
    const left = Math.max(8, Math.min(wanted, vw - w - 8));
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
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close(true);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);
  useBackLayer(true, onClose);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      data-testid={testId}
      data-menu-motion=""
      className={`home-popover ${className}`}
      style={pos ? { top: pos.top, left: pos.left } : { top: -9999, left: -9999 }}
    >
      {children}
    </div>,
    document.body,
  );
}
