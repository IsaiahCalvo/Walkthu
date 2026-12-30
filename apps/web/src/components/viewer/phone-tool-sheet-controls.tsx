"use client";

// The phone tool sheet's building blocks, ported from Survey's
// (src/mobile/MobileToolSheetControls.jsx, owner 2026-10-02, Test 19):
// one layout for every tool that opens the sheet. Sections with no card
// around them, split by one hairline; a label at 13/600 on the left; every
// control row 44px; a row's value in one right-hand column; nothing opens a
// list outside the sheet (a choice of a few is a segmented row, a number is
// a slider with its typed value beside it).

import { normalizeAnnotationSize, sizeSliderFractionOf, sizeSliderMarks, sizeSliderValueAt } from "@/vendor/survey-viewer/src/utils/annotationSize";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChosenCheck } from "@/vendor/survey-viewer/src/components/QuickStyleControls";
import {
  needsSwatchHairline,
  normaliseQuickColour,
  swatchCheckInk,
  swatchRingColour,
  whiteSwatchEdge,
} from "@/vendor/survey-viewer/src/utils/quickStylePresets";
import "@/vendor/survey-viewer/src/styles/swatches.css";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import { LineEndsSample } from "./markup-style-controls";
import "./phone-tool-sheet.css";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Survey's phone colour row (CompactColorPicker PRESET_COLORS). */
export const SHEET_COLORS = [
  "#FF0000", "#0000FF", "#000000", "#ffffff",
  "#f97316", "#22c55e", "#0ea5e9", "#a855f7",
] as const;

export type SliderMeta = { phase?: "preview" | "commit" };

/** A labelled group of rows. `aside` sits at the right of the label line. */
export function SheetSection({
  label,
  aside = null,
  className = "",
  children,
}: {
  label?: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`phone-tool-sheet__section${className ? ` ${className}` : ""}`}>
      {label || aside ? (
        <div className="phone-tool-sheet__head">
          {label ? <strong>{label}</strong> : <span />}
          {aside}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** One 44px row: its label on the left, its control filling the rest. */
export function SheetRow({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`phone-tool-sheet__row${className ? ` ${className}` : ""}`}>
      <strong>{label}</strong>
      {children}
    </div>
  );
}

function SheetSwatch({ color, chosen, label, onPick }: { color: string; chosen: boolean; label: string; onPick: () => void }) {
  return (
    <button
      type="button"
      className="hero-swatch phone-tool-sheet__swatch"
      data-selected={chosen ? "true" : "false"}
      data-ink-swatch="true"
      aria-label={label}
      aria-pressed={chosen}
      style={{ borderRadius: "50%", "--hero-swatch-ring": swatchRingColour(color) } as CSSProperties}
      onClick={onPick}
    >
      <span className={`hero-swatch__fill${needsSwatchHairline(color) ? " has-hairline" : ""}${whiteSwatchEdge(color)}`} style={{ background: color }}>
        {chosen ? (
          <span className="hero-swatch__check" style={{ color: swatchCheckInk(color) }} aria-hidden="true">
            <ChosenCheck size={12} />
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** Whether `value` is one of `colors` (case and short-hex blind). */
export function isPresetColour(colors: readonly string[], value: string | null | undefined): boolean {
  if (!value) return false;
  const current = normaliseQuickColour(value);
  return colors.some((color) => normaliseQuickColour(color) === current);
}

/**
 * The colour row: the presets and, in the last cell, the custom colour.
 * When the colour in force is none of the presets, the custom cell shows it
 * (filled, ringed, checked). Tapping it opens the shared colour picker.
 */
export function SheetSwatchRow({
  colors = SHEET_COLORS,
  value,
  ariaLabel,
  swatchLabel,
  customLabel,
  onPick,
  onCustom,
}: {
  colors?: readonly string[];
  value: string | null | undefined;
  ariaLabel: string;
  swatchLabel: (color: string) => string;
  customLabel: string;
  onPick: (color: string) => void;
  onCustom: () => void;
}) {
  const visible = Boolean(value) && value !== "none" && value !== "transparent";
  const current = visible ? normaliseQuickColour(value) : null;
  const customChosen = visible && !isPresetColour(colors, value);
  return (
    <div className="phone-tool-sheet__swatches" role="group" aria-label={ariaLabel}>
      {colors.map((color) => (
        <SheetSwatch
          key={color}
          color={color}
          chosen={normaliseQuickColour(color) === current}
          label={swatchLabel(color)}
          onPick={() => onPick(color)}
        />
      ))}
      <button
        type="button"
        className={`hero-swatch phone-tool-sheet__swatch phone-tool-sheet__custom${customChosen ? " is-custom" : ""}`}
        data-selected={customChosen ? "true" : "false"}
        aria-label={customLabel}
        style={{ borderRadius: "50%", "--hero-swatch-ring": customChosen ? swatchRingColour(value) : undefined } as CSSProperties}
        onClick={onCustom}
      >
        {customChosen && value ? (
          <span className={`hero-swatch__fill${needsSwatchHairline(value) ? " has-hairline" : ""}${whiteSwatchEdge(value)}`} style={{ background: value }}>
            <span className="hero-swatch__check" style={{ color: swatchCheckInk(value) }} aria-hidden="true">
              <ChosenCheck size={12} />
            </span>
          </span>
        ) : (
          <>
            <span className="phone-tool-sheet__rainbow" aria-hidden="true" />
            <span className="phone-tool-sheet__plus" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                <path d="M3.5 8h9M8 3.5v9" />
              </svg>
            </span>
          </>
        )}
      </button>
    </div>
  );
}

/** Where a 0..1 fraction puts the thumb: inset 10px so it never pokes past the track's round ends. */
export const thumbLeft = (fraction: number) => `calc(10px + (100% - 20px) * ${clamp(fraction, 0, 1)})`;

/**
 * The drag part of a slider: pointer capture, a preview on every move and ONE
 * commit on release, so a drag is one undo step. The sheet's swipe-to-close
 * leaves a touch that starts on role="slider" alone.
 */
function useSliderDrag<T>({
  fractionToValue,
  onMove,
  onRelease,
}: {
  fractionToValue: (fraction: number) => T;
  onMove: (value: T) => void;
  onRelease: (value: T) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ id: number | null; last: T | null }>({ id: null, last: null });
  const valueAt = (clientX: number) => {
    const rect = ref.current!.getBoundingClientRect();
    const inset = 10;
    return fractionToValue(clamp((clientX - rect.left - inset) / Math.max(1, rect.width - 2 * inset), 0, 1));
  };
  const end = (event?: { pointerId: number }) => {
    if (drag.current.id === null || (event && event.pointerId !== drag.current.id)) return;
    const { last } = drag.current;
    drag.current = { id: null, last: null };
    if (last !== null) onRelease(last);
  };
  return {
    ref,
    handlers: {
      onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => {
        if (event.button !== undefined && event.button !== 0) return;
        event.stopPropagation();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        const next = valueAt(event.clientX);
        drag.current = { id: event.pointerId, last: next };
        onMove(next);
      },
      onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => {
        if (drag.current.id !== event.pointerId) return;
        const next = valueAt(event.clientX);
        if (next === drag.current.last) return;
        drag.current.last = next;
        onMove(next);
      },
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: end,
    },
  };
}

/**
 * Opacity: the shared colour picker's slider (a chequer under a ramp to the
 * live colour, a thumb filled with that colour), its value in percent beside
 * it. `onChange(percent, meta)`.
 */
export function SheetOpacitySlider({
  color,
  value,
  min = 0,
  label = "Opacity",
  onChange,
}: {
  color: string;
  value: number;
  /** The floor as a 0..1 fraction. */
  min?: number;
  label?: string;
  onChange: (percent: number, meta?: SliderMeta) => void;
}) {
  const [local, setLocal] = useState(value);
  const dragging = useRef(false);
  useEffect(() => {
    if (!dragging.current) setLocal(value);
  }, [value]);
  const floor = Math.round(min * 100);
  const { ref, handlers } = useSliderDrag<number>({
    fractionToValue: (t) => clamp(Math.round(t * 100), floor, 100),
    onMove: (next) => {
      dragging.current = true;
      setLocal(next);
      onChange(next, { phase: "preview" });
    },
    onRelease: (next) => {
      dragging.current = false;
      setLocal(next);
      onChange(next, { phase: "commit" });
    },
  });
  const step = (next: number) => {
    const v = clamp(next, floor, 100);
    setLocal(v);
    onChange(v, { phase: "commit" });
  };
  const shown = Math.round(local ?? 100);
  return (
    <SheetRow label={label}>
      <div
        ref={ref}
        className="phone-tool-sheet__slider"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={floor}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={`${shown} percent`}
        onKeyDown={(event) => {
          const delta = ({ ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 } as Record<string, number>)[event.key];
          if (delta) {
            event.preventDefault();
            step(shown + delta);
          } else if (event.key === "Home") {
            event.preventDefault();
            step(floor);
          } else if (event.key === "End") {
            event.preventDefault();
            step(100);
          }
        }}
        {...handlers}
      >
        <span className="phone-tool-sheet__track phone-tool-sheet__track--alpha" style={{ "--sheet-slider-ink": color } as CSSProperties}>
          <span className="phone-tool-sheet__thumb" style={{ left: thumbLeft(shown / 100), background: color }} />
        </span>
      </div>
      <span className="phone-tool-sheet__value">{shown}%</span>
    </SheetRow>
  );
}

/**
 * Where a value sits on a scale of uneven stops: each stop is one equal step,
 * and a value between two stops sits between them, so a typed value the
 * presets do not hold still places the thumb.
 */
export function fractionOf(stops: readonly number[], value: number | null | undefined): number | null {
  const v = Number(value);
  if (value === null || value === undefined || !Number.isFinite(v) || stops.length < 2) return null;
  if (v <= stops[0]) return 0;
  const last = stops.length - 1;
  if (v >= stops[last]) return 1;
  for (let i = 0; i < last; i += 1) {
    if (v >= stops[i] && v <= stops[i + 1]) {
      return (i + (v - stops[i]) / (stops[i + 1] - stops[i])) / last;
    }
  }
  return null;
}

/**
 * A size slider over the app's own preset list: a wedge that grows left to
 * right, a thumb that snaps to the presets, `onSlide` on every step and
 * `onRelease` once at the end. `value` null = mixed: no thumb.
 * `continuous` ({ decimals }), owner 2026-12-21: a line width slides to any
 * size from the first stop to the last, on Survey's size scale (the vendored
 * annotationSize.js), as Survey's phone sheet and both apps' size cards.
 */
export function SheetScaleSlider({
  ariaLabel,
  stops,
  value,
  unit = "",
  continuous = null,
  onSlide,
  onRelease,
}: {
  ariaLabel: string;
  stops: readonly number[];
  value: number | null;
  unit?: string;
  continuous?: { decimals?: number } | null;
  onSlide?: (value: number) => void;
  onRelease?: (value: number) => void;
}) {
  const sorted = [...new Set(stops.map(Number))].sort((a, b) => a - b);
  const last = sorted.length - 1;
  const lo = sorted[0];
  const hi = sorted[last];
  const fraction = value === null ? null : continuous ? sizeSliderFractionOf(value, lo, hi) : fractionOf(sorted, value);
  const { ref, handlers } = useSliderDrag<number>({
    fractionToValue: (t) => (continuous
      ? sizeSliderValueAt(t, lo, hi, continuous.decimals ?? 0)
      : sorted[clamp(Math.round(t * last), 0, last)]),
    onMove: (next) => onSlide?.(next),
    onRelease: (next) => onRelease?.(next),
  });
  const index = fraction === null ? -1 : Math.round(fraction * last);
  const stepTo = (i: number) => {
    const next = sorted[clamp(i, 0, last)];
    onSlide?.(next);
    onRelease?.(next);
  };
  // A continuous slider steps by its own unit (half a point under 10 when the
  // width keeps a decimal), not preset to preset.
  const stepBy = (direction: number) => {
    const base = value ?? lo;
    const decimals = continuous?.decimals ?? 0;
    const step = decimals > 0 && (direction > 0 ? base : base - 0.5) < 10 ? 0.5 : 1;
    const next = normalizeAnnotationSize(base + direction * step, lo, hi, decimals);
    onSlide?.(next);
    onRelease?.(next);
  };
  return (
    <div
      ref={ref}
      className="phone-tool-sheet__slider"
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={sorted[0]}
      aria-valuemax={sorted[last]}
      aria-valuenow={fraction === null ? undefined : Number(value)}
      aria-valuetext={fraction === null ? "Mixed" : `${value}${unit ? ` ${unit}` : ""}`}
      onKeyDown={(event) => {
        const delta = ({ ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 } as Record<string, number>)[event.key];
        if (delta) {
          event.preventDefault();
          if (continuous) stepBy(delta);
          else stepTo((index < 0 ? 0 : index) + delta);
        } else if (event.key === "Home") {
          event.preventDefault();
          stepTo(0);
        } else if (event.key === "End") {
          event.preventDefault();
          stepTo(last);
        }
      }}
      {...handlers}
    >
      <span
        className="phone-tool-sheet__track phone-tool-sheet__track--wedge"
        style={{ "--sheet-slider-at": fraction === null ? "0%" : `calc(10px + (100% - 20px) * ${fraction})` } as CSSProperties}
      >
        <svg viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">
          <path className="phone-tool-sheet__wedge" d="M0 6.2 L100 0 L100 14 L0 7.8 Z" />
        </svg>
        <svg className="phone-tool-sheet__wedge-fill" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 6.2 L100 0 L100 14 L0 7.8 Z" />
        </svg>
        {fraction !== null ? <span className="phone-tool-sheet__thumb" style={{ left: thumbLeft(fraction) }} /> : null}
        {/* Drawboard's numbers under its width slider (KAL-965), in the
            row's own height: nothing below moves. */}
        {continuous ? (
          <span className="phone-tool-sheet__marks" aria-hidden="true">
            {sizeSliderMarks(lo, hi).map((mark) => (
              <span key={mark.value} style={{ left: thumbLeft(mark.fraction) }}>{mark.value}</span>
            ))}
          </span>
        ) : null}
      </span>
    </div>
  );
}

/** A typed number, clamped to [min, max] and rounded to `decimals`. */
export function normalizeSheetSize(raw: string | number, min: number, max: number, decimals = 0): number {
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n) || String(raw).trim() === "") return min;
  const factor = 10 ** decimals;
  return clamp(Math.round(n * factor) / factor, min, max);
}

/**
 * The typed value beside a size slider: every keystroke is a draft, leaving
 * the field or Enter commits the clamped value, a mixed field left empty
 * changes nothing.
 */
export function SheetSizeField({
  label,
  value,
  min,
  max,
  decimals = 0,
  unit = "",
  mixed = false,
  onCommit,
}: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  decimals?: number;
  unit?: string;
  mixed?: boolean;
  onCommit: (value: number) => void;
}) {
  const valueText = value === null || value === undefined ? "" : String(normalizeSheetSize(value, min, max, decimals));
  const [draft, setDraft] = useState(mixed ? "" : valueText);
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current) return;
    setDraft(mixed ? "" : valueText);
  }, [valueText, mixed]);
  const allowsDecimals = decimals > 0;
  return (
    <label className="phone-tool-sheet__field">
      <input
        type="text"
        inputMode={allowsDecimals ? "decimal" : "numeric"}
        pattern={allowsDecimals ? "[0-9.]*" : "[0-9]*"}
        aria-label={label}
        maxLength={allowsDecimals ? 4 + decimals : 3}
        placeholder={mixed ? "Mixed" : undefined}
        value={draft}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(event) => {
          const raw = event.target.value.replace(allowsDecimals ? /[^0-9.]/g : /\D/g, "");
          setDraft(raw);
        }}
        onBlur={(event) => {
          focused.current = false;
          if (mixed && !event.currentTarget.value.trim()) return;
          const next = normalizeSheetSize(event.currentTarget.value, min, max, decimals);
          setDraft(String(next));
          if (next !== value) onCommit(next);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
      {unit ? <span aria-hidden="true">{unit}</span> : null}
    </label>
  );
}

export type SegmentOption<T extends string> = {
  value: T;
  label?: string;
  ariaLabel?: string;
  preview?: ReactNode;
  style?: CSSProperties;
  disabled?: boolean;
};

/**
 * A choice of a few, all on show: equal segments, the chosen one raised on
 * the field surface. `kind="tab"` makes it a tablist (Shape / Text, Fill /
 * Border); `kind="toggle"` makes each segment its own on/off button (B / I).
 */
export function SheetSegmented<T extends string>({
  ariaLabel,
  value,
  options,
  onChange,
  kind = "radio",
  className = "",
}: {
  ariaLabel: string;
  value: T | readonly T[] | null;
  options: readonly SegmentOption<T>[];
  onChange: (value: T) => void;
  kind?: "radio" | "tab" | "toggle";
  className?: string;
}) {
  const isOn = (option: T) => (Array.isArray(value) ? value.includes(option) : value === option);
  return (
    <div
      className={`phone-tool-sheet__seg${className ? ` ${className}` : ""}`}
      role={kind === "tab" ? "tablist" : kind === "toggle" ? "toolbar" : "radiogroup"}
      aria-label={ariaLabel}
    >
      {options.map((option) => {
        const on = isOn(option.value);
        return (
          <button
            key={option.value}
            type="button"
            role={kind === "tab" ? "tab" : kind === "toggle" ? undefined : "radio"}
            aria-selected={kind === "tab" ? on : undefined}
            aria-checked={kind === "radio" ? on : undefined}
            aria-pressed={kind === "toggle" ? on : undefined}
            aria-label={option.ariaLabel}
            className={on ? "is-active" : ""}
            style={option.style}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
          >
            {option.preview}
            {option.label ? <span>{option.label}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- preview */

const PREVIEW_PAPER_STROKE_MAX = 22;
const previewWidth = (width: number, max = PREVIEW_PAPER_STROKE_MAX) => clamp(Number(width) || 1, 1, max);
export function previewDash(style: string | undefined, width: number): string | undefined {
  if (style === "dashed") return `${width * 3} ${width * 2}`;
  if (style === "dotted") return `0.01 ${width * 2}`;
  if (style === "longDash") return `${width * 6.5} ${width * 3}`;
  if (style === "dashDot") return `${width * 5.5} ${width * 2} ${width} ${width * 2}`;
  return undefined;
}

/**
 * A cloud (scalloped) outline through a closed ring of points: each side is
 * cut into bumps about `bump` long, each an arc bowing out of the shape.
 */
export function cloudPreviewPath(points: readonly (readonly [number, number])[], bump = 10): string {
  if (!Array.isArray(points) || points.length < 3) return "";
  const ring = [...points, points[0]];
  let d = `M${ring[0][0].toFixed(2)} ${ring[0][1].toFixed(2)}`;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 0.01) continue;
    const n = Math.max(1, Math.round(len / bump));
    const r = (len / n / 2) * 1.08;
    for (let k = 1; k <= n; k += 1) {
      const x = x1 + ((x2 - x1) * k) / n;
      const y = y1 + ((y2 - y1) * k) / n;
      d += ` A${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`;
    }
  }
  return `${d} Z`;
}

const PREVIEW_RINGS: Record<"rect" | "polygon" | "ellipse", (readonly [number, number])[]> = {
  rect: [[98, 9], [222, 9], [222, 39], [98, 39]],
  polygon: [[118, 38], [106, 18], [150, 8], [210, 14], [206, 38]],
  ellipse: Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return [160 + 62 * Math.cos(a), 24 + 15 * Math.sin(a)] as const;
  }),
};

export type SheetPreviewProps = {
  kind: "stroke" | "line" | "polyline" | "shape" | "eraser" | "text";
  stroke?: string;
  fill?: string;
  opacity?: number;
  fillOpacity?: number;
  /** In points. */
  width?: number;
  lineStyle?: string;
  /** The heads picked for a line or an arrow. */
  ends?: { start: ArrowheadStyle; end: ArrowheadStyle };
  shape?: "rect" | "ellipse" | "polygon";
  text?: CSSProperties | null;
};

/**
 * What the tool will draw, on a strip of paper (paper, not chrome), updated
 * live as any row moves. Ink colours are the user's, so they are passed in.
 */
export function SheetPreview({
  kind,
  stroke = "#000000",
  fill = "none",
  opacity = 1,
  fillOpacity = 1,
  width = 2,
  lineStyle,
  ends,
  shape = "rect",
  text = null,
}: SheetPreviewProps) {
  const w = previewWidth(width);
  let body: ReactNode = null;
  if (kind === "line" && ends) {
    // The heads the mark will have, at its own sizes; a wide line is drawn at
    // the most its heads leave room for (Survey's SheetPreview).
    const lineW = Math.min(w, ends.start !== "none" || ends.end !== "none" ? 6 : 10);
    body = (
      <g transform="translate(40 0)" opacity={opacity} color={stroke}>
        <LineEndsSample
          start={ends.start}
          end={ends.end}
          width={240}
          height={48}
          strokeWidth={lineW}
          dash={previewDash(lineStyle, lineW)}
          cap={lineStyle === "dotted" ? "round" : "butt"}
        />
      </g>
    );
  } else if (kind === "stroke" || kind === "line" || kind === "polyline") {
    const d =
      kind === "line"
        ? "M40 24 H272"
        : kind === "polyline"
          ? "M44 34 L104 12 L164 34 L224 12 L276 30"
          : "M40 30 C 86 4, 118 44, 160 24 S 238 6, 280 22";
    const lineW = kind === "stroke" ? w : Math.min(w, 10);
    const capRound = lineStyle === "dotted" || kind === "stroke";
    body = (
      <g opacity={opacity}>
        <path
          d={d}
          fill="none"
          stroke={stroke}
          strokeWidth={lineW}
          strokeLinecap={capRound ? "round" : "butt"}
          strokeLinejoin="round"
          strokeDasharray={previewDash(lineStyle, lineW)}
        />
      </g>
    );
  } else if (kind === "shape") {
    const sw = Math.min(w, 8);
    const common = {
      fill,
      fillOpacity,
      stroke,
      strokeOpacity: opacity,
      strokeWidth: sw,
      strokeDasharray: previewDash(lineStyle, sw),
      strokeLinejoin: "round" as const,
      strokeLinecap: lineStyle === "dotted" ? ("round" as const) : ("butt" as const),
    };
    body =
      lineStyle === "cloud" ? (
        <path d={cloudPreviewPath(PREVIEW_RINGS[shape] ?? PREVIEW_RINGS.rect)} data-preview-cloud="true" {...common} strokeDasharray={undefined} strokeLinecap="round" />
      ) : shape === "ellipse" ? (
        <ellipse cx="160" cy="24" rx="62" ry="15" {...common} />
      ) : shape === "polygon" ? (
        <path d="M118 38 L106 18 L150 8 L210 14 L206 38 Z" {...common} />
      ) : (
        <rect x="98" y="9" width="124" height="30" rx="1" {...common} />
      );
  } else if (kind === "eraser") {
    const r = clamp((Number(width) || 20) / 2, 1.5, 21);
    body = <circle cx="160" cy="24" r={r} fill="rgba(0,0,0,0.06)" stroke="#6b7280" strokeWidth="1" strokeDasharray="3 2" />;
  }
  return (
    <div className="phone-tool-sheet__preview" aria-hidden="true" data-testid="tool-sheet-preview" data-preview-kind={kind}>
      {kind === "text" && text ? (
        <span style={text}>Sample text</span>
      ) : (
        <svg viewBox="0 0 320 48" preserveAspectRatio="xMidYMid meet">{body}</svg>
      )}
    </div>
  );
}
