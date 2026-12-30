"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { COUNTER_ANGLE_DEG, COUNTER_MIN_SIZE_PT, COUNTER_TIP_REACH, counterBody, counterStroke } from "@/lib/counter-marks";
import type { MarkCounter } from "@/lib/survey-tool-marks";
import { counterGripPlaces, handlePairGap } from "@/vendor/survey-viewer/src/utils/moveGripRoom.js";
import { useHandlePairPlace, type GripPress } from "../selection/handle-pair";
import { GripDisc, pairRadiusPx } from "../selection/move-grip";
import {
  HANDLE_EDGE,
  HANDLE_FILL,
  HANDLE_RADIUS,
  HANDLE_RING,
  HANDLE_RING_WIDTH_PX,
  RotateGlyph,
  SUITE_FRAME_RING_PX,
  clampHandleScale,
} from "../selection/selection-handle-look";
import { ROTATE_HANDLE_CURSOR } from "../selection/handle-cursors";
import { getCounterTool } from "./counter-store";

type Point = { x: number; y: number };
type Size = { width: number; height: number };

/** Survey counts two presses closer than this as one. */
const PRESS_GAP_MS = 200;
/** Survey's gap between the pin's tip and its turn dot, in screen px. */
const TURN_DOT_GAP_PX = 6;

const radians = (deg: number) => (deg * Math.PI) / 180;

export type CounterDrag = {
  body: Point;
  angle: number;
  radius: number;
  /** From the pointer to the body, kept from the last time Shift was let go. */
  offset: Point;
  /** Shift is down: the tip stays here and the body swings round it. */
  tip: Point | null;
  pointer: Point;
};

export function startCounterDrag(at: Point, radius: number, page: Size): CounterDrag {
  return moveCounterDrag(
    { body: at, angle: COUNTER_ANGLE_DEG, radius, offset: { x: 0, y: 0 }, tip: null, pointer: at },
    at,
    page,
  );
}

const tipOf = ({ body, angle, radius }: CounterDrag): Point => ({
  x: body.x + radius * COUNTER_TIP_REACH * Math.cos(radians(angle)),
  y: body.y + radius * COUNTER_TIP_REACH * Math.sin(radians(angle)),
});

/** Survey's applyCounterDragMove: slide the pin, or swing it round its tip with Shift. */
export function moveCounterDrag(drag: CounterDrag, pointer: Point, page: Size): CounterDrag {
  let { body, angle } = drag;
  if (drag.tip) {
    const dx = pointer.x - drag.tip.x;
    const dy = pointer.y - drag.tip.y;
    const reach = Math.hypot(dx, dy);
    if (reach >= 0.001) {
      const arm = drag.radius * COUNTER_TIP_REACH;
      body = { x: drag.tip.x + (arm * dx) / reach, y: drag.tip.y + (arm * dy) / reach };
      angle = ((Math.atan2(-dy, -dx) * 180) / Math.PI + 360) % 360;
    }
  } else {
    body = { x: pointer.x + drag.offset.x, y: pointer.y + drag.offset.y };
  }
  const clamp = (value: number, size: number) => Math.max(drag.radius, Math.min(size - drag.radius, value));
  return { ...drag, pointer, angle, body: { x: clamp(body.x, page.width), y: clamp(body.y, page.height) } };
}

export function holdCounterTip(drag: CounterDrag, held: boolean, page: Size): CounterDrag {
  if (held === Boolean(drag.tip)) return drag;
  if (held) return moveCounterDrag({ ...drag, tip: tipOf(drag) }, drag.pointer, page);
  return {
    ...drag,
    tip: null,
    offset: { x: drag.body.x - drag.pointer.x, y: drag.body.y - drag.pointer.y },
  };
}

/**
 * Press, slide and let go to drop a pin, as Survey. The page's own handlers
 * never see the rest of the press: it is followed on the window.
 */
export function useCounterPlacement({
  page,
  toPage,
  nextPin,
  onPlace,
}: {
  /** The page in points. */
  page: Size | null;
  /** A pointer's place on the page, in points. */
  toPage: (clientX: number, clientY: number) => Point | null;
  nextPin: () => { counter: MarkCounter; pinColor: string; pinOpacity: number; numberColor: string };
  onPlace: (stroke: AnnotationStroke) => void;
}) {
  const [preview, setPreview] = useState<AnnotationStroke | null>(null);
  const live = useRef({ page, toPage, onPlace });
  useEffect(() => {
    live.current = { page, toPage, onPlace };
  });
  const lastPress = useRef(-PRESS_GAP_MS);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const begin = useCallback(
    (event: ReactPointerEvent<Element>): boolean => {
      const { page: size } = live.current;
      const at = live.current.toPage(event.clientX, event.clientY);
      if (!size || !at || stop.current || event.button !== 0) return false;
      if (event.timeStamp - lastPress.current < PRESS_GAP_MS) return true;
      lastPress.current = event.timeStamp;
      const { pointerId } = event;
      const pin = nextPin();
      let drag = startCounterDrag(at, Math.max(COUNTER_MIN_SIZE_PT, getCounterTool().sizePt), size);
      if (event.shiftKey) drag = holdCounterTip(drag, true, size);
      const stroke = () =>
        counterStroke({
          center: drag.body,
          radius: drag.radius,
          page: size,
          pinColor: pin.pinColor,
          pinOpacity: pin.pinOpacity,
          numberColor: pin.numberColor,
          counter: { ...pin.counter, pointerAngle: Math.round(drag.angle * 1000) / 1000 },
        }) as AnnotationStroke;
      const show = (next: CounterDrag) => {
        drag = next;
        setPreview(stroke());
      };
      const end = () => {
        window.removeEventListener("pointermove", onMove, true);
        window.removeEventListener("pointerup", onUp, true);
        window.removeEventListener("pointercancel", onCancel, true);
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("keyup", onKey, true);
        stop.current = null;
        setPreview(null);
      };
      const follow = (move: PointerEvent) => {
        const point = live.current.toPage(move.clientX, move.clientY);
        if (point) show(moveCounterDrag(drag, point, size));
      };
      const onMove = (move: PointerEvent) => {
        if (move.pointerId === pointerId) follow(move);
      };
      const onUp = (up: PointerEvent) => {
        if (up.pointerId !== pointerId) return;
        follow(up);
        // Saved first, so the pin is on the page when its preview goes.
        live.current.onPlace(stroke());
        end();
      };
      const onCancel = (gone: PointerEvent) => {
        if (gone.pointerId === pointerId) end();
      };
      const onKey = (key: KeyboardEvent) => {
        if (key.key === "Escape" && key.type === "keydown") {
          key.preventDefault();
          key.stopImmediatePropagation();
          end();
        } else if (key.key === "Shift") {
          show(holdCounterTip(drag, key.type === "keydown", size));
        }
      };
      window.addEventListener("pointermove", onMove, true);
      window.addEventListener("pointerup", onUp, true);
      window.addEventListener("pointercancel", onCancel, true);
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("keyup", onKey, true);
      stop.current = end;
      show(drag);
      return true;
    },
    [nextPin],
  );
  return { preview, begin };
}

/**
 * A picked pin's one grabber (Survey): a dot past the tail that turns it. The
 * pin shows no frame and no size grabbers; a drag on the pin moves it.
 */
export function CounterTurnHandle({
  stroke,
  width,
  height,
  scale,
  screenScale = scale,
  phone = false,
  grip = null,
  hidden = false,
  toPage,
  pressOnMark,
  onPreview,
  onCommit,
}: {
  stroke: AnnotationStroke;
  /** The page's size in page px. */
  width: number;
  height: number;
  /** Page px in one screen px, for the grabbers (it stops growing far out). */
  scale: number;
  /** The same with no stop. */
  screenScale?: number;
  phone?: boolean;
  /** A finger's Move grip: it stands beside the turn grabber, as its twin (KAL-1063). */
  grip?: GripPress | null;
  hidden?: boolean;
  /** A pointer's place in page px. */
  toPage: (clientX: number, clientY: number) => Point | null;
  /** Hands a press that lands on the mark itself to the mark; true when it did. */
  pressOnMark: (event: ReactPointerEvent<HTMLElement>) => boolean;
  onPreview: (stroke: AnnotationStroke | null) => void;
  onCommit: (stroke: AnnotationStroke) => void;
}) {
  const drag = useRef<{ pointerId: number; from: AnnotationStroke; draft: AnnotationStroke | null } | null>(null);
  const [draft, setDraft] = useState<AnnotationStroke | null>(null);
  const [held, setHeld] = useState(false);
  const finish = (save: boolean) => {
    const session = drag.current;
    drag.current = null;
    setHeld(false);
    setDraft(null);
    if (!session?.draft) return;
    if (save) onCommit(session.draft);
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

  const shown = draft ?? stroke;
  const body = counterBody(shown.points, { width, height });
  const unit = clampHandleScale(scale);
  const dot = (grip ? pairRadiusPx(phone) : HANDLE_RADIUS) * unit;
  const angle = radians(shown.counter?.pointerAngle ?? 0);
  const centre = body?.center ?? { x: 0, y: 0 };
  const reach = (body?.radius ?? 0) * COUNTER_TIP_REACH + dot + TURN_DOT_GAP_PX * unit;
  const at = { x: centre.x + Math.cos(angle) * reach, y: centre.y + Math.sin(angle) * reach };
  const button = useRef<HTMLButtonElement>(null);
  const gripHidden = hidden || held;
  const place = useHandlePairPlace({
    node: button,
    own: "rotate",
    places: counterGripPlaces({
      centre,
      rotate: at,
      gap: handlePairGap({ inverseScale: screenScale, handleScale: unit }),
      clearance: (body?.radius ?? 0) + dot + 4 * unit,
    }),
    scale: screenScale,
    radius: dot / screenScale,
    placeKey: [at.x, at.y, screenScale, gripHidden, Boolean(grip)].join(),
    paused: () => gripHidden || !grip,
  });
  if (!body || !shown.counter) return null;
  const hit = grip ? Math.max(36 * screenScale, dot * 2) : (HANDLE_RADIUS * 2 + 8) * unit;
  const ring = (grip ? SUITE_FRAME_RING_PX : HANDLE_RING_WIDTH_PX) * unit;
  const size = dot * 2 + ring;

  return (
    <>
    <button
      ref={button}
      type="button"
      aria-label="Turn pin"
      tabIndex={-1}
      data-selection-handle="counter-turn"
      data-counter-rotate-grabber=""
      data-pan-interactive="true"
      data-tip=""
      style={{
        position: "absolute",
        left: at.x - hit / 2,
        top: at.y - hit / 2,
        width: hit,
        height: hit,
        padding: 0,
        border: 0,
        background: "transparent",
        display: "grid",
        placeItems: "center",
        cursor: ROTATE_HANDLE_CURSOR,
        pointerEvents: hidden ? "none" : "auto",
        opacity: hidden ? 0 : 1,
        touchAction: "none",
        zIndex: 65,
      }}
      onPointerDown={(event) => {
        if (event.button !== 0 || drag.current) return;
        // On the pin itself (a finger's pad reaches over it) the press is the pin's.
        if (pressOnMark(event)) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        drag.current = { pointerId: event.pointerId, from: stroke, draft: null };
        setHeld(true);
      }}
      onPointerMove={(event) => {
        const session = drag.current;
        if (!session || session.pointerId !== event.pointerId) return;
        const point = toPage(event.clientX, event.clientY);
        if (!point) return;
        const pointerAngle =
          Math.round(((Math.atan2(point.y - body.center.y, point.x - body.center.x) * 180) / Math.PI) * 1000) / 1000;
        const next = { ...session.from, counter: { ...session.from.counter!, pointerAngle } };
        session.draft = next;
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
        style={{
          width: size,
          height: size,
          boxSizing: "border-box",
          display: "grid",
          placeItems: "center",
          borderRadius: "50%",
          background: HANDLE_FILL,
          color: "#000000",
          border: `${ring}px solid ${grip ? HANDLE_EDGE : HANDLE_RING}`,
          boxShadow: `0 ${unit}px ${(grip ? 5 : 3) * unit}px rgba(0,0,0,0.25)`,
          ["--rotate-glyph" as string]: `${(phone ? 15 : 14) * unit}px`,
        }}
      >
        {grip ? <RotateGlyph /> : null}
      </span>
    </button>
    {grip ? (
      <GripDisc {...grip} at={place.move} scale={screenScale} handleScale={unit} phone={phone} hidden={gripHidden} />
    ) : null}
    </>
  );
}
