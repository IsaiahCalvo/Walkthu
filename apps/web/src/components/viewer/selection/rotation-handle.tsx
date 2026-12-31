"use client";
import {
  useEffect,
  useLayoutEffect,
  useImperativeHandle,
  useRef,
  useState,
  type RefObject,
  type ButtonHTMLAttributes,
  type CSSProperties,
} from "react";
import { handlePairGap, handlePairPlaces } from "@/vendor/survey-viewer/src/utils/moveGripRoom.js";
import { placeSelectionMenu } from "./clear-menu-placement";
import { useHandlePairPlace, type GripPress } from "./handle-pair";
import { GripDisc, pairRadiusPx } from "./move-grip";
import { createPortal, flushSync } from "react-dom";
import {
  computeInputPosition,
  normalizeTypedDegrees,
} from "@/vendor/survey-viewer/src/utils/rotationInputHelpers";
import { hangOnPlan } from "@/lib/keyboard-reveal";
import { readSnapAngle } from "@/vendor/survey-viewer/src/utils/annotationPreferences.js";

/** The picked frame, whose middle is the turning centre. */
function pickedFrame(handle: HTMLElement) {
  return (
    handle.closest("[data-pdf-imported-annotation-selection-box]") ??
    handle
      .closest("[data-page-key]")
      ?.querySelector(
        handle.hasAttribute("data-group-selection-handle")
          ? "[data-stroke-group-selection] rect"
          : "[data-stroke-selection] rect",
      )
  );
}

type Point = { x: number; y: number };

/** The frame the handles stand off, in page units. */
export type HandleFrame = {
  /** The middles of its top and bottom edges. */
  top: Point;
  bottom: Point;
  /** How far off the edge the handles stand. */
  offset: number;
  /** Page units per screen pixel, and the same for the grabbers. */
  scale: number;
  handleScale: number;
  phone: boolean;
  /** True during a drag, when the handles are out of sight. */
  hidden: boolean;
  /** Degrees the box these points are drawn in is turned on its page. */
  turn?: number;
};

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "style"> & {
  frame: HandleFrame;
  /** Turns a point of the frame to where it is drawn, when the frame's box is not turned itself. */
  toPage?: (point: Point) => Point;
  /** A finger's Move grip: it stands beside this handle, always (KAL-1063). Null for a mouse. */
  grip?: GripPress | null;
  styleAt: (point: Point) => CSSProperties;
  /** Changes when the frame, the zoom or the drag state does, so the side is judged again. */
  placeKey: string;
  angle: number;
  onAngle: (degrees: number) => void;
  openEditorRef?: RefObject<(() => void) | null>;
};

export function RotationHandle({
  angle,
  onAngle,
  openEditorRef,
  frame,
  toPage = (point) => point,
  grip = null,
  styleAt,
  placeKey,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onClick,
  onPointerEnter,
  onPointerLeave,
  ...props
}: Props) {
  const button = useRef<HTMLButtonElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const down = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const [mode, setMode] = useState<"hidden" | "hover" | "drag" | "edit">(
    "hidden",
  );
  const degrees = normalizeTypedDegrees(angle) ?? 0;
  const [draft, setDraft] = useState("");
  function edit() {
    clearTimeout(timer.current);
    setDraft(String(degrees));
    setMode("edit");
  }
  useImperativeHandle(openEditorRef, () => edit);
  const stopFollowing = useRef<(() => void) | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      stopFollowing.current?.();
    },
    [],
  );
  // The drawing under it takes the pointer once a turn starts, so the button
  // gets no move or lift of its own: they are followed on the window.
  function follow(press: { pointerId: number; pointerType: string; clientX: number; clientY: number }) {
    stopFollowing.current?.();
    const at = { x: press.clientX, y: press.clientY, dragged: false };
    down.current = at;
    const slop = press.pointerType === "touch" ? 10 : 6;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== press.pointerId || at.dragged) return;
      if (Math.hypot(e.clientX - at.x, e.clientY - at.y) <= slop) return;
      at.dragged = true;
      setMode("drag");
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== press.pointerId) return;
      stop();
      if (e.type === "pointerup" && !at.dragged) edit();
      else setMode("hidden");
    };
    const stop = () => {
      down.current = null;
      stopFollowing.current = undefined;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
    };
    stopFollowing.current = stop;
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
  }
  const { scale, handleScale, phone, hidden, turn = 0 } = frame;
  const place = useHandlePairPlace({
    node: button,
    own: "rotate",
    places: handlePairPlaces({
      top: frame.top,
      bottom: frame.bottom,
      offset: frame.offset,
      gap: handlePairGap({ inverseScale: scale, handleScale }),
      move: Boolean(grip),
    }).map(({ above, rotate, move }) => ({ above, rotate: toPage(rotate!), move: move && toPage(move) })),
    scale,
    turn,
    radius: (pairRadiusPx(phone) * handleScale) / scale,
    placeKey: `${placeKey}|${Boolean(grip)}`,
    paused: () => hidden || down.current !== null,
  });
  const { above } = place;
  useLayoutEffect(() => {
    if (mode === "hidden") return;
    function position() {
      const handle = button.current,
        field = pill.current;
      if (!handle || !field) return;
      const picked = pickedFrame(handle);
      const b = picked?.getBoundingClientRect();
      const pos = computeInputPosition(
        handle.getBoundingClientRect(),
        {
          left: 0,
          top: 0,
          width: window.innerWidth,
          height: window.innerHeight,
        },
        b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null,
      );
      const clear = picked ? placeSelectionMenu(picked, {
        width: field.offsetWidth, height: field.offsetHeight,
      }, pos) : pos;
      field.style.visibility = clear ? "visible" : "hidden";
      if (clear) {
        field.style.left = clear.left + "px";
        field.style.top = clear.top + "px";
      }
    }
    position();
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    // The phone keyboard pans the plan while you type: the box rides with its handle.
    let frame = 0;
    const follow = () => {
      position();
      frame = window.requestAnimationFrame(follow);
    };
    if (mode === "edit") frame = window.requestAnimationFrame(follow);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    };
  }, [angle, mode, place.rotate.x, place.rotate.y]);
  // After the box has its place: the keyboard's room is judged from it.
  useLayoutEffect(() => {
    if (mode !== "edit" || !pill.current || !button.current) return;
    const unhang = hangOnPlan(pill.current, button.current);
    input.current?.focus({ preventScroll: true });
    input.current?.select();
    return unhang;
  }, [mode]);
  function leave() {
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () => setMode((current) => (current === "hover" ? "hidden" : current)),
      500,
    );
  }
  function finish(commit: boolean) {
    const value = normalizeTypedDegrees(draft);
    if (commit && value !== null && value !== degrees) onAngle(value);
    clearTimeout(timer.current);
    setMode("hidden");
  }
  // A press anywhere else ends the typing before it can pick another mark: the
  // pick changes on that same press, ahead of the browser's own blur, so the
  // typed angle turned the mark just pressed and left this one as it was.
  const finishRef = useRef(finish);
  useLayoutEffect(() => {
    finishRef.current = finish;
  });
  useEffect(() => {
    if (mode !== "edit") return;
    const onPress = (event: PointerEvent) => {
      if (event.target instanceof Node && pill.current?.contains(event.target)) return;
      flushSync(() => finishRef.current(true));
    };
    window.addEventListener("pointerdown", onPress, true);
    return () => window.removeEventListener("pointerdown", onPress, true);
  }, [mode]);
  return (
    <>
      <button
        {...props}
        ref={button}
        type="button"
        data-rotate-side={above ? "above" : "below"}
        style={styleAt(place.rotate)}
        onPointerEnter={(e) => {
          if (e.pointerType !== "touch") {
            clearTimeout(timer.current);
            timer.current = setTimeout(
              () =>
                setMode((current) =>
                  current === "hidden" ? "hover" : current,
                ),
              150,
            );
          }
          onPointerEnter?.(e);
        }}
        onPointerLeave={(e) => {
          leave();
          onPointerLeave?.(e);
        }}
        onPointerDown={(e) => {
          clearTimeout(timer.current);
          if (e.button === 0) follow(e);
          onPointerDown?.(e);
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClick={(e) => {
          e.stopPropagation();
          onClick?.(e);
          // A real press was handled at its lift; this is Enter or Space.
          if (e.detail === 0) edit();
        }}
      />
      {grip && place.move ? (
        <GripDisc
          {...grip}
          at={place.move}
          scale={scale}
          handleScale={handleScale}
          phone={phone}
          hidden={hidden}
          turn={-turn}
        />
      ) : null}
      {mode !== "hidden" &&
        createPortal(
          <span
            ref={pill}
            data-rotation-input-field=""
            data-keyboard-reveal-target=""
            style={{
              position: "fixed",
              zIndex: 10010,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 60,
              height: 28,
              gap: 4,
              padding: "0 8px",
              boxSizing: "border-box",
              border: `1px solid ${mode === "edit" ? "var(--accent)" : "var(--border-1)"}`,
              borderRadius: 6,
              color: "var(--text-secondary)",
              background: "var(--surface-2)",
              boxShadow: "0 4px 12px rgba(0, 0, 0, 0.3)",
            }}
            onPointerEnter={() => clearTimeout(timer.current)}
            onPointerLeave={leave}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <input
              ref={input}
              aria-label="Rotation angle in degrees"
              inputMode="numeric"
              value={mode === "edit" ? draft : degrees}
              style={{
                width: 32,
                height: 20,
                padding: 0,
                fontSize: 13,
                fontWeight: 500,
                letterSpacing: "-0.2px",
                textAlign: "center",
                background: "transparent",
                border: 0,
                outline: "none",
                color: "inherit",
              }}
              onFocus={() => {
                if (mode !== "edit") edit();
              }}
              onChange={(e) => setDraft(e.currentTarget.value)}
              onBlur={() => {
                if (mode === "edit") finish(true);
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter" || e.key === "Escape") {
                  e.preventDefault();
                  finish(e.key === "Enter");
                } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  e.preventDefault();
                  const step =
                    (e.shiftKey ? readSnapAngle() : 1) * (e.key === "ArrowUp" ? 1 : -1);
                  const value = normalizeTypedDegrees(
                    (normalizeTypedDegrees(draft) ?? degrees) + step,
                  )!;
                  setDraft(String(value));
                  onAngle(value);
                }
              }}
            />
            <span style={{ fontSize: 12, color: "var(--text-muted)", pointerEvents: "none", userSelect: "none" }}>°</span>
          </span>,
          document.body,
        )}
    </>
  );
}
