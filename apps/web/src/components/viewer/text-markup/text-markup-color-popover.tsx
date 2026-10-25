"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { placeUnderOpenerAvoiding } from "../survey/utils/responsiveToolbar";
import { computeTextMarkupPickerPosition } from "../survey/utils/pdfTextMarkup";

type Rect = { left: number; top: number; width: number; height: number };

/** AppShell's text-mark palette placement, outside the host row's clip. */
export function TextMarkupColorPopover({
  getAnchor,
  getHost,
  selectionRect,
  children,
}: {
  getAnchor: () => Element | null;
  getHost: () => Element | null;
  selectionRect?: Rect;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const node = panel.current;
      if (!node) return;
      const opener = getAnchor();
      const underOpener = opener
        ? placeUnderOpenerAvoiding({
            anchorRect: opener.getBoundingClientRect(),
            popoverWidth: node.offsetWidth || 210,
            popoverHeight: node.offsetHeight || 258,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
            avoidRect: selectionRect,
          })
        : null;
      const position = underOpener || computeTextMarkupPickerPosition(selectionRect, {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        hostBottom: getHost()?.getBoundingClientRect().bottom || 35,
      });
      node.style.left = `${position.left}px`;
      node.style.top = `${position.top}px`;
    };
    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    if (panel.current) observer?.observe(panel.current);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [getAnchor, getHost, selectionRect]);
  return createPortal(
    <div ref={panel} data-text-markup-host="" className="survey-controls" role="dialog" aria-label="Text markup color"
      style={{ position: "fixed", left: 0, top: 0, width: 210, zIndex: 5900 }}>
      {children}
    </div>,
    document.body,
  );
}
