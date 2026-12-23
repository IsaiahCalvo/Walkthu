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
import { guardRotateFlip } from "@/vendor/survey-viewer/src/utils/rotateGrabberRoom.js";
import { placeSelectionMenu } from "./clear-menu-placement";
import { rotateGoesAbove } from "./rotate-room";
import { createPortal } from "react-dom";
import {
  computeInputPosition,
  normalizeTypedDegrees,
} from "@/vendor/survey-viewer/src/utils/rotationInputHelpers";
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

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "style"> & {
  /** Where it sits: below the frame, or above it when something covers that spot. */
  styleAt: (above: boolean) => CSSProperties;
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
  const [above, setAbove] = useState(false);
  const flips = useRef<{ key: string | null; flips: number }>({ key: null, flips: 0 });
  // Survey's SVGSelectionOverlay: judge the side now, on the next frame and
  // once the page and the bars have settled, and again on every scroll.
  useLayoutEffect(() => {
    const check = () => {
      const handle = button.current;
      const frame = handle && !down.current ? pickedFrame(handle) : null;
      if (!handle || !frame) return;
      const box = frame.getBoundingClientRect();
      const wanted = rotateGoesAbove(
        handle,
        { x: box.left + box.width / 2, y: box.top + box.height / 2 },
        above,
      );
      const place = `${placeKey}|${Math.round(box.left)},${Math.round(box.top)}`;
      const next = guardRotateFlip(flips.current, place, above, wanted);
      if (next !== above) setAbove(next);
    };
    check();
    let frame = requestAnimationFrame(() => {
      frame = 0;
      check();
    });
    const settle = setTimeout(check, 250);
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        check();
      });
    };
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
      clearTimeout(settle);
    };
  }, [placeKey, above]);
  useLayoutEffect(() => {
    if (mode !== "edit") return;
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, [mode]);
  useLayoutEffect(() => {
    if (mode === "hidden") return;
    function position() {
      const handle = button.current,
        field = pill.current;
      if (!handle || !field) return;
      const frame = pickedFrame(handle);
      const b = frame?.getBoundingClientRect();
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
      const clear = frame ? placeSelectionMenu(frame, {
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
    return () => {
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    };
  }, [angle, mode, above]);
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
  return (
    <>
      <button
        {...props}
        ref={button}
        type="button"
        data-rotate-side={above ? "above" : "below"}
        style={styleAt(above)}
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
      {mode !== "hidden" &&
        createPortal(
          <span
            ref={pill}
            data-rotation-input-field=""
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
