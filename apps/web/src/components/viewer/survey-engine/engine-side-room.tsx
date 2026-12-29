"use client";

// Survey's page engine keeps one size while side panels open over it, and
// moves the page beside them on the panel's own clock (Survey
// PdfjsViewerContainer.jsx, viewerSideOverlay.js). Walkthru's panels take
// their room from the drawing instead, so the engine runs on under them
// (ENGINE_UNDER_PANELS) and these two unseen boxes stand where the panels are:
// Survey's own class, attribute and slide names, which the engine reads. The
// page then makes one move, from where it was to where it goes.

import { useLayoutEffect, useRef } from "react";
import { registerViewerSideOccluder } from "@/vendor/survey-viewer";
import { prefersReducedMotion } from "@/lib/motion";
import { keepGlideThroughStalls } from "@/lib/panel-glide";
import "../side-panel-slide.css";
import { LEFT_PANEL_ROOM_ATTR, takeLeftPanelRoom } from "../left-panel-room";
import { viewerScopeFor } from "../viewer-scope";

/** The open left panel's width, written by the rail (left-panel-room.ts). */
const LEFT = "var(--left-panel-width, 0px)";
/** What the right side takes past the closed strip: Notes, the Node panel, Properties. */
const RIGHT =
  "max(0px, var(--notes-rail-width, 0px) + var(--pin-sidebar-width, 0px) + var(--properties-dock-width, 0px) - 48px)";

export const ENGINE_UNDER_PANELS = {
  left: `calc(-1 * ${LEFT})`,
  right: `calc(-1 * ${RIGHT})`,
} as const;

type Side = "left" | "right";

export function EngineSideRoom() {
  const leftRef = useRef<HTMLDivElement | null>(null);
  const rightRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const left = leftRef.current;
    const right = rightRef.current;
    const slider = left?.firstElementChild as HTMLElement | null;
    if (!left || !right || !slider) return;
    const scope = viewerScopeFor(left);
    const releases = [
      // The engine's own box, around this one, runs on under the panel.
      takeLeftPanelRoom(scope, left.parentElement ? [left.parentElement, left] : [left]),
      registerViewerSideOccluder(left),
      registerViewerSideOccluder(right),
    ];
    const boxes: Record<Side, { box: HTMLElement; slides: HTMLElement; width: number | null }> = {
      left: { box: left, slides: slider, width: null },
      right: { box: right, slides: right, width: null },
    };

    const read = (side: Side) => {
      const entry = boxes[side];
      const width = entry.box.offsetWidth;
      const before = entry.width;
      if (width === before) return;
      entry.width = width;
      if (before !== null && !prefersReducedMotion()) {
        // Start the slide anew, on this frame's time, as the panel's own is
        // (lib/panel-glide.ts data-panel-glide-sync).
        entry.slides.dataset.panelSlide = "";
        entry.slides.getAnimations?.();
        entry.slides.dataset.panelSlide = `${side}-${width > before ? "in" : "out"}`;
        const now = document.timeline?.currentTime;
        entry.slides.getAnimations?.().forEach((slide) => {
          if (now != null) slide.startTime = now;
        });
        if (now != null) keepGlideThroughStalls(Number(now));
      }
      // The engine measures at once when this is written, even with the same
      // word again (its MutationObserver).
      if (width > 0) entry.box.setAttribute("data-viewer-occluder", "side");
      else entry.box.removeAttribute("data-viewer-occluder");
    };
    const readAll = () => {
      read("left");
      read("right");
    };
    readAll();

    // The rails write their widths on the viewer's own root.
    const observer = typeof MutationObserver === "function" && scope ? new MutationObserver(readAll) : null;
    if (scope) observer?.observe(scope, { attributes: true, attributeFilter: ["style", LEFT_PANEL_ROOM_ATTR] });
    return () => {
      observer?.disconnect();
      releases.forEach((release) => release());
    };
  }, []);

  return (
    <>
      <div
        ref={leftRef}
        aria-hidden
        data-testid="engine-left-room"
        className="left-rail pointer-events-none invisible absolute inset-y-0 left-0"
        style={{ width: LEFT }}
      >
        <div className="left-rail__panel h-full w-full" />
      </div>
      <div
        ref={rightRef}
        aria-hidden
        data-testid="engine-right-room"
        className="pointer-events-none invisible absolute inset-y-0 right-0"
        style={{ width: RIGHT }}
      />
    </>
  );
}
