"use client";

import { CloseIcon } from "@/components/ui/action-icons";
import { usePhoneBackLayer } from "@/lib/back-layer";
import { watchLightPopover } from "@/lib/dismiss-rules";
import { useExitCopyRef } from "@/lib/exit-copy";
import { setDrawInputSetting, useDrawInputSettings } from "./stroke-layer/draw-input-settings";
import { usePhoneWidth } from "./use-phone-width";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import { PenTypeMenu } from "./pen-type-picker";
import {
  TEXT_BORDER_WIDTHS,
  TEXT_FONTS,
  TEXT_FONT_SIZE_PRESETS,
  patchTextFormat,
  textBoxFrame,
  textFont,
  type TextFormat,
  type TextFormatPatch,
} from "@/lib/text-format";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Bold, Italic, Strikethrough, Underline } from "lucide";
import { MorphIcon } from "morphicons/react";
import {
  ERASER_MAX_RADIUS_PX,
  ERASER_MIN_RADIUS_PX,
  getStrokeStyleStore,
  styleForTool,
  useStrokeStyles,
  type StrokeToolStyle,
} from "./stroke-layer/stroke-style-store";
import {
  DEFAULT_FILL_OPACITY,
  isShapeTool,
  type ShapeToolId,
} from "./stroke-layer/shape-geometry";
import { isPathTool, type PathToolId } from "./stroke-layer/path-tool";
import {
  isMeasureTool,
  type MeasureToolId,
} from "./stroke-layer/measure-tool";
import {
  REVIEW_STAMP_PRESETS,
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
import { HATCH_PATTERNS, type HatchPattern } from "@/lib/markup-geometry/hatch";
import { LINE_OPACITY_TOOLS, showsFillOpacity } from "./suite-opacity";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { useScrollEdges } from "./scroll-more-hint";
import {
  CalloutHeadPill,
  ColourCluster,
  EndsPill,
  LineStylePill,
  MenuOption,
  OpacityPill,
  PillChevron,
  PillMenu,
  WidthPill,
} from "./markup-style-controls";

/** Tools whose shapes or box borders can be drawn as a revision cloud. */
export const CLOUD_TOOLS: ReadonlySet<string> = new Set([
  "shape-rect",
  "shape-ellipse",
  "shape-polygon",
  "shape-cloud",
  "shape-polyline",
  "text",
  "callout",
]);

type AnnotationToolDockProps = {
  activeTool: Extract<ToolId, "pen" | "highlighter" | "eraser" | "text" | "callout" | "stamp" | "text-highlight"> | ShapeToolId | PathToolId | MeasureToolId;
  placement?: "floating" | "command-bar";
  /**
   * Which of the tool's settings to show. "all" (the default) is every one,
   * on one line. A phone splits them as Survey's does
   * (MobilePdfViewerChrome.jsx MobileToolProperties): "quick" is the slim
   * strip (colour, then width), and "sheet" is every setting again, wrapping
   * inside the tool's settings sheet that the strip's "…" opens.
   */
  part?: "all" | "quick" | "sheet";
};

/** Whether a tool has settings past its phone strip, so the strip ends in "…". */
export function toolHasMoreSettings(tool: AnnotationToolDockProps["activeTool"]): boolean {
  // The stamp (stamp, colour) fits on the strip whole. The eraser's strip is
  // whole too, but its "…" opens its own card (Mode, Size) as Survey's does.
  return tool !== "stamp";
}

const COLORS = [
  "transparent", "#ff3737", "#ec3f83", "#e13cff", "#7d35ee", "#1515d9",
  "#2e7de9", "#55dce9", "#74ee95", "#69ef4b", "#a9f444", "#fff340",
  "#f68a32", "#ffffff", "#858585", "#000000",
] as const;

/**
 * A dock popover follows the shared dismiss rules (lib/dismiss-rules.ts): a
 * press outside closes it and still does its job, a press on the bare page
 * only closes it, Escape closes only the topmost thing, and the phone's back
 * gesture closes it before it leaves the walk.
 */
function useDismiss(
  open: boolean,
  ref: RefObject<HTMLDivElement | null>,
  close: () => void,
) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  }, [close]);
  useEffect(() => {
    if (!open) return;
    return watchLightPopover({
      contains: (target) =>
        Boolean(ref.current?.contains(target)) ||
        // Command-bar popovers render in a portal, outside the control.
        Boolean(target.closest("[data-tool-dock-popover]")),
      close: () => closeRef.current(),
    });
  }, [open, ref]);
  usePhoneBackLayer(open, () => closeRef.current());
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
        previous && previous.left === left && previous.top === rect.bottom + 6
          ? previous
          : { left, top: rect.bottom + 6 },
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
    "rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)] shadow-[var(--shadow-popover)]";
  // It slides 8px from its control as it comes and goes (globals.css,
  // data-popover; lib/exit-copy.ts).
  const exitRef = useExitCopyRef("menu", popoverRef);
  if (portal) {
    return (
      <>
        <span ref={anchorRef} hidden />
        {typeof document !== "undefined"
          ? createPortal(
              <div
                ref={exitRef}
                data-tool-dock-popover=""
                data-popover=""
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
      ref={exitRef}
      data-popover=""
      data-side="top"
      className={`absolute bottom-full left-1/2 z-[100] mb-2 -translate-x-1/2 ${surface} ${className}`}
    >
      {children}
    </div>
  );
}

function ColorControl({
  style,
  onChange,
  tool,
  swatch = false,
  firstPreset,
}: {
  style: StrokeToolStyle;
  onChange: (patch: Partial<StrokeToolStyle>) => void;
  placement?: NonNullable<AnnotationToolDockProps["placement"]>;
  tool: string;
  swatch?: boolean;
  firstPreset?: "transparent" | "none";
}) {
  const hasFill = FILL_TOOLS.has(tool);
  return (
    <ColourCluster
      tool={tool}
      color={style.color}
      opacity={style.opacity}
      fillColor={hasFill ? style.fillColor : undefined}
      fillOpacity={hasFill ? style.fillOpacity ?? DEFAULT_FILL_OPACITY : undefined}
      hasFill={hasFill}
      swatch={swatch || hasFill}
      firstPreset={firstPreset}
      lineStyle={style.lineStyle}
      onChange={(change) => {
        const patch: Partial<StrokeToolStyle> = {};
        if (change.color) patch.color = change.color.toLowerCase();
        if (change.opacity !== undefined) patch.opacity = change.opacity;
        if (change.fillColor !== undefined) {
          patch.fillColor = change.fillColor === "none" ? "none" : change.fillColor.toLowerCase();
        }
        if (change.fillOpacity !== undefined) patch.fillOpacity = change.fillOpacity;
        onChange(patch);
      }}
    />
  );
}

function WidthControl({
  value,
  onChange,
  label = "Width",
  presets,
  min,
  max,
}: {
  value: number;
  onChange: (value: number) => void;
  placement?: NonNullable<AnnotationToolDockProps["placement"]>;
  label?: string;
  presets?: readonly number[];
  min?: number;
  max?: number;
}) {
  return <WidthPill value={value} onChange={onChange} label={label} presets={presets} min={min} max={max} />;
}

type LineStyleOption = "solid" | "dashed" | "dotted" | "longDash" | "dashDot" | "cloud";

export function StyleControl({
  value,
  onChange,
  allowCloud = false,
}: {
  value: LineStyleOption;
  onChange: (value: LineStyleOption) => void;
  placement?: NonNullable<AnnotationToolDockProps["placement"]>;
  allowCloud?: boolean;
}) {
  return <LineStylePill value={value} onChange={onChange} allowCloud={allowCloud} />;
}

const FILL_OPACITIES = [0.3, 0.6, 1] as const;

/** Tools whose shapes can be filled. */
export const FILL_TOOLS: ReadonlySet<string> = new Set([
  "shape-rect",
  "shape-ellipse",
  "shape-polygon",
  "shape-cloud",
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
        className="chrome-pill chrome-pill--auto"
        data-state={open ? "open" : "closed"}
      >
        <span>Fill</span>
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
                data-plain-states=""
                aria-label={option === "transparent" ? "No fill" : `Fill ${option.toUpperCase()}`}
                aria-selected={option === "transparent" ? !filled : color?.toLowerCase() === option}
                onClick={() => onChange({ fillColor: option === "transparent" ? "none" : option })}
                className="h-6 w-6 rounded-[2px] border border-[var(--border-2)] ring-[var(--accent)] transition-shadow duration-[var(--motion-state)] ease-[var(--ease-state)] hover:shadow-[0_0_0_2px_var(--edge)] aria-selected:ring-2"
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
                className="h-7 flex-1 rounded-sm text-[11px] text-[var(--text-secondary)] enabled:hover:bg-[var(--bg-elev-2)] disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:bg-[var(--accent-bg)] aria-pressed:text-[var(--text-primary)]"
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
                    className="flex h-7 w-7 items-center justify-center rounded-sm text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] aria-selected:bg-[var(--accent-bg)] aria-selected:text-[var(--text-primary)]"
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

/** The hatch pattern inside a filled shape (Nightly), as one setting pill. */
export function HatchControl({
  value,
  onChange,
}: {
  value: HatchPattern | "none";
  onChange: (hatch: HatchPattern | "none") => void;
}) {
  const options = ["none", ...HATCH_PATTERNS.map((p) => p.id)] as const;
  const labelOf = (pattern: HatchPattern | "none") =>
    pattern === "none" ? "No hatch" : HATCH_PATTERNS.find((p) => p.id === pattern)!.label;
  return (
    <PillMenu
      label="Hatch"
      value={value === "none" ? "None" : labelOf(value)}
      preview={<HatchIcon pattern={value} />}
      width="var(--chrome-field-w-hatch)"
      testId="markup-hatch-pill"
    >
      {(close) =>
        options.map((pattern) => (
          <MenuOption
            key={pattern}
            label={labelOf(pattern)}
            active={value === pattern}
            sample={<HatchIcon pattern={pattern} />}
            onPick={() => {
              onChange(pattern);
              close();
            }}
          >
            {pattern === "none" ? "None" : labelOf(pattern)}
          </MenuOption>
        ))
      }
    </PillMenu>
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
      className="chrome-toggle"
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
  // A blank draft lets Backspace replace the whole number without saving 1.
  const [cleared, setCleared] = useState(false);
  return (
    <label className="chrome-label inline-flex items-center gap-1">
      Bump
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={cleared ? "" : value}
        onBlur={() => setCleared(false)}
        aria-label="Cloud bump size"
        data-tip="Cloud bump size"
        data-tip-side="below"
        onChange={(event) => {
          const raw = event.target.value;
          if (raw === "") {
            setCleared(true);
          } else if (/^\d+$/.test(raw)) {
            setCleared(false);
            onChange(Math.max(1, Math.min(20, Number.parseInt(raw, 10))));
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className="chrome-field"
        style={{ width: 36 }}
      />
    </label>
  );
}

const FORMAT_FLAGS = [
  { key: "bold", label: "Bold", icon: Bold },
  { key: "italic", label: "Italic", icon: Italic },
  { key: "underline", label: "Underline", icon: Underline },
  { key: "strike", label: "Strikethrough", icon: Strikethrough },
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
/** Survey's font pill. It sits before the size, as in Survey's text row. */
export function FontPill({
  format,
  onChange,
}: {
  format: TextFormat | undefined;
  onChange: (patch: TextFormatPatch) => void;
}) {
  return (
    <PillMenu
      label="Font"
      value={<span style={{ fontFamily: textFont(format).css }}>{textFont(format).label}</span>}
      width="var(--chrome-field-w-font)"
      testId="markup-font-pill"
    >
      {(close) =>
        TEXT_FONTS.map((font) => (
          <MenuOption
            key={font.value}
            label={font.label}
            active={textFont(format).value === font.value}
            onPick={() => {
              onChange({ fontFamily: font.value });
              close();
            }}
          >
            <span style={{ fontFamily: font.css }}>{font.label}</span>
          </MenuOption>
        ))
      }
    </PillMenu>
  );
}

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
    "chrome-text-toggle";
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Text format">
      <span className="chrome-divider" aria-hidden="true" />
      {FORMAT_FLAGS.map((flag) => (
        <button
          key={flag.key}
          type="button"
          aria-label={flag.label}
          aria-pressed={Boolean(format?.[flag.key])}
          onClick={() => onChange({ [flag.key]: !format?.[flag.key] })}
          className={buttonClass}
        >
          <MorphIcon icon={flag.icon} size={14} strokeWidth={1.8} reducedMotion="user" />
        </button>
      ))}
      <span className="chrome-divider" aria-hidden="true" />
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
      <span className="chrome-divider" aria-hidden="true" />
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
      <span className="chrome-divider" aria-hidden="true" />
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
  const swatchClass =
    "h-6 w-6 rounded-[2px] border border-[var(--border-2)] ring-[var(--accent)] transition-shadow duration-[var(--motion-state)] ease-[var(--ease-state)] hover:shadow-[0_0_0_2px_var(--edge)] aria-selected:ring-2";
  const fillChoice = format?.fillColor?.toLowerCase();
  const borderChoice = format?.borderOpacity === 0 ? "none" : format?.borderColor?.toLowerCase();
  return (
    <div ref={ref} className="relative flex">
      <button
        type="button"
        aria-label="Box fill and border"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="chrome-pill chrome-pill--auto"
        data-state={open ? "open" : "closed"}
      >
        <span>Box</span>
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
              className="rounded-sm px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] aria-pressed:bg-[var(--accent-bg)] aria-pressed:text-[var(--text-primary)]"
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
                data-plain-states=""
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
              className="rounded-sm px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] aria-pressed:bg-[var(--accent-bg)] aria-pressed:text-[var(--text-primary)]"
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
                  data-plain-states=""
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
                className="flex h-7 flex-1 items-center justify-center rounded-sm enabled:hover:bg-[var(--bg-elev-2)] disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:bg-[var(--accent-bg)]"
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

function StampControl({
  placement,
}: {
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
}) {
  const choice = useStampChoice();
  const custom = useCustomStamps();
  const deviceFile = useIsDeviceFile();
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const edges = useScrollEdges(listRef, open);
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
        className="chrome-pill chrome-pill--auto"
        data-state={open ? "open" : "closed"}
      >
        <span
          className="border-[1.5px] border-current px-1 text-[9px] font-bold leading-[11px] tracking-wide"
          style={{ color: choice.color }}
        >
          {choice.text}
        </span>
        <span className="chrome-pill__chevron" aria-hidden="true"><PillChevron /></span>
      </button>
      {open ? (
        <Popover placement={placement} className="w-[264px] overflow-hidden">
          {/* No painted scrollbars, so a fade shows that more stamps are
              above or below (#800), as in the shortcuts list (#782). */}
          <div className="relative">
          <div
            aria-hidden="true"
            data-testid="stamp-picker-more-above"
            data-shown={edges.above ? "true" : "false"}
            className={`pointer-events-none absolute inset-x-0 top-0 z-[1] h-6 bg-gradient-to-b from-[var(--surface-2)] to-transparent transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)] ${edges.above ? "opacity-100" : "opacity-0"}`}
          />
          <div ref={listRef} data-testid="stamp-picker-list" className="max-h-[70vh] overflow-y-auto p-2">
          <div className="mb-1.5 px-1 text-[12px] font-semibold text-[var(--text-primary)]">Site stamps</div>
          <div role="listbox" aria-label="Stamps" className="grid grid-cols-2 gap-1.5">
            {STAMP_PRESETS.map((text) => (
              <button
                key={text}
                type="button"
                role="option"
                aria-selected={choice.text === text}
                data-stamp-preset={text}
                data-tip={text}
                onClick={() => {
                  setStampChoice({ text });
                  setOpen(false);
                }}
                className="flex h-9 items-center justify-center rounded border border-transparent px-1 hover:bg-[var(--bg-elev-2)] aria-selected:border-[var(--accent)]"
              >
                <span
                  className="truncate border-2 border-current px-1.5 text-[10px] font-bold leading-5 tracking-wide"
                  style={{ color: choice.color }}
                >
                  {text}
                </span>
              </button>
            ))}
          </div>
          <div className="mb-1.5 mt-3 px-1 text-[11px] font-medium text-[var(--text-muted)]">Review stamps</div>
          {/* One per row: review stamps are long ("FOR INFORMATION ONLY") and
              were cut to "FOR INFORMATI…" two to a row (#516). */}
          <div role="listbox" aria-label="Review stamps" className="grid grid-cols-1 gap-1.5">
            {REVIEW_STAMP_PRESETS.map((text) => (
              <button
                key={`review-${text}`}
                type="button"
                role="option"
                aria-selected={choice.text === text}
                data-review-stamp-preset={text}
                data-tip={text}
                onClick={() => {
                  setStampChoice({ text });
                  setOpen(false);
                }}
                className="flex h-9 items-center justify-center rounded border border-transparent px-1 hover:bg-[var(--bg-elev-2)] aria-selected:border-[var(--accent)]"
              >
                <span
                  className="truncate border-2 border-current px-1.5 text-[10px] font-bold leading-5 tracking-wide"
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
                      data-tip={text}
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
                      <CloseIcon size={9} />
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
          </div>
          <div
            aria-hidden="true"
            data-testid="stamp-picker-more-below"
            data-shown={edges.below ? "true" : "false"}
            className={`pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-10 bg-gradient-to-t from-[var(--surface-2)] to-transparent transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)] ${edges.below ? "opacity-100" : "opacity-0"}`}
          />
          </div>
        </Popover>
      ) : null}
    </div>
  );
}

function StampControlWithColor({
  placement,
  rootClass,
  hint = true,
}: {
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
  rootClass: string;
  /** The "Click the page to stamp" words; the phone strip has no room for them. */
  hint?: boolean;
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
        tool="stamp"
      />
      {hint ? <span className="chrome-label">Click the page to stamp</span> : null}
    </div>
  );
}

/**
 * The armed tool's opacity pills (Nightly `suite-match`): one for the pen,
 * the highlighter, the line and the arrow, Border then Fill for a shape that
 * can be filled. Fill shows only once the shape has a fill colour.
 */
export function ToolOpacityPills({
  tool,
  style,
  onChange,
  onPreview,
}: {
  tool: string;
  style: StrokeToolStyle;
  onPreview?: (patch: Pick<Partial<StrokeToolStyle>, "opacity" | "fillOpacity"> | null) => void;
  onChange: (patch: Partial<StrokeToolStyle>) => void;
}) {
  if (tool === "pen" || tool === "highlighter" || LINE_OPACITY_TOOLS.has(tool)) {
    return <OpacityPill value={style.opacity} color={style.color} onPreview={(opacity) => onPreview?.(opacity === null ? null : { opacity })} onChange={(opacity) => onChange({ opacity })} />;
  }
  if (!FILL_TOOLS.has(tool)) return null;
  const fillOpacity = style.fillOpacity ?? DEFAULT_FILL_OPACITY;
  const filled = showsFillOpacity(style.fillColor, fillOpacity);
  return (
    <>
      <OpacityPill kind="border" value={style.opacity} color={style.color} onPreview={(opacity) => onPreview?.(opacity === null ? null : { opacity })} onChange={(opacity) => onChange({ opacity })} />
      {filled ? (
        <OpacityPill
          kind="fill"
          value={fillOpacity}
          color={style.fillColor!}
          onPreview={(fillOpacity) => onPreview?.(fillOpacity === null ? null : { fillOpacity })}
          onChange={(fillOpacity) => onChange({ fillOpacity })}
        />
      ) : null}
    </>
  );
}

/** Survey's eraser sizes, from the ring's smallest to its largest. */
const ERASER_SIZES = [8, 12, 16, 20, 24, 32, 48, 64, 80, 100, 128] as const;

function DrawInputSettings({ placement }: { placement: NonNullable<AnnotationToolDockProps["placement"]> }) {
  const settings = useDrawInputSettings();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, ref, () => setOpen(false));
  return (
    <div ref={ref} className="relative flex">
      <button type="button" className="chrome-pill chrome-pill--auto" aria-expanded={open}
        onClick={() => setOpen((value) => !value)}>Draw settings</button>
      {open ? (
        <Popover placement={placement} className="grid w-[235px] gap-2 p-3">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.stylusOnly}
              onChange={(event) => setDrawInputSetting("stylusOnly", event.target.checked)} />
            Apple Pencil / Stylus only
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.holdToShape}
              onChange={(event) => setDrawInputSetting("holdToShape", event.target.checked)} />
            Hold to shape
          </label>
        </Popover>
      ) : null}
    </div>
  );
}

export function AnnotationToolDock({
  activeTool,
  placement = "floating",
  part = "all",
}: AnnotationToolDockProps) {
  const styles = useStrokeStyles();
  const store = getStrokeStyleStore();
  const hatchOn = useWebFeatureOn("hatch-fill");
  const curveOn = useWebFeatureOn("spline-polyline");
  const suiteMatch = useWebFeatureOn("suite-match");
  const isPhone = usePhoneWidth();
  const quick = part === "quick" && toolHasMoreSettings(activeTool);
  const rootClass =
    part === "sheet"
      ? "flex flex-wrap items-center gap-2"
      : placement === "command-bar"
      ? "flex min-w-max items-center gap-1.5"
      : "absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.55)]";

  if (activeTool === "eraser") {
    // Survey's eraser row: Full then Partial as two icon buttons, then the size
    // pill. The size is the ring's width across, in screen pixels.
    return (
      <div data-testid="annotation-tool-dock" className={rootClass}>
        <div className="chrome-segmented" role="group" aria-label="Eraser type" style={{ width: 72 }}>
          {(
            [
              ["entire", "Full Eraser", "M3 15C6 8 9 7 12 12C15 17 18 16 21 9", undefined],
              ["partial", "Partial Eraser", "M3 15C6 8 9 7 12 12C15 17 18 16 21 9", "2 3"],
            ] as const
          ).map(([mode, label, d, dash]) => (
            <button
              key={mode}
              type="button"
              aria-label={label}
              data-tip={label}
              data-tip-side="below"
              aria-pressed={styles.eraser.mode === mode}
              data-eraser-mode={mode}
              onClick={() => store.setEraserSettings({ mode })}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d={d} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeDasharray={dash} />
              </svg>
            </button>
          ))}
        </div>
        <span className="chrome-divider" aria-hidden="true" />
        <WidthPill
          value={Math.round(styles.eraser.radiusPx * 2)}
          onChange={(size) => store.setEraserSettings({ radiusPx: size / 2 })}
          label="Size"
          raw
          presets={ERASER_SIZES}
          min={ERASER_MIN_RADIUS_PX * 2}
          max={ERASER_MAX_RADIUS_PX * 2}
          shape="dot"
        />
      </div>
    );
  }

  if (activeTool === "stamp") {
    return (
      <StampControlWithColor placement={placement} rootClass={rootClass} hint={part !== "quick"} />
    );
  }

  if (activeTool === "text-highlight") {
    const markStyle = styleForTool(styles, "text-highlight");
    return (
      <div data-testid="annotation-tool-dock" className={rootClass}>
        <ColorControl
          style={markStyle}
          onChange={(patch) => {
            const next: Partial<StrokeToolStyle> = {};
            if (patch.color) next.color = patch.color;
            if (patch.opacity !== undefined) next.opacity = patch.opacity;
            if (Object.keys(next).length > 0) store.setToolStyle("text-highlight", next);
          }}
          placement={placement}
          tool="highlighter"
        />
        {quick ? null : (
        <>
        <span className="chrome-divider" aria-hidden="true" />
        <div className="flex items-center gap-0.5" role="group" aria-label="Text mark">
          {(
            [
              ["highlight", "Highlight"],
              ["underline", "Underline"],
              ["strikeout", "Strikeout"],
              ["squiggly", "Squiggly"],
            ] as const
          ).map(([value, label]) => {
            const current = markStyle.textMarkupKind ?? "highlight";
            return (
              <button
                key={value}
                type="button"
                aria-label={`Mark: ${label}`}
                aria-pressed={current === value}
                onClick={() =>
                  store.setToolStyle("text-highlight", { textMarkupKind: value === "highlight" ? undefined : value })
                }
                className="chrome-toggle"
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
        <span className="chrome-label">Drag across the page&rsquo;s words</span>
        </>
        )}
      </div>
    );
  }

  const kind =
    activeTool === "highlighter"
      ? "highlighter"
      : activeTool === "text" || activeTool === "callout"
        ? "text"
        : "pen";
  const style = styleForTool(styles, activeTool);
  const change = (patch: Partial<StrokeToolStyle>) => store.setToolStyle(activeTool, patch);
  const widthControl = (
    <WidthControl
      value={style.widthPx}
      onChange={(widthPx) => change({ widthPx })}
      placement={placement}
      label={kind === "text" ? "Font size" : "Width"}
      presets={kind === "text" ? TEXT_FONT_SIZE_PRESETS : undefined}
      min={kind === "text" ? 6 : undefined}
      max={kind === "text" ? 144 : undefined}
    />
  );

  if (quick) {
    // The phone strip: the tool's first two controls, as Survey's strip.
    return (
      <div data-testid="annotation-tool-dock" data-part="quick" className={rootClass}>
        <ColorControl
          style={style}
          onChange={change}
          placement={placement}
          tool={activeTool === "highlighter" ? "highlighter" : activeTool}
          firstPreset={kind === "text" ? "none" : undefined}
        />
        <span className="chrome-divider" aria-hidden="true" />
        {widthControl}
      </div>
    );
  }

  return (
    <div data-testid="annotation-tool-dock" className={rootClass}>
      <ColorControl
        style={style}
        onChange={change}
        placement={placement}
        tool={activeTool === "highlighter" ? "highlighter" : activeTool}
        firstPreset={kind === "text" ? "none" : undefined}
      />
      <span className="chrome-divider" aria-hidden="true" />
      {activeTool === "pen" ? (
        <PenTypeMenu
          value={style.penType ?? "basic"}
          onPick={(penType) => change({ penType })}
        />
      ) : null}
      {/* On a phone these choices sit in the rail's More (phone-rail-foot.tsx), as Survey's. */}
      {(activeTool === "pen" || activeTool === "highlighter") && !isPhone ? <DrawInputSettings placement={placement} /> : null}
      {kind === "text" ? (
        <FontPill
          format={style.textFormat}
          onChange={(patch) => change({ textFormat: patchTextFormat(style.textFormat, patch) })}
        />
      ) : null}
      {widthControl}
      {suiteMatch ? (
        <ToolOpacityPills key={activeTool} tool={activeTool} style={style} onChange={change} onPreview={(patch) => store.previewToolOpacity(activeTool, patch)} />
      ) : null}
      {isShapeTool(activeTool) || isPathTool(activeTool) || isMeasureTool(activeTool) ? (
        <StyleControl
          value={style.lineStyle ?? "solid"}
          onChange={(lineStyle) => change({ lineStyle })}
          placement={placement}
          allowCloud={CLOUD_TOOLS.has(activeTool)}
        />
      ) : null}
      {style.lineStyle === "cloud" && CLOUD_TOOLS.has(activeTool) && kind !== "text" ? (
        <CloudBumpControl
          value={style.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY}
          onChange={(cloudIntensity) => change({ cloudIntensity })}
        />
      ) : null}
      {FILL_TOOLS.has(activeTool) && hatchOn ? (
        <HatchControl
          value={style.hatch ?? "none"}
          onChange={(hatch) => change({ hatch: hatch === "none" ? undefined : hatch })}
        />
      ) : null}
      {activeTool === "shape-polyline" && curveOn ? (
        <CurveControl value={style.curved === true} onChange={(curved) => change({ curved })} />
      ) : null}
      {kind === "text" ? (
        <>
          <StyleControl
            value={style.textFormat?.lineStyle ?? "solid"}
            onChange={(lineStyle) =>
              change({
                textFormat: patchTextFormat(style.textFormat, {
                  lineStyle,
                  ...(lineStyle === "cloud" && !style.textFormat?.cloudIntensity
                    ? { cloudIntensity: DEFAULT_CLOUD_INTENSITY }
                    : {}),
                }),
              })
            }
            placement={placement}
            allowCloud
          />
          {style.textFormat?.lineStyle === "cloud" ? (
            <CloudBumpControl
              value={style.textFormat.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY}
              onChange={(cloudIntensity) =>
                change({ textFormat: patchTextFormat(style.textFormat, { cloudIntensity }) })
              }
            />
          ) : null}
          {activeTool === "callout" ? (
            <CalloutHeadPill
              value={(style.textFormat?.arrowheadStyle as ArrowheadStyle | undefined) ?? "solidTriangle"}
              onChange={(arrowheadStyle) =>
                change({ textFormat: patchTextFormat(style.textFormat, { arrowheadStyle }) })
              }
            />
          ) : null}
          <TextFormatControl
            format={style.textFormat}
            onChange={(patch) => change({ textFormat: patchTextFormat(style.textFormat, patch) })}
            boxKind={activeTool === "callout" ? "callout" : "text"}
            markColor={style.color}
            placement={placement}
          />
        </>
      ) : null}
      {activeTool === "shape-line" || activeTool === "shape-arrow" || activeTool === "shape-polyline" ? (
        <EndsPill
          start={style.startArrowhead ?? "none"}
          end={style.endArrowhead ?? "none"}
          onChange={(side, head) => change(side === "start" ? { startArrowhead: head } : { endArrowhead: head })}
        />
      ) : null}
    </div>
  );
}
