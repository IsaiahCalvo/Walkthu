"use client";

// Rotation input pill: an HTML degree input portaled next to the SVG rotation
// handle. Ported from Survey's RotationInputField.jsx, minus its diagnostic
// scaffolding and Electron-specific key interception.
//
// - Uncontrolled <input>: user keystrokes are never lost to reconciliation;
//   a sync effect pushes external angle changes in while the user isn't
//   focused (or always while a rotation drag is active — drag wins).
// - Always upright (never rotates with the shape); positions radially
//   outward from the shape center through the mtr handle.
// - Enter commits, Escape cancels, blur commits, ArrowUp/Down = ±1°,
//   Shift+Arrow = ±45°, digits only.

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  computeInputPosition,
  normalizeTypedDegrees,
} from "./rotation-input-model";

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif';

const INPUT_WIDTH = 60;
const INPUT_HEIGHT = 28;
const GAP_ABOVE = 16;
const EDGE_MARGIN = 4;

export type RotationInputFieldProps = {
  /** The SVG hosting the selection overlay (used to find the mtr handle). */
  svgRef: React.RefObject<SVGSVGElement | null>;
  /** Portal target — the page wrapper div hosting the selection layer. */
  hostEl: HTMLElement | null;
  /** Current session angle in degrees [0, 360). Live angle while rotating. */
  angle: number;
  isRotating: boolean;
  isVisible: boolean;
  /** Shape center in page px — pill anchors radially outward through mtr. */
  shapeCenterPagePx: { x: number; y: number } | null;
  onCommit: (angleDeg: number) => void;
  onCancel: () => void;
  onHoverChange: (hovered: boolean) => void;
};

export function RotationInputField({
  svgRef,
  hostEl,
  angle,
  isRotating,
  isVisible,
  shapeCenterPagePx,
  onCommit,
  onCancel,
  onHoverChange,
}: RotationInputFieldProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);
  // Host rect cached per visible session so a 60fps rotation drag doesn't
  // trigger a layout reflow per frame; only the handle rect is re-read.
  const cachedHostRectRef = useRef<DOMRect | null>(null);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!isVisible || !svgEl || !hostEl) return;
    const handleEl = svgEl.querySelector('[data-rotation-handle="mtr"]');
    if (!handleEl) return;
    if (!cachedHostRectRef.current) {
      cachedHostRectRef.current = hostEl.getBoundingClientRect();
    }
    const handleRect = (handleEl as SVGGraphicsElement).getBoundingClientRect();

    // Convert the shape center from page px → screen px so both anchors are
    // in the same frame for the radial vector math.
    let shapeCenterScreen: { x: number; y: number } | null = null;
    if (shapeCenterPagePx && svgEl.clientWidth > 0 && svgEl.clientHeight > 0) {
      const svgRect = svgEl.getBoundingClientRect();
      shapeCenterScreen = {
        x:
          svgRect.left +
          (shapeCenterPagePx.x / svgEl.clientWidth) * svgRect.width,
        y:
          svgRect.top +
          (shapeCenterPagePx.y / svgEl.clientHeight) * svgRect.height,
      };
    }

    const next = computeInputPosition(
      handleRect,
      cachedHostRectRef.current,
      shapeCenterScreen,
      INPUT_WIDTH,
      INPUT_HEIGHT,
      GAP_ABOVE,
      EDGE_MARGIN,
    );
    setPosition((prev) =>
      prev.left === next.left && prev.top === next.top ? prev : next,
    );
  }, [angle, isVisible, isRotating, svgRef, hostEl, shapeCenterPagePx]);

  useEffect(() => {
    if (!isVisible) cachedHostRectRef.current = null;
  }, [isVisible]);

  // Sync external angle into the uncontrolled input when the user isn't
  // focused, or always during a rotation drag (drag wins over typing).
  useEffect(() => {
    if (!inputRef.current) return;
    if (!isFocused || isRotating) {
      const next = String(Math.round(angle));
      if (inputRef.current.value !== next) {
        inputRef.current.value = next;
      }
    }
  }, [angle, isFocused, isRotating]);

  const commitTyped = useCallback(() => {
    const raw = inputRef.current?.value;
    const normalized = normalizeTypedDegrees(raw ?? null);
    if (normalized === null) {
      // Invalid or empty input = silent revert.
      if (inputRef.current) inputRef.current.value = String(Math.round(angle));
      onCancel();
      return;
    }
    onCommit(normalized);
  }, [angle, onCancel, onCommit]);

  const handleKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLInputElement>) => {
      // Keep viewer hotkeys (tool switches, delete) away from typed digits.
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        commitTyped();
        inputRef.current?.blur();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        if (inputRef.current) {
          inputRef.current.value = String(Math.round(angle));
        }
        onCancel();
        inputRef.current?.blur();
        return;
      }
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const step = (e.shiftKey ? 45 : 1) * (e.key === "ArrowUp" ? 1 : -1);
        const current = Number(inputRef.current?.value);
        const base = Number.isFinite(current) ? current : Math.round(angle);
        const next = normalizeTypedDegrees(base + step);
        if (next !== null) {
          if (inputRef.current) inputRef.current.value = String(next);
          onCommit(next);
        }
        return;
      }
      const NAV_AND_EDIT = new Set([
        "Backspace",
        "Delete",
        "ArrowLeft",
        "ArrowRight",
        "Home",
        "End",
        "Tab",
      ]);
      if (NAV_AND_EDIT.has(e.key)) return;
      // Whole-integer-only input: block every printable non-digit.
      if (e.key.length === 1 && !/^[0-9]$/.test(e.key)) {
        e.preventDefault();
      }
    },
    [angle, commitTyped, onCancel, onCommit],
  );

  const handleBlur = useCallback(() => {
    setIsFocused(false);
    // Figma/Excalidraw convention: blur commits the typed value.
    commitTyped();
  }, [commitTyped]);

  if (!isVisible || !hostEl) return null;

  return createPortal(
    <div
      data-rotation-input-field=""
      onPointerEnter={() => onHoverChange(true)}
      onPointerLeave={() => onHoverChange(false)}
      // Stop the full click cycle from reaching the layers below — a bubbled
      // mouseup/click on the pin overlay would steal focus and dismiss the
      // pill mid-typing.
      onMouseDown={(e) => e.stopPropagation()}
      onMouseUp={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      style={{
        position: "absolute",
        left: position.left,
        top: position.top,
        width: INPUT_WIDTH,
        height: INPUT_HEIGHT,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        padding: "0 8px",
        background: "#2D2D2D",
        border: isFocused ? "1px solid #4A9EFF" : "1px solid #3A3A3A",
        borderRadius: 6,
        boxShadow: "0 4px 12px rgba(0, 0, 0, 0.3)",
        zIndex: 101,
        fontFamily: FONT_FAMILY,
        boxSizing: "border-box",
      }}
    >
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label="Rotation angle in degrees"
        defaultValue={String(Math.round(angle))}
        onKeyDown={handleKeyDown}
        onClick={(e) => e.stopPropagation()}
        onFocus={() => setIsFocused(true)}
        onBlur={handleBlur}
        style={{
          width: "32px",
          height: "20px",
          background: "transparent",
          border: "none",
          outline: "none",
          color: "#ddd",
          fontFamily: FONT_FAMILY,
          fontSize: 13,
          fontWeight: 500,
          letterSpacing: "-0.2px",
          textAlign: "center",
          padding: 0,
        }}
      />
      <span
        style={{
          fontFamily: FONT_FAMILY,
          fontSize: 12,
          fontWeight: 400,
          color: "#999",
          pointerEvents: "none",
          userSelect: "none",
        }}
      >
        °
      </span>
    </div>,
    hostEl,
  );
}
