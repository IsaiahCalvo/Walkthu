"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MOTION_MS, prefersReducedMotion } from "@/lib/motion";

/**
 * A section that folds open in place, as Survey's Expander does (KAL-907
 * round 3): its row grows from nothing to its content's height over
 * --motion-collapse, and folds back the same way before it leaves the page.
 * Folded content is inert, so Tab never lands in it. The styles live in
 * globals.css (.expander).
 */
export function Expander({ open, className = "", children }: {
  open: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(open);
  const ref = useRef<HTMLDivElement>(null);

  // Worked out during render, so the render that opens already draws the
  // folded section and the render that closes already starts folding.
  const reduced = prefersReducedMotion();
  if (open && !mounted) setMounted(true);
  if (open && !shown && reduced) setShown(true);
  if (!open && shown) setShown(false);
  if (!open && mounted && reduced) setMounted(false);

  // Opening: the folded style is read before data-open lands, so the
  // transition has a start to grow from.
  useLayoutEffect(() => {
    if (!open || shown) return;
    const el = ref.current;
    if (el && typeof getComputedStyle === "function") void getComputedStyle(el).gridTemplateRows;
    setShown(true);
  }, [open, shown]);

  useEffect(() => {
    if (open || !mounted) return;
    const timer = setTimeout(() => setMounted(false), prefersReducedMotion() ? 0 : MOTION_MS.collapse);
    return () => clearTimeout(timer);
  }, [open, mounted]);

  if (!mounted) return null;
  return (
    <div
      ref={ref}
      className={`expander${className ? ` ${className}` : ""}`}
      data-open={shown ? "" : undefined}
      inert={!shown}
    >
      <div className="expander__inner">{children}</div>
    </div>
  );
}
