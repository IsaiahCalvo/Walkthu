"use client";

import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import {
  TEXT_BORDER_WIDTHS,
  TEXT_FONTS,
  patchTextFormat,
  textBoxFrame,
  textFont,
  type TextFormat,
  type TextFormatPatch,
} from "@/lib/text-format";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  ERASER_MAX_RADIUS_PX,
  ERASER_MIN_RADIUS_PX,
  getStrokeStyleStore,
  useStrokeStyles,
  type StrokeToolStyle,
} from "./stroke-layer/stroke-style-store";
import {
  CLOUD_BUMP_SIZES,
  DEFAULT_FILL_OPACITY,
  isShapeTool,
  type ShapeToolId,
} from "./stroke-layer/shape-geometry";
import { isPathTool, type PathToolId } from "./stroke-layer/path-tool";
import {
  MEASURE_SET_SCALE_EVENT,
  isMeasureTool,
  type MeasureToolId,
} from "./stroke-layer/measure-tool";
import {
  STAMP_PRESETS,
  setCustomStamps,
  setStampChoice,
  useCustomStamps,
  useStampChoice,
} from "./stroke-layer/stamp-tool";
import { saveCustomStampsAction } from "@/app/actions/account-actions";
import { useIsDeviceFile } from "./viewer-mode";
import {
  MAX_CUSTOM_STAMPS,
  MAX_STAMP_LENGTH,
  normalizeCustomStamps,
} from "@/lib/user-preferences";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { ToolId } from "./viewer-toolbar";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import { arrowheadParts } from "@/lib/markup-geometry/arrowheads";
import { HATCH_PATTERNS, type HatchPattern } from "@/lib/markup-geometry/hatch";
import { useWebFeatureOn } from "@/lib/use-web-feature";

/** Tools whose shapes can be drawn as a revision cloud. */
export const CLOUD_TOOLS: ReadonlySet<string> = new Set([
  "shape-rect",
  "shape-ellipse",
  "shape-polygon",
  "shape-polyline",
]);

type AnnotationToolDockProps = {
  activeTool: Extract<ToolId, "pen" | "highlighter" | "eraser" | "text" | "callout" | "stamp" | "text-highlight"> | ShapeToolId | PathToolId | MeasureToolId;
  placement?: "floating" | "command-bar";
};

const COLORS = [
  "transparent", "#ff3737", "#ec3f83", "#e13cff", "#7d35ee", "#1515d9",
  "#2e7de9", "#55dce9", "#74ee95", "#69ef4b", "#a9f444", "#fff340",
  "#f68a32", "#ffffff", "#858585", "#000000",
] as const;
const WIDTHS = [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 32, 50] as const;

function useDismiss(
  open: boolean,
  ref: RefObject<HTMLDivElement | null>,
  close: () => void,
) {
  useEffect(() => {
    if (!open) return;
    const pointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target)) return;
      // Command-bar popovers render in a portal, outside the control.
      if (target instanceof Element && target.closest("[data-tool-dock-popover]")) return;
      close();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", key);
    };
  }, [close, open, ref]);
}

function Popover({
  children,
  placement,
  className = "",
}: {
  children: ReactNode;
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
  className?: string;
}) {
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const portal = placement === "command-bar";

  // The command bar's tool strip scrolls sideways and clips anything that
  // hangs below it, so its popovers sit on the page, under their control.
  useLayoutEffect(() => {
    if (!portal) return;
    const update = () => {
      const control = anchorRef.current?.parentElement;
      if (!control) return;
      const rect = control.getBoundingClientRect();
      const width = popoverRef.current?.offsetWidth ?? 0;
      const half = width / 2;
      const centre = rect.left + rect.width / 2;
      const left = width
        ? Math.min(Math.max(centre, half + 8), window.innerWidth - half - 8)
        : centre;
      setPosition((previous) =>
        previous && previous.left === left && previous.top === rect.bottom + 8
          ? previous
          : { left, top: rect.bottom + 8 },
      );
    };
    update();
    const frame = window.requestAnimationFrame(update);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [portal]);

  const surface =
    "rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] shadow-[var(--shadow-float)]";
  if (portal) {
    return (
      <>
        <span ref={anchorRef} hidden />
        {typeof document !== "undefined"
          ? createPortal(
              <div
                ref={popoverRef}
                data-tool-dock-popover=""
                className={`fixed z-[1000] -translate-x-1/2 ${surface} ${className}`}
                style={{
                  left: position?.left ?? 0,
                  top: position?.top ?? 0,
                  visibility: position ? "visible" : "hidden",
                }}
              >
                {children}
              </div>,
              document.body,
            )
          : null}
      </>
    );
  }
  return (
    <div
      className={`absolute bottom-full left-1/2 z-[100] mb-2 -translate-x-1/2 ${surface} ${className}`}
    >
      {children}
    </div>
  );
}

function ColorControl({
  style,
  onChange,
  placement,
}: {
  style: StrokeToolStyle;
  onChange: (patch: Partial<StrokeToolStyle>) => void;
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
}) {
  const [open, setOpen] = useState(false);
  const [hex, setHex] = useState(style.color.replace("#", ""));
  const ref = useRef<HTMLDivElement | null>(null);
  useDismiss(open, ref, () => setOpen(false));

  const applyHex = () => {
    if (/^[0-9a-f]{6}$/i.test(hex)) {
      onChange({ color: `#${hex.toLowerCase()}` });
    } else {
      setHex(style.color.replace("#", ""));
    }
  };

  return (
    <div ref={ref} className="relative flex">
      <button
        type="button"
        aria-label="Color"
        aria-expanded={open}
        onClick={() => {
          if (!open) setHex(style.color.replace("#", ""));
          setOpen((value) => !value);
        }}
        className="flex h-9 w-9 items-center justify-center rounded-sm hover:bg-[var(--bg-elev-2)]"
      >
        <span
          className="h-6 w-6 rounded-full border border-[var(--edge)] shadow-[inset_0_0_0_2px_rgba(0,0,0,0.2)]"
          style={{ background: style.color, opacity: style.opacity }}
        />
      </button>
      {open ? (
        <Popover placement={placement} className="w-[258px] p-3">
          <div className="mb-2 text-[12px] font-semibold text-[var(--text-primary)]">Color</div>
          <div role="listbox" aria-label="Preset colors" className="grid grid-cols-8 gap-1.5">
            {COLORS.map((color) => (
              <button
                key={color}
                type="button"
                role="option"
                aria-label={color === "transparent" ? "Transparent" : color.toUpperCase()}
                aria-selected={style.color.toLowerCase() === color}
                onClick={() =>
                  color === "transparent"
                    ? onChange({ opacity: 0.1 })
                    : onChange({ color, opacity: Math.max(style.opacity, 0.1) })
                }
                className="h-6 w-6 rounded-[2px] border border-[var(--border-2)] ring-[var(--accent)] aria-selected:ring-2"
                style={{
                  background:
                    color === "transparent"
                      ? "repeating-conic-gradient(#777 0 25%,#eee 0 50%) 50%/8px 8px"
                      : color,
                }}
              />
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[10px] font-semibold text-[var(--text-muted)]">
            <span>OPACITY</span>
            <input
              type="range"
              min={10}
              max={100}
              value={Math.round(style.opacity * 100)}
              aria-label="Opacity"
              onInput={(event) =>
                onChange({ opacity: Number(event.currentTarget.value) / 100 })
              }
              className="h-1 flex-1 cursor-pointer accent-[var(--accent)]"
            />
            <span className="w-8 text-right tabular-nums text-[var(--text-primary)]">
              {Math.round(style.opacity * 100)}%
            </span>
          </div>
          <div className="mt-3 flex gap-2">
            <label className="flex h-8 flex-1 items-center rounded border border-[var(--border-2)] bg-[var(--bg-well)] px-2 text-xs text-[var(--text-muted)]">
              #
              <input
                value={hex}
                aria-label="Color hex value"
                maxLength={6}
                onChange={(event) => setHex(event.target.value)}
                onBlur={applyHex}
                onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
                className="min-w-0 flex-1 bg-transparent pl-1 font-mono text-[var(--text-primary)] outline-none"
              />
            </label>
            <label className="flex h-8 w-[74px] items-center rounded border border-[var(--border-2)] bg-[var(--bg-well)] px-2 text-xs text-[var(--text-primary)]">
              <input
                type="number"
                min={10}
                max={100}
                value={Math.round(style.opacity * 100)}
                aria-label="Opacity percentage"
                onChange={(event) =>
                  onChange({
                    opacity:
                      Math.min(100, Math.max(10, Number(event.target.value))) / 100,
                  })
                }
                className="w-10 bg-transparent text-right outline-none"
              />
              <span className="ml-1 text-[var(--text-muted)]">%</span>
            </label>
          </div>
        </Popover>
      ) : null}
    </div>
  );
}

function WidthControl({
  value,
  onChange,
  placement,
  label = "Width",
}: {
  value: number;
  onChange: (value: number) => void;
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useDismiss(open, ref, () => setOpen(false));
  const commit = (raw: string) => {
    const next = Number(raw);
    if (Number.isFinite(next)) onChange(Math.min(200, Math.max(1, next)));
  };
  return (
    <div ref={ref} className="relative flex h-8 items-center rounded-sm bg-[var(--bg-elev-2)]">
      <input
        type="number"
        min={1}
        max={200}
        value={value}
        aria-label={label}
        onChange={(event) => commit(event.target.value)}
        className="h-8 w-12 appearance-none bg-transparent pl-2 text-center text-xs font-semibold tabular-nums text-[var(--text-primary)] outline-none [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label={`${label} presets`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-8 w-8 items-center justify-center border-l border-[var(--border-2)] text-[var(--text-muted)] hover:bg-[var(--bg-elev-3)]"
      >
        ⌄
      </button>
      {open ? (
        <Popover placement={placement} className="w-[126px] p-1.5">
          <div className="border-b border-[var(--border-2)] px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[.08em] text-[var(--text-muted)]">{label}</div>
          <div role="listbox" aria-label={`${label} presets`} className="max-h-[410px] overflow-y-auto py-1">
            {WIDTHS.map((preset) => (
              <button
                key={preset}
                type="button"
                role="option"
                aria-label={String(preset)}
                aria-selected={value === preset}
                onClick={() => {
                  onChange(preset);
                  setOpen(false);
                }}
                className="grid min-h-[34px] w-full grid-cols-[68px_1fr] items-center gap-2 rounded px-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] aria-selected:bg-[var(--bg-elev-3)] aria-selected:text-[var(--text-primary)]"
              >
                <span className="flex h-5 items-center">
                  <span
                    className="block w-16 rounded-full bg-current"
                    style={{ height: Math.min(20, Math.max(1, preset / 2)) }}
                  />
                </span>
                <span className="text-right tabular-nums">{preset}</span>
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </div>
  );
}

type LineStyleOption = "solid" | "dashed" | "dotted" | "cloud";

export function StyleControl({
  value,
  onChange,
  placement,
  allowCloud = false,
}: {
  value: LineStyleOption;
  onChange: (value: LineStyleOption) => void;
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
  allowCloud?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useDismiss(open, ref, () => setOpen(false));
  // A cloud chosen on a rectangle draws a line or arrow solid.
  const shown = value === "cloud" && !allowCloud ? "solid" : value;
  const label = shown[0]!.toUpperCase() + shown.slice(1);
  const options: LineStyleOption[] = allowCloud
    ? ["solid", "dashed", "dotted", "cloud"]
    : ["solid", "dashed", "dotted"];
  return (
    <div ref={ref} className="relative flex">
      <button
        type="button"
        aria-label="Style"
        aria-expanded={open}
        onClick={() => setOpen((next) => !next)}
        className="flex h-8 min-w-[76px] items-center justify-between gap-2 rounded-sm bg-[var(--bg-elev-2)] px-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elev-3)]"
      >
        <span>{label}</span><span className="text-[var(--text-muted)]">⌄</span>
      </button>
      {open ? (
        <Popover placement={placement} className="w-32 p-1">
          {options.map((option) => (
            <button
              key={option}
              type="button"
              role="menuitemradio"
              aria-checked={shown === option}
              onClick={() => {
                onChange(option);
                setOpen(false);
              }}
              className="flex h-8 w-full items-center justify-between rounded px-2 text-xs capitalize text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
            >
              {option}
              {option === "cloud" ? (
                <svg width="32" height="8" viewBox="0 0 32 8" aria-hidden="true">
                  <path d="M1 7 Q4.5 0 8 7 Q11.5 0 15 7 Q18.5 0 22 7 Q25.5 0 29 7" fill="none" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              ) : (
                <span
                  className="w-8 border-t-2 border-current"
                  style={{ borderTopStyle: option }}
                />
              )}
            </button>
          ))}
        </Popover>
      ) : null}
    </div>
  );
}

const FILL_OPACITIES = [0.3, 0.6, 1] as const;

/** Tools whose shapes can be filled. */
export const FILL_TOOLS: ReadonlySet<string> = new Set([
  "shape-rect",
  "shape-ellipse",
  "shape-polygon",
]);

/** A small square drawing of a hatch pattern. */
function HatchIcon({ pattern }: { pattern: HatchPattern | "none" }) {
  const spec = HATCH_PATTERNS.find((p) => p.id === pattern);
  return (
    <svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true">
      <defs>
        <clipPath id={`hatch-icon-${pattern}`}>
          <rect x={2} y={2} width={12} height={12} />
        </clipPath>
      </defs>
      <rect x={2} y={2} width={12} height={12} fill="none" stroke="currentColor" strokeOpacity={0.6} />
      {spec ? (
        <g clipPath={`url(#hatch-icon-${pattern})`} stroke="currentColor" strokeWidth={1}>
          {spec.angles.flatMap((angle) =>
            [-9, -4.5, 0, 4.5, 9].map((offset) => {
              const rad = (angle * Math.PI) / 180;
              const dx = Math.cos(rad);
              const dy = Math.sin(rad);
              const cx = 8 - dy * offset;
              const cy = 8 + dx * offset;
              return (
                <line key={`${angle}:${offset}`} x1={cx - dx * 12} y1={cy - dy * 12} x2={cx + dx * 12} y2={cy + dy * 12} />
              );
            }),
          )}
        </g>
      ) : (
        <line x1={3} y1={13} x2={13} y2={3} stroke="#ff3737" strokeWidth={1.2} />
      )}
    </svg>
  );
}

export function FillControl({
  color,
  opacity,
  onChange,
  placement,
  hatch,
  onHatchChange,
}: {
  /** Absent or "none" for no fill. */
  color: string | undefined;
  opacity: number;
  onChange: (patch: { fillColor?: string; fillOpacity?: number }) => void;
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
  /** Hatch fill (Nightly): absent or "none" for no pattern. */
  hatch?: HatchPattern | "none";
  /** Shows the Hatch row when given. */
  onHatchChange?: (hatch: HatchPattern | "none") => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useDismiss(open, ref, () => setOpen(false));
  const filled = Boolean(color && color !== "none");
  const noFillSwatch = "linear-gradient(to top left, transparent calc(50% - 1px), #ff3737 50%, transparent calc(50% + 1px)), #fff";
  return (
    <div ref={ref} className="relative flex">
      <button
        type="button"
        aria-label={filled ? `Fill ${color!.toUpperCase()}` : "Fill: none"}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-8 items-center gap-1.5 rounded-sm bg-[var(--bg-elev-2)] px-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elev-3)]"
      >
        <span className="text-[var(--text-muted)]">Fill</span>
        <span
          className="h-4 w-4 rounded-[2px] border border-[var(--edge)]"
          style={{ background: filled ? color : noFillSwatch, opacity: filled ? opacity : 1 }}
        />
      </button>
      {open ? (
        <Popover placement={placement} className="w-[230px] p-3">
          <div className="mb-2 text-[12px] font-semibold text-[var(--text-primary)]">Fill</div>
          <div role="listbox" aria-label="Fill colors" className="grid grid-cols-8 gap-1.5">
            {COLORS.map((option) => (
              <button
                key={option}
                type="button"
                role="option"
                aria-label={option === "transparent" ? "No fill" : `Fill ${option.toUpperCase()}`}
                aria-selected={option === "transparent" ? !filled : color?.toLowerCase() === option}
                onClick={() => onChange({ fillColor: option === "transparent" ? "none" : option })}
                className="h-6 w-6 rounded-[2px] border border-[var(--border-2)] ring-[var(--accent)] aria-selected:ring-2"
                style={{ background: option === "transparent" ? noFillSwatch : option }}
              />
            ))}
          </div>
          <div className="mt-3 flex items-center gap-1" role="group" aria-label="Fill opacity">
            {FILL_OPACITIES.map((value) => (
              <button
                key={value}
                type="button"
                aria-label={`Fill opacity ${Math.round(value * 100)}%`}
                aria-pressed={Math.abs(opacity - value) < 0.01}
                disabled={!filled}
                onClick={() => onChange({ fillOpacity: value })}
                className="h-7 flex-1 rounded-sm text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:opacity-40 aria-pressed:bg-[var(--bg-elev-3)] aria-pressed:text-[var(--text-primary)]"
              >
                {Math.round(value * 100)}%
              </button>
            ))}
          </div>
          {onHatchChange ? (
            <>
              <div className="mb-1.5 mt-3 text-[12px] font-semibold text-[var(--text-primary)]">Hatch</div>
              <div role="listbox" aria-label="Hatch patterns" className="flex items-center gap-1">
                {(["none", ...HATCH_PATTERNS.map((p) => p.id)] as const).map((pattern) => (
                  <button
                    key={pattern}
                    type="button"
                    role="option"
                    aria-label={pattern === "none" ? "No hatch" : HATCH_PATTERNS.find((p) => p.id === pattern)!.label}
                    aria-selected={(hatch ?? "none") === pattern}
                    onClick={() => onHatchChange(pattern)}
                    className="flex h-7 w-7 items-center justify-center rounded-sm text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] aria-selected:bg-[var(--bg-elev-3)] aria-selected:text-[var(--text-primary)]"
                  >
                    <HatchIcon pattern={pattern} />
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </Popover>
      ) : null}
    </div>
  );
}

/** Survey's Curve switch for a polyline (Nightly). */
export function CurveControl({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (curved: boolean) => void;
}) {
  return (
    <button
      type="button"
      aria-label="Curve"
      aria-pressed={value}
      onClick={() => onChange(!value)}
      className="flex h-8 items-center gap-1.5 rounded-sm px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] aria-pressed:bg-[var(--bg-elev-3)] aria-pressed:text-[var(--text-primary)]"
    >
      <svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true">
        <path d="M2 12 C 5 2, 11 14, 14 4" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
      </svg>
      Curve
    </button>
  );
}

/** A cloud's bump size, as a row of steps on Survey's 1–20 scale. */
export function CloudBumpControl({
  value,
  onChange,
}: {
  value: number;
  onChange: (cloudIntensity: number) => void;
}) {
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Cloud bump size">
      <span className="mr-1 text-xs text-[var(--text-muted)]">Bump</span>
      {CLOUD_BUMP_SIZES.map((size) => (
        <button
          key={size}
          type="button"
          aria-label={`Bump ${size}`}
          aria-pressed={value === size}
          onClick={() => onChange(size)}
          className="flex h-8 min-w-6 items-center justify-center rounded-sm px-1 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] aria-pressed:bg-[var(--bg-elev-3)] aria-pressed:text-[var(--text-primary)]"
        >
          {size}
        </button>
      ))}
    </div>
  );
}

const FORMAT_FLAGS = [
  { key: "bold", label: "Bold", glyph: "B", style: { fontWeight: 700 } },
  { key: "italic", label: "Italic", glyph: "I", style: { fontStyle: "italic", fontFamily: "Georgia, serif" } },
  { key: "underline", label: "Underline", glyph: "U", style: { textDecoration: "underline" } },
  { key: "strike", label: "Strikethrough", glyph: "S", style: { textDecoration: "line-through" } },
] as const;
const FORMAT_VERTICAL = [
  { value: "top", label: "Words at top", y: 3 },
  { value: "middle", label: "Words in middle", y: 6.5 },
  { value: "bottom", label: "Words at bottom", y: 10 },
] as const;
const FORMAT_ALIGNS = [
  { value: "left", label: "Align left", lines: [[2, 12], [2, 9], [2, 12], [2, 7]] },
  { value: "center", label: "Align center", lines: [[2, 12], [4, 8], [2, 12], [5, 6]] },
  { value: "right", label: "Align right", lines: [[2, 12], [5, 9], [2, 12], [7, 7]] },
] as const;

/** Bold, italic, underline, strike, alignment, font and the box behind the words. */
export function TextFormatControl({
  format,
  onChange,
  boxKind,
  markColor,
  placement,
}: {
  format: TextFormat | undefined;
  onChange: (patch: TextFormatPatch) => void;
  boxKind: "text" | "callout";
  markColor: string;
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
}) {
  const align = format?.textAlign ?? "left";
  const buttonClass =
    "flex h-8 w-7 items-center justify-center rounded-sm text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] aria-pressed:bg-[var(--bg-elev-3)] aria-pressed:text-[var(--text-primary)]";
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Text format">
      {FORMAT_FLAGS.map((flag) => (
        <button
          key={flag.key}
          type="button"
          aria-label={flag.label}
          aria-pressed={Boolean(format?.[flag.key])}
          onClick={() => onChange({ [flag.key]: !format?.[flag.key] })}
          className={buttonClass}
          style={flag.style}
        >
          {flag.glyph}
        </button>
      ))}
      <span className="mx-1 h-5 w-px bg-[var(--border-2)]" aria-hidden />
      {FORMAT_ALIGNS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-label={option.label}
          aria-pressed={align === option.value}
          onClick={() => onChange({ textAlign: option.value })}
          className={buttonClass}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            {option.lines.map(([x, w], index) => (
              <line
                key={index}
                x1={x}
                x2={x + w}
                y1={2.5 + index * 3}
                y2={2.5 + index * 3}
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            ))}
          </svg>
        </button>
      ))}
      <span className="mx-1 h-5 w-px bg-[var(--border-2)]" aria-hidden />
      {FORMAT_VERTICAL.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-label={option.label}
          aria-pressed={(format?.verticalAlign ?? "top") === option.value}
          onClick={() => onChange({ verticalAlign: option.value })}
          className={buttonClass}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <rect x="1.5" y="1.5" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" strokeOpacity="0.45" />
            <line x1="4" x2="10" y1={option.y} y2={option.y} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      ))}
      <span className="mx-1 h-5 w-px bg-[var(--border-2)]" aria-hidden />
      <select
        aria-label="Font"
        value={textFont(format).value}
        onChange={(event) => onChange({ fontFamily: event.target.value })}
        className="h-8 rounded-sm bg-[var(--bg-elev-2)] px-1.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elev-3)]"
      >
        {TEXT_FONTS.map((font) => (
          <option key={font.value} value={font.value} style={{ fontFamily: font.css }}>
            {font.label}
          </option>
        ))}
      </select>
      <TextBoxControl
        format={format}
        onChange={onChange}
        boxKind={boxKind}
        markColor={markColor}
        placement={placement}
      />
    </div>
  );
}

const NO_COLOR_SWATCH =
  "linear-gradient(to top left, transparent calc(50% - 1px), #ff3737 50%, transparent calc(50% + 1px)), #fff";

/** The fill and border of the box behind a text box's or callout's words. */
function TextBoxControl({
  format,
  onChange,
  boxKind,
  markColor,
  placement,
}: {
  format: TextFormat | undefined;
  onChange: (patch: TextFormatPatch) => void;
  boxKind: "text" | "callout";
  markColor: string;
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useDismiss(open, ref, () => setOpen(false));
  const frame = textBoxFrame(boxKind, markColor, format);
  const swatchClass = "h-6 w-6 rounded-[2px] border border-[var(--border-2)] ring-[var(--accent)] aria-selected:ring-2";
  const fillChoice = format?.fillColor?.toLowerCase();
  const borderChoice = format?.borderOpacity === 0 ? "none" : format?.borderColor?.toLowerCase();
  return (
    <div ref={ref} className="relative flex">
      <button
        type="button"
        aria-label="Box fill and border"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-8 items-center gap-1.5 rounded-sm bg-[var(--bg-elev-2)] px-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elev-3)]"
      >
        <span className="text-[var(--text-muted)]">Box</span>
        <span
          className="h-4 w-4 rounded-[2px]"
          style={{
            background: frame.fill ? frame.fill.color : NO_COLOR_SWATCH,
            border: frame.border ? `2px solid ${frame.border.color}` : "1px dashed var(--edge)",
          }}
        />
      </button>
      {open ? (
        <Popover placement={placement} className="w-[230px] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[12px] font-semibold text-[var(--text-primary)]">Fill</span>
            <button
              type="button"
              aria-label="Default fill"
              aria-pressed={fillChoice === undefined}
              onClick={() => onChange({ fillColor: null })}
              className="rounded-sm px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] aria-pressed:bg-[var(--bg-elev-3)] aria-pressed:text-[var(--text-primary)]"
            >
              Default
            </button>
          </div>
          <div role="listbox" aria-label="Box fill colors" className="grid grid-cols-8 gap-1.5">
            {COLORS.map((option) => (
              <button
                key={option}
                type="button"
                role="option"
                aria-label={option === "transparent" ? "No fill" : `Box fill ${option.toUpperCase()}`}
                aria-selected={fillChoice === option}
                onClick={() => onChange({ fillColor: option })}
                className={swatchClass}
                style={{ background: option === "transparent" ? NO_COLOR_SWATCH : option }}
              />
            ))}
          </div>
          <div className="mb-2 mt-3 flex items-center justify-between">
            <span className="text-[12px] font-semibold text-[var(--text-primary)]">Border</span>
            <button
              type="button"
              aria-label="Default border"
              aria-pressed={borderChoice === undefined}
              onClick={() => onChange({ borderColor: null })}
              className="rounded-sm px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] aria-pressed:bg-[var(--bg-elev-3)] aria-pressed:text-[var(--text-primary)]"
            >
              Default
            </button>
          </div>
          <div role="listbox" aria-label="Box border colors" className="grid grid-cols-8 gap-1.5">
            {COLORS.map((option) => {
              const value = option === "transparent" ? "none" : option;
              return (
                <button
                  key={option}
                  type="button"
                  role="option"
                  aria-label={value === "none" ? "No border" : `Box border ${option.toUpperCase()}`}
                  aria-selected={borderChoice === value}
                  onClick={() => onChange({ borderColor: value })}
                  className={swatchClass}
                  style={{ background: value === "none" ? NO_COLOR_SWATCH : option }}
                />
              );
            })}
          </div>
          <div className="mt-3 flex items-center gap-1" role="group" aria-label="Border width">
            {TEXT_BORDER_WIDTHS.map((value) => (
              <button
                key={value}
                type="button"
                aria-label={`Border width ${value}`}
                aria-pressed={(format?.borderWidth ?? 1) === value}
                disabled={!frame.border}
                onClick={() => onChange({ borderWidth: value })}
                className="flex h-7 flex-1 items-center justify-center rounded-sm hover:bg-[var(--bg-elev-2)] disabled:opacity-40 aria-pressed:bg-[var(--bg-elev-3)]"
              >
                <span className="w-6 rounded-full bg-[var(--text-secondary)]" style={{ height: value }} />
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </div>
  );
}

const HEAD_LABELS: Record<ArrowheadStyle, string> = {
  none: "None",
  solidTriangle: "Solid arrow",
  openTriangle: "Open arrow",
  vShape: "Line arrow",
  openCircle: "Circle",
  diamond: "Diamond",
  square: "Square",
  horizontalLine: "Bar",
  slash: "Slash",
};
const HEAD_ORDER: ArrowheadStyle[] = [
  "none",
  "solidTriangle",
  "openTriangle",
  "vShape",
  "openCircle",
  "diamond",
  "square",
  "horizontalLine",
  "slash",
];

function HeadPreview({ style, end }: { style: ArrowheadStyle; end: "start" | "end" }) {
  const tip = end === "end" ? { x: 28, y: 8 } : { x: 6, y: 8 };
  const from = end === "end" ? { x: 6, y: 8 } : { x: 28, y: 8 };
  const parts = arrowheadParts(style, tip, from, 1.5);
  return (
    <svg width="34" height="16" viewBox="0 0 34 16" aria-hidden="true" className="shrink-0">
      <line x1={from.x} y1={8} x2={tip.x} y2={8} stroke="currentColor" strokeWidth="1.5" />
      {parts.map((part, index) =>
        part.type === "circle" ? (
          <circle key={index} cx={part.cx} cy={part.cy} r={part.r * 0.6} fill="none" stroke="currentColor" strokeWidth="1.5" />
        ) : (
          <path
            key={index}
            d={`M ${part.points.map((p) => `${tip.x + (p.x - tip.x) * 0.6} ${8 + (p.y - 8) * 0.6}`).join(" L ")}${part.closed ? " Z" : ""}`}
            fill={part.filled ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        ),
      )}
    </svg>
  );
}

export function ArrowheadControl({
  end,
  value,
  onChange,
  placement,
}: {
  end: "start" | "end";
  value: ArrowheadStyle;
  onChange: (value: ArrowheadStyle) => void;
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useDismiss(open, ref, () => setOpen(false));
  const name = end === "start" ? "Start" : "End";
  return (
    <div ref={ref} className="relative flex">
      <button
        type="button"
        aria-label={`${name} arrowhead: ${HEAD_LABELS[value]}`}
        aria-expanded={open}
        onClick={() => setOpen((next) => !next)}
        className="flex h-8 items-center gap-1 rounded-sm bg-[var(--bg-elev-2)] px-1.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elev-3)]"
      >
        <HeadPreview style={value} end={end} />
        <span className="text-[var(--text-muted)]">⌄</span>
      </button>
      {open ? (
        <Popover placement={placement} className="w-44 p-1">
          {HEAD_ORDER.map((option) => (
            <button
              key={option}
              type="button"
              role="menuitemradio"
              aria-checked={value === option}
              aria-label={`${name} ${HEAD_LABELS[option]}`}
              onClick={() => {
                onChange(option);
                setOpen(false);
              }}
              className={`flex h-8 w-full items-center justify-between gap-2 rounded px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] ${value === option ? "bg-[var(--bg-elev-2)]" : ""}`}
            >
              {HEAD_LABELS[option]}
              <HeadPreview style={option} end={end} />
            </button>
          ))}
        </Popover>
      ) : null}
    </div>
  );
}

function StampControl({
  placement,
}: {
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
}) {
  const choice = useStampChoice();
  const custom = useCustomStamps();
  const deviceFile = useIsDeviceFile();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);
  useDismiss(open, ref, () => setOpen(false));
  // The list shows at once; the account save follows and is undone if it fails.
  const saveWords = (next: string[]) => {
    const before = [...custom];
    setCustomStamps(next);
    setSaveError(null);
    // With no account the words last until this tab closes.
    if (deviceFile) return;
    void saveCustomStampsAction(next)
      .catch(() => ({ ok: false as const, reason: "Connection interrupted." }))
      .then((result) => {
        if (result.ok) {
          dispatchWalkthroughEvent("walkthrough.preferences.updated", {
            preferences: result.preferences,
          });
        } else {
          setCustomStamps(before);
          setSaveError("Couldn’t save your stamps. Try again.");
        }
      });
  };
  const addWord = () => {
    const word = draft.replace(/\s+/g, " ").trim();
    if (!word) return;
    const next = normalizeCustomStamps([...custom, word]);
    setDraft("");
    setStampChoice({ text: word });
    if (next.length !== custom.length) saveWords(next);
  };
  const full = custom.length >= MAX_CUSTOM_STAMPS;
  return (
    <div ref={ref} className="relative flex">
      <button
        type="button"
        aria-label="Stamp"
        aria-expanded={open}
        data-testid="stamp-picker-button"
        onClick={() => setOpen((value) => !value)}
        className="flex h-8 items-center gap-1 rounded px-2 text-xs font-semibold tracking-wide hover:bg-[var(--bg-elev-2)]"
        style={{ color: choice.color }}
      >
        <span className="border-2 border-current px-1.5 py-[1px] leading-4">{choice.text}</span>
        <span aria-hidden="true" className="text-[10px] text-[var(--text-muted)]">▾</span>
      </button>
      {open ? (
        <Popover placement={placement} className="w-[264px] p-2">
          <div className="mb-2 px-1 text-[12px] font-semibold text-[var(--text-primary)]">Stamp</div>
          <div role="listbox" aria-label="Stamps" className="grid grid-cols-2 gap-1.5">
            {STAMP_PRESETS.map((text) => (
              <button
                key={text}
                type="button"
                role="option"
                aria-selected={choice.text === text}
                data-stamp-preset={text}
                onClick={() => {
                  setStampChoice({ text });
                  setOpen(false);
                }}
                className="flex h-9 items-center justify-center rounded border border-transparent px-1 hover:bg-[var(--bg-elev-2)] aria-selected:border-[var(--accent)]"
              >
                <span
                  className="border-2 border-current px-1.5 text-[10px] font-bold leading-5 tracking-wide"
                  style={{ color: choice.color }}
                >
                  {text}
                </span>
              </button>
            ))}
          </div>
          {custom.length > 0 ? (
            <>
              <div className="mb-1 mt-3 px-1 text-[11px] font-medium text-[var(--text-muted)]">Your stamps</div>
              <div role="listbox" aria-label="Your stamps" className="grid grid-cols-2 gap-1.5">
                {custom.map((text) => (
                  <div key={text} className="group relative flex">
                    <button
                      type="button"
                      role="option"
                      aria-selected={choice.text === text}
                      data-custom-stamp={text}
                      onClick={() => {
                        setStampChoice({ text });
                        setOpen(false);
                      }}
                      className="flex h-9 w-full min-w-0 items-center justify-center rounded border border-transparent px-1 hover:bg-[var(--bg-elev-2)] aria-selected:border-[var(--accent)]"
                    >
                      <span
                        className="truncate border-2 border-current px-1.5 text-[10px] font-bold leading-5 tracking-wide"
                        style={{ color: choice.color }}
                      >
                        {text}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove stamp ${text}`}
                      onClick={() => saveWords(custom.filter((word) => word !== text))}
                      className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--bg-elev-2)] text-[10px] leading-none text-[var(--text-secondary)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : null}
          <form
            className="mt-3 flex gap-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              addWord();
            }}
          >
            <input
              aria-label="New stamp words"
              placeholder={full ? "20 stamps is the most" : "New stamp…"}
              value={draft}
              maxLength={MAX_STAMP_LENGTH}
              disabled={full}
              onChange={(event) => setDraft(event.target.value)}
              className="min-w-0 flex-1 rounded border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-2 py-1 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <button
              type="submit"
              disabled={full || !draft.trim()}
              className="rounded bg-[var(--accent)] px-2.5 text-[12px] font-medium text-[var(--on-accent)] disabled:opacity-40"
            >
              Add
            </button>
          </form>
          {saveError ? (
            <div role="status" className="mt-1.5 px-1 text-[11px] text-[var(--destructive)]">
              {saveError}
            </div>
          ) : null}
        </Popover>
      ) : null}
    </div>
  );
}

function StampControlWithColor({
  placement,
  rootClass,
}: {
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
  rootClass: string;
}) {
  const choice = useStampChoice();
  return (
    <div data-testid="annotation-tool-dock" className={rootClass}>
      <StampControl placement={placement} />
      <ColorControl
        style={{ color: choice.color, opacity: 1, widthPx: 2 }}
        onChange={(patch) => {
          if (patch.color) setStampChoice({ color: patch.color });
        }}
        placement={placement}
      />
      <span className="text-[11px] text-[var(--text-muted)]">Click the page to stamp</span>
    </div>
  );
}

export function AnnotationToolDock({
  activeTool,
  placement = "floating",
}: AnnotationToolDockProps) {
  const styles = useStrokeStyles();
  const store = getStrokeStyleStore();
  const hatchOn = useWebFeatureOn("hatch-fill");
  const curveOn = useWebFeatureOn("spline-polyline");
  const rootClass =
    placement === "command-bar"
      ? "flex min-w-max items-center gap-2"
      : "absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.55)]";

  if (activeTool === "eraser") {
    const radius = Math.round(styles.eraser.radiusPx);
    return (
      <div data-testid="annotation-tool-dock" className={rootClass}>
        <button type="button" aria-label="Partial erase" aria-pressed={styles.eraser.mode === "partial"} onClick={() => store.setEraserSettings({ mode: "partial" })} className="h-8 rounded px-2 text-xs text-[var(--text-secondary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--text-primary)]">Partial</button>
        <button type="button" aria-label="Whole erase" aria-pressed={styles.eraser.mode === "entire"} onClick={() => store.setEraserSettings({ mode: "entire" })} className="h-8 rounded px-2 text-xs text-[var(--text-secondary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--text-primary)]">Whole</button>
        <span className="h-5 w-px bg-[var(--border-1)]" />
        <input type="range" min={ERASER_MIN_RADIUS_PX} max={ERASER_MAX_RADIUS_PX} value={radius} aria-label="Eraser size" onInput={(event) => store.setEraserSettings({ radiusPx: Number(event.currentTarget.value) })} className="h-1 w-20 cursor-pointer accent-[var(--accent)]" />
        <input type="number" min={ERASER_MIN_RADIUS_PX} max={ERASER_MAX_RADIUS_PX} value={radius} aria-label="Eraser size value" onChange={(event) => store.setEraserSettings({ radiusPx: Number(event.target.value) })} className="h-8 w-12 rounded-sm bg-[var(--bg-elev-2)] text-center text-xs text-[var(--text-primary)] outline-none" />
      </div>
    );
  }

  if (activeTool === "stamp") {
    return (
      <StampControlWithColor placement={placement} rootClass={rootClass} />
    );
  }

  if (activeTool === "text-highlight") {
    return (
      <div data-testid="annotation-tool-dock" className={rootClass}>
        <ColorControl
          style={{ ...styles.highlighter, opacity: 1 }}
          onChange={(patch) => {
            if (patch.color) store.setHighlighterStyle({ color: patch.color });
          }}
          placement={placement}
        />
        <div className="flex items-center gap-0.5" role="group" aria-label="Text mark">
          {(
            [
              ["highlight", "Highlight"],
              ["underline", "Underline"],
              ["strikeout", "Strikeout"],
              ["squiggly", "Squiggly"],
            ] as const
          ).map(([value, label]) => {
            const current = styles.highlighter.textMarkupKind ?? "highlight";
            return (
              <button
                key={value}
                type="button"
                aria-label={`Mark: ${label}`}
                aria-pressed={current === value}
                onClick={() =>
                  store.setHighlighterStyle({ textMarkupKind: value === "highlight" ? undefined : value })
                }
                className="flex h-8 items-center rounded-sm px-2 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] aria-pressed:bg-[var(--bg-elev-3)] aria-pressed:text-[var(--text-primary)]"
              >
                <span
                  style={
                    value === "highlight"
                      ? { background: "rgba(253,224,71,.45)", padding: "0 2px" }
                      : {
                          textDecoration:
                            value === "underline"
                              ? "underline"
                              : value === "squiggly"
                                ? "underline wavy"
                                : "line-through",
                        }
                  }
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-[var(--text-muted)]">Drag across the sheet&rsquo;s words</span>
      </div>
    );
  }

  const kind =
    activeTool === "highlighter"
      ? "highlighter"
      : activeTool === "text" || activeTool === "callout"
        ? "text"
        : "pen";
  const style = styles[kind];
  const change = (patch: Partial<StrokeToolStyle>) =>
    kind === "pen"
      ? store.setPenStyle(patch)
      : kind === "highlighter"
        ? store.setHighlighterStyle(patch)
        : store.setTextStyle(patch);

  return (
    <div data-testid="annotation-tool-dock" className={rootClass}>
      <ColorControl style={style} onChange={change} placement={placement} />
      <WidthControl value={style.widthPx} onChange={(widthPx) => change({ widthPx })} placement={placement} label={kind === "text" ? "Font size" : "Width"} />
      {isShapeTool(activeTool) || isPathTool(activeTool) || isMeasureTool(activeTool) ? (
        <StyleControl
          value={style.lineStyle ?? "solid"}
          onChange={(lineStyle) => change({ lineStyle })}
          placement={placement}
          allowCloud={CLOUD_TOOLS.has(activeTool)}
        />
      ) : null}
      {style.lineStyle === "cloud" && CLOUD_TOOLS.has(activeTool) ? (
        <CloudBumpControl
          value={style.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY}
          onChange={(cloudIntensity) => change({ cloudIntensity })}
        />
      ) : null}
      {FILL_TOOLS.has(activeTool) ? (
        <FillControl
          color={style.fillColor}
          opacity={style.fillOpacity ?? DEFAULT_FILL_OPACITY}
          onChange={change}
          placement={placement}
          hatch={style.hatch}
          onHatchChange={
            hatchOn ? (hatch) => change({ hatch: hatch === "none" ? undefined : hatch }) : undefined
          }
        />
      ) : null}
      {activeTool === "shape-polyline" && curveOn ? (
        <CurveControl value={style.curved === true} onChange={(curved) => change({ curved })} />
      ) : null}
      {kind === "text" ? (
        <TextFormatControl
          format={style.textFormat}
          onChange={(patch) => change({ textFormat: patchTextFormat(style.textFormat, patch) })}
          boxKind={activeTool === "callout" ? "callout" : "text"}
          markColor={style.color}
          placement={placement}
        />
      ) : null}
      {activeTool === "shape-line" || activeTool === "shape-polyline" ? (
        <>
          <ArrowheadControl
            end="start"
            value={style.startArrowhead ?? "none"}
            onChange={(startArrowhead) => change({ startArrowhead })}
            placement={placement}
          />
          <ArrowheadControl
            end="end"
            value={style.endArrowhead ?? "none"}
            onChange={(endArrowhead) => change({ endArrowhead })}
            placement={placement}
          />
        </>
      ) : null}
      {isMeasureTool(activeTool) ? (
        <button
          type="button"
          data-testid="measure-set-scale"
          onClick={() => window.dispatchEvent(new CustomEvent(MEASURE_SET_SCALE_EVENT))}
          className="h-8 rounded px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
        >
          Set scale
        </button>
      ) : null}
    </div>
  );
}
