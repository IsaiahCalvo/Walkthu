"use client";

import { useEffect, useRef } from "react";

const ROW_SELECTOR = '[role="menuitem"], [role="option"], [role="menuitemradio"], [role="menuitemcheckbox"]';

/**
 * Survey's MenuGlide (components/MenuGlide.jsx, KAL-907 round 5): one hover
 * strip per menu, a --surface-3 band with a 3px ink bar at its left, that
 * glides to the row under the pointer (or the row a key moved to) over
 * --motion-glide on the glide curve, instead of each row lighting on its
 * own. A danger row turns it red. It fades in where it first lands and out
 * when the pointer leaves the menu. Touch never shows it.
 *
 * Put it as the FIRST child of the positioned element that holds the rows;
 * the rows must be that element's own children (globals.css .menu-glide).
 */
export function MenuGlide() {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const glide = ref.current;
    const host = glide?.parentElement;
    if (!glide || !host) return;
    let current: HTMLElement | null = null;

    const rowFrom = (target: EventTarget | null): HTMLElement | null => {
      const row = target instanceof Element ? target.closest<HTMLElement>(ROW_SELECTOR) : null;
      if (!row || row.parentElement !== host) return null;
      if ((row as HTMLButtonElement).disabled || row.getAttribute("aria-disabled") === "true") return null;
      return row;
    };
    const place = (row: HTMLElement) => {
      if (row === current) return;
      const jump = !current;
      current = row;
      glide.toggleAttribute("data-instant", jump);
      glide.toggleAttribute("data-danger", row.classList.contains("is-danger") || row.dataset.danger === "true");
      glide.style.width = `${row.offsetWidth}px`;
      glide.style.height = `${row.offsetHeight}px`;
      glide.style.transform = `translate(${row.offsetLeft}px, ${row.offsetTop}px)`;
      if (jump) void glide.offsetWidth;
      glide.setAttribute("data-on", "");
      if (jump) glide.removeAttribute("data-instant");
    };
    const hide = () => {
      current = null;
      glide.removeAttribute("data-on");
    };
    const visibleFocus = (row: HTMLElement | null) => {
      try {
        return Boolean(row?.matches(":focus-visible"));
      } catch {
        return false;
      }
    };
    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const row = rowFrom(event.target);
      if (row) place(row);
    };
    const onPointerLeave = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const focused = rowFrom(document.activeElement);
      if (focused && visibleFocus(focused)) place(focused);
      else hide();
    };
    const onFocusIn = (event: FocusEvent) => {
      const row = rowFrom(event.target);
      if (row && visibleFocus(row)) place(row);
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!host.contains(event.relatedTarget as Node | null) && !host.matches(":hover")) hide();
    };
    host.addEventListener("pointerover", onPointerOver);
    host.addEventListener("pointerleave", onPointerLeave);
    host.addEventListener("focusin", onFocusIn);
    host.addEventListener("focusout", onFocusOut);
    return () => {
      host.removeEventListener("pointerover", onPointerOver);
      host.removeEventListener("pointerleave", onPointerLeave);
      host.removeEventListener("focusin", onFocusIn);
      host.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  return (
    <span ref={ref} className="menu-glide" aria-hidden="true" data-testid="menu-glide">
      <span className="menu-glide__bar" />
    </span>
  );
}
