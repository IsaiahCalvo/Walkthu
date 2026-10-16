"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import "./temporary-scroll-list.css";

type TemporaryScrollListProps = {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  "aria-label"?: string;
};

/** A transient read-out; scrolling and pointer interaction stay with the list. */
export function TemporaryScrollList({
  children, className, style, "aria-label": label,
}: TemporaryScrollListProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const verticalRef = useRef<HTMLSpanElement>(null);
  const horizontalRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    const thumbs = [verticalRef.current, horizontalRef.current];
    if (!viewport || !content) return;
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    let fadeTimer: ReturnType<typeof setTimeout> | undefined;
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let reducedMotion = motion?.matches ?? false;
    const clearTimers = () => {
      clearTimeout(holdTimer);
      clearTimeout(fadeTimer);
    };
    const hide = () => {
      clearTimers();
      for (const thumb of thumbs) {
        if (!thumb) continue;
        thumb.hidden = true;
        thumb.style.opacity = "0";
        thumb.dataset.state = "hidden";
      }
    };
    const showAxis = (
      thumb: HTMLSpanElement | null, viewportSize: number, contentSize: number,
      scrollOffset: number, vertical: boolean,
    ) => {
      if (!thumb) return;
      const overflow = contentSize - viewportSize;
      if (overflow <= 2 || viewportSize <= 4) {
        thumb.hidden = true;
        thumb.style.opacity = "0";
        thumb.dataset.state = "hidden";
        return;
      }
      const track = viewportSize - 4;
      const size = Math.min(track, Math.max(28, track * viewportSize / contentSize));
      const offset = 2 + Math.min(1, Math.max(0, scrollOffset / overflow)) * (track - size);
      thumb.style[vertical ? "height" : "width"] = `${size}px`;
      thumb.style[vertical ? "top" : "left"] = `${offset}px`;
      thumb.style.transition = "none";
      thumb.hidden = false;
      thumb.style.opacity = "1";
      thumb.dataset.state = "visible";
    };
    const onScroll = () => {
      clearTimers();
      showAxis(thumbs[0], viewport.clientHeight, viewport.scrollHeight, viewport.scrollTop, true);
      showAxis(thumbs[1], viewport.clientWidth, viewport.scrollWidth, viewport.scrollLeft, false);
      if (thumbs.every((thumb) => !thumb || thumb.hidden)) return;
      holdTimer = setTimeout(() => {
        if (reducedMotion) { hide(); return; }
        for (const thumb of thumbs) {
          if (!thumb || thumb.hidden) continue;
          thumb.style.transition = "opacity 200ms ease-out";
          thumb.style.opacity = "0";
          thumb.dataset.state = "fading";
        }
        fadeTimer = setTimeout(hide, 200);
      }, 600);
    };
    const onMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      if (reducedMotion && thumbs.some((thumb) => thumb?.dataset.state === "fading")) hide();
    };
    viewport.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", hide);
    motion?.addEventListener?.("change", onMotionChange);
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(hide);
    resizeObserver?.observe(viewport);
    resizeObserver?.observe(content);
    const mutationObserver = typeof MutationObserver === "undefined" ? null : new MutationObserver(hide);
    mutationObserver?.observe(content, { childList: true, subtree: true, characterData: true, attributes: true });
    return () => {
      clearTimers();
      viewport.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", hide);
      motion?.removeEventListener?.("change", onMotionChange);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, []);

  return (
    <div className={["temporary-scroll-list", className].filter(Boolean).join(" ")} style={style}>
      <div ref={viewportRef} className="temporary-scroll-list__viewport" role="region" aria-label={label} tabIndex={0}>
        <div ref={contentRef} className="temporary-scroll-list__content">{children}</div>
      </div>
      <span ref={verticalRef} className="temporary-scroll-list__thumb temporary-scroll-list__thumb--vertical" data-scroll-thumb="vertical" data-state="hidden" aria-hidden="true" hidden />
      <span ref={horizontalRef} className="temporary-scroll-list__thumb temporary-scroll-list__thumb--horizontal" data-scroll-thumb="horizontal" data-state="hidden" aria-hidden="true" hidden />
    </div>
  );
}
