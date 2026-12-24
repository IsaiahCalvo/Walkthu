"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { MeasureDimension } from "@/lib/measure/measure-scale";
import {
  dimensionCaptionOffset,
  dimensionCaptionTurn,
  dimensionLeader,
  normalizeDimensionCaptionTurn,
  normalizeDimensionLeader,
} from "@/vendor/survey-viewer/src/utils/measure/dimensionLine";
import { savedMeasureMark, strokeDimension } from "../stroke-layer/measured-mark";
import type { PageSizePt } from "../stroke-layer/measure-tool";
import { GRAB_HANDLE_CURSOR } from "./handle-cursors";
import { HANDLE_FILL, HANDLE_RING, HANDLE_RING_WIDTH_PX, secondaryHandleStyle, type HandleLook } from "./selection-handle-look";

type Point = { x: number; y: number };
type Grabber = "leader" | "caption" | "caption-turn";

/** Survey's sizes, in screen px: the turn dot's height over the words, and the leader pill. */
const TURN_DOT_RISE = 14;
const PILL = { long: 20, short: 8 };
/** Within this many degrees of level the words rest at the line's own angle. */
const LEVEL_DEG = 3;

const round2 = (n: number) => Math.round(n * 100) / 100;
const radians = (deg: number) => (deg * Math.PI) / 180;

/** The dimension settings with one grabber dragged from `from` to `to` (points). */
export function dragDimension(
  grabber: Grabber,
  start: { dim: MeasureDimension; leader: number; offset: Point; turn: number; line: { start: Point; end: Point }; caption: Point },
  from: Point,
  to: Point,
  shift = false,
): MeasureDimension {
  const dim = { ...start.dim };
  if (grabber === "leader") {
    const dx = start.line.end.x - start.line.start.x;
    const dy = start.line.end.y - start.line.start.y;
    const length = Math.hypot(dx, dy);
    if (length <= 1e-6) return dim;
    const leader = normalizeDimensionLeader(
      start.leader + ((to.x - from.x) * dy - (to.y - from.y) * dx) / length,
    );
    if (leader !== null) dim.leader = leader;
    return dim;
  }
  if (grabber === "caption") {
    const captionOffset = { x: round2(start.offset.x + to.x - from.x), y: round2(start.offset.y + to.y - from.y) };
    // Dropped back within 1 pt of its own spot, the words go back on the line.
    if (Math.hypot(captionOffset.x, captionOffset.y) < 1) delete dim.captionOffset;
    else dim.captionOffset = captionOffset;
    return dim;
  }
  const angle = (p: Point) => (Math.atan2(p.y - start.caption.y, p.x - start.caption.x) * 180) / Math.PI;
  let turn = normalizeDimensionCaptionTurn(start.turn + angle(to) - angle(from));
  if (shift) turn = normalizeDimensionCaptionTurn(Math.round(turn / 15) * 15);
  else if (Math.abs(turn) < LEVEL_DEG) turn = 0;
  if (turn) dim.captionTurn = turn;
  else delete dim.captionTurn;
  return dim;
}

/**
 * A picked Length's own grabbers, as Survey: drag the words anywhere, turn
 * them with the dot over them, and drag the pill to set the line off from
 * what it measures. The two end dots are the line's own.
 */
export function DimensionHandles({
  stroke,
  size,
  pageWidth,
  line,
  scale,
  look,
  hidden = false,
  toPage,
  onPreview,
  onCommit,
}: {
  stroke: AnnotationStroke;
  size: PageSizePt | null;
  pageWidth: number;
  /** The measured ends, in page px. */
  line: { start: Point; end: Point };
  /** Page px in one screen px. */
  scale: number;
  look?: HandleLook;
  hidden?: boolean;
  /** A pointer's place in page px. */
  toPage: (clientX: number, clientY: number) => Point | null;
  /** Draws the mark mid-drag; null goes back to the saved one. */
  onPreview: (stroke: AnnotationStroke | null) => void;
  onCommit: (stroke: AnnotationStroke) => void;
}) {
  const [draft, setDraft] = useState<AnnotationStroke | null>(null);
  const [held, setHeld] = useState(false);
  const drag = useRef<{
    grabber: Grabber;
    pointerId: number;
    from: Point;
    stroke: AnnotationStroke;
    start: Parameters<typeof dragDimension>[1];
    draft: AnnotationStroke | null;
  } | null>(null);
  const cancel = useRef<() => void>(() => {});

  const finish = (save: boolean) => {
    const session = drag.current;
    drag.current = null;
    setHeld(false);
    setDraft(null);
    if (!session?.draft) return;
    if (save && JSON.stringify(session.draft.measure) !== JSON.stringify(session.stroke.measure)) onCommit(session.draft);
    onPreview(null);
  };
  useEffect(() => {
    cancel.current = () => finish(false);
  });
  // Escape puts the mark back and keeps it picked, as every other grabber does.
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

  if (!size || stroke.measure?.kind !== "length" || !(pageWidth > 0)) return null;
  const drawing = strokeDimension(draft ?? stroke, size, pageWidth);
  const mark = savedMeasureMark(stroke, size, pageWidth);
  if (!drawing || !mark) return null;
  const { k, layout } = drawing;
  const { geo } = layout;
  const toPt = (point: Point) => ({ x: point.x / k, y: point.y / k });

  const begin = (grabber: Grabber) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || drag.current) return;
    const at = toPage(event.clientX, event.clientY);
    if (!at) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = {
      grabber,
      pointerId: event.pointerId,
      from: toPt(at),
      stroke,
      start: {
        dim: stroke.measure?.dim ?? {},
        leader: dimensionLeader(mark),
        offset: dimensionCaptionOffset(mark) ?? { x: 0, y: 0 },
        turn: dimensionCaptionTurn(mark),
        line: { start: toPt(line.start), end: toPt(line.end) },
        caption: { x: geo.caption.x, y: geo.caption.y },
      },
      draft: null,
    };
    setHeld(true);
  };
  const events = {
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      const session = drag.current;
      if (!session || session.pointerId !== event.pointerId) return;
      const at = toPage(event.clientX, event.clientY);
      if (!at) return;
      event.stopPropagation();
      const { dim: _old, ...measure } = session.stroke.measure!;
      const dim = dragDimension(session.grabber, session.start, session.from, toPt(at), event.shiftKey);
      const next = {
        ...session.stroke,
        measure: Object.keys(dim).length > 0 ? { ...measure, dim } : measure,
      } as AnnotationStroke;
      session.draft = next;
      setDraft(next);
      onPreview(next);
    },
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => {
      if (drag.current?.pointerId !== event.pointerId) return;
      event.stopPropagation();
      finish(true);
    },
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => {
      if (drag.current?.pointerId === event.pointerId) finish(false);
    },
  };

  const fade = hidden ? { opacity: 0 } : null;
  const caption = { x: geo.caption.x * k, y: geo.caption.y * k, angle: geo.caption.angle };
  const box = { w: (layout.captionWidth + 4) * k, h: (layout.captionHeight + 2) * k };
  const up = { x: Math.sin(radians(caption.angle)), y: -Math.cos(radians(caption.angle)) };
  const rise = box.h / 2 + TURN_DOT_RISE * scale;
  const dot = { x: caption.x + up.x * rise, y: caption.y + up.y * rise };
  // Words on the line take its middle, so the pill sits a quarter along.
  const along = stroke.measure.dim?.caption === "above" ? 0.5 : 0.25;
  const pill = {
    x: (geo.a.x + (geo.b.x - geo.a.x) * along) * k,
    y: (geo.a.y + (geo.b.y - geo.a.y) * along) * k,
    angle: (Math.atan2(line.end.y - line.start.y, line.end.x - line.start.x) * 180) / Math.PI,
  };
  const pillBox = {
    w: (PILL.long + HANDLE_RING_WIDTH_PX) * scale,
    h: (PILL.short + HANDLE_RING_WIDTH_PX) * scale,
  };
  const pad = secondaryHandleStyle(pill, scale, GRAB_HANDLE_CURSOR, look);

  return (
    <>
      {layout.lines.length > 0 ? (
        <>
          <button
            type="button"
            data-selection-handle="dim-caption"
            data-pan-interactive="true"
            aria-label="Move the words"
            data-tip=""
            style={{
              position: "absolute",
              left: caption.x - box.w / 2,
              top: caption.y - box.h / 2,
              width: box.w,
              height: box.h,
              padding: 0,
              border: 0,
              background: "transparent",
              boxShadow: "none",
              transform: `rotate(${caption.angle}deg)`,
              cursor: held ? "grabbing" : "grab",
              touchAction: "none",
              zIndex: 65,
            }}
            {...events}
            onPointerDown={begin("caption")}
          />
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              left: caption.x - scale / 2,
              top: caption.y - rise,
              width: scale,
              height: rise - box.h / 2,
              background: HANDLE_RING,
              transformOrigin: `50% ${rise}px`,
              transform: `rotate(${caption.angle}deg)`,
              pointerEvents: "none",
              zIndex: 65,
              ...fade,
            }}
          />
          <button
            type="button"
            data-selection-handle="dim-caption-turn"
            data-pan-interactive="true"
            aria-label="Turn the words"
            data-tip=""
            className="selection-handle-hit"
            style={{ ...secondaryHandleStyle(dot, scale, held ? "grabbing" : "grab", look), ...fade }}
            {...events}
            onPointerDown={begin("caption-turn")}
          />
        </>
      ) : null}
      <button
        type="button"
        data-selection-handle="dim-leader"
        data-pan-interactive="true"
        aria-label="Move the dimension line"
        data-tip=""
        className="selection-handle-hit"
        style={{
          ...pad,
          left: pill.x - pillBox.w / 2,
          top: pill.y - pillBox.h / 2,
          width: pillBox.w,
          height: pillBox.h,
          borderRadius: pillBox.h / 2,
          background: HANDLE_FILL,
          transform: `rotate(${pill.angle}deg)`,
          ...fade,
        }}
        {...events}
        onPointerDown={begin("leader")}
      />
    </>
  );
}
