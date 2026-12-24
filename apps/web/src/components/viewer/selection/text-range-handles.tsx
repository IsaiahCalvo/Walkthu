"use client";

import { useEffect, useRef, useState } from "react";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { PageTextData } from "../floor-rail-pdf";
import { loadTextForPage } from "../text-highlight/page-text-registry";
import { edgeHandleStyle, type HandleLook } from "./selection-handle-look";
import { endLinesOf, stretchTextMark } from "./text-selection-marks";

/** Survey's press area round each grabber, in screen px. */
const HIT_PX = 44;
const ENDS = [
  ["start", "Move the start of the marked words"],
  ["end", "Move the end of the marked words"],
] as const;

/** The grabbers at the two ends of a picked text mark, which take in more words or fewer. */
export function TextRangeHandles({
  stroke,
  pageKey,
  width,
  height,
  scale,
  look,
  hidden,
  onHold,
  toPage,
  onPreview,
  onCommit,
}: {
  stroke: AnnotationStroke;
  pageKey: string;
  /** The page's size in page px. */
  width: number;
  height: number;
  /** Page px in one screen px. */
  scale: number;
  look?: HandleLook;
  /** Out of sight, still held: the words show what the drag takes in. */
  hidden: boolean;
  onHold: (held: boolean) => void;
  /** A pointer's place in page px. */
  toPage: (clientX: number, clientY: number) => { x: number; y: number } | null;
  onPreview: (stroke: AnnotationStroke | null) => void;
  onCommit: (stroke: AnnotationStroke) => void;
}) {
  const [pageText, setPageText] = useState<PageTextData | null>(null);
  const [draft, setDraft] = useState<AnnotationStroke | null>(null);
  const drag = useRef<{ pointerId: number; end: "start" | "end"; from: AnnotationStroke } | null>(null);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    let live = true;
    void loadTextForPage(pageKey).then((data) => {
      if (live) setPageText(data);
    });
    return () => {
      live = false;
    };
  }, [pageKey]);
  const hold = (now: boolean) => {
    setHeld(now);
    onHold(now);
  };
  const finish = (save: boolean) => {
    drag.current = null;
    hold(false);
    setDraft(null);
    if (!draft) return;
    if (save) onCommit(draft);
    onPreview(null);
  };
  const cancel = useRef<() => void>(() => {});
  useEffect(() => {
    cancel.current = () => finish(false);
  });
  useEffect(() => {
    if (!held) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      cancel.current();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [held]);

  // No words to go by: the mark keeps the ones it has.
  const markup = (draft ?? stroke).textMarkup;
  if (!pageText || !markup) return null;
  const { first, last } = endLinesOf(markup);
  const hit = HIT_PX * scale;
  return ENDS.map(([end, label]) => {
    const line = end === "start" ? first : last;
    const at = {
      x: (end === "start" ? line.left : line.right) * width,
      y: ((line.top + line.bottom) / 2) * height,
    };
    return (
      <div
        key={end}
        role="button"
        aria-label={label}
        data-text-range-handle={end}
        data-pan-interactive="true"
        data-plain-states=""
        data-tip=""
        style={{
          position: "absolute",
          left: at.x - hit / 2,
          top: at.y - hit / 2,
          width: hit,
          height: hit,
          borderRadius: hit / 2,
          cursor: "ew-resize",
          touchAction: "none",
          pointerEvents: "auto",
          zIndex: 65,
        }}
        onPointerDown={(event) => {
          if (event.button !== 0 || drag.current) return;
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.setPointerCapture?.(event.pointerId);
          drag.current = { pointerId: event.pointerId, end, from: stroke };
          hold(true);
        }}
        onPointerMove={(event) => {
          const session = drag.current;
          if (!session || session.pointerId !== event.pointerId || !session.from.textMarkup) return;
          const point = toPage(event.clientX, event.clientY);
          if (!point) return;
          const next = stretchTextMark(
            { ...session.from, textMarkup: session.from.textMarkup },
            session.end,
            { xPct: point.x / width, yPct: point.y / height },
            pageText,
          );
          if (!next) return;
          setDraft(next);
          onPreview(next);
        }}
        onPointerUp={(event) => {
          if (drag.current?.pointerId === event.pointerId) finish(true);
        }}
        onPointerCancel={(event) => {
          if (drag.current?.pointerId === event.pointerId) finish(false);
        }}
      >
        <span
          aria-hidden="true"
          data-suite-handle={look?.suite ? "" : undefined}
          style={{ ...edgeHandleStyle({ x: hit / 2, y: hit / 2 }, "v", scale, "ew-resize", look), pointerEvents: "none", ...(hidden ? { opacity: 0 } : null) }}
        />
      </div>
    );
  });
}
