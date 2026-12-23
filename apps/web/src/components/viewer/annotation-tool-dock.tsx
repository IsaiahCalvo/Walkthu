"use client";

import { usePhoneBackLayer } from "@/lib/back-layer";
import { watchLightPopover } from "@/lib/dismiss-rules";
import { useExitCopyRef } from "@/lib/exit-copy";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import { PenTypeMenu } from "./pen-type-picker";
import {
  TEXT_FONT_SIZE_PRESETS,
  patchTextFormat,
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
import type { ToolId } from "./viewer-toolbar";
import { HATCH_PATTERNS, type HatchPattern } from "@/lib/markup-geometry/hatch";
import { LINE_OPACITY_TOOLS, showsFillOpacity } from "./suite-opacity";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import {
  CloudBumpControl,
  ColourCluster,
  EndsPill,
  LineStylePill,
  MenuOption,
  OpacityPill,
  PillMenu,
  WidthPill,
} from "./markup-style-controls";
import { TextToolSettings } from "./text-tool-settings";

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
  activeTool: Extract<ToolId, "pen" | "highlighter" | "eraser" | "text" | "callout" | "text-highlight"> | ShapeToolId | PathToolId | MeasureToolId;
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
      widthPx={style.widthPx}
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
  "measure-area",
  "measure-perimeter",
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
      role="switch"
      aria-label="Curve"
      aria-checked={value}
      data-tip={value ? "Curve on: bends through each corner" : "Curve off: straight sides"}
      data-tip-side="below"
      onClick={() => onChange(!value)}
      className="chrome-toggle chrome-toggle--curve"
    >
      <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
        <path d="M6.2 15.4C9 6.5 15 17.5 17.8 8.6" />
        <circle cx="5" cy="17.5" r="2" />
        <circle cx="19" cy="6.5" r="2" />
      </svg>
      Curve
    </button>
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

export function AnnotationToolDock({
  activeTool,
  placement = "floating",
  part = "all",
}: AnnotationToolDockProps) {
  const styles = useStrokeStyles();
  const store = getStrokeStyleStore();
  const curveOn = useWebFeatureOn("spline-polyline");
  const suiteMatch = useWebFeatureOn("suite-match");
  const quick = part === "quick";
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

  if (activeTool === "text" || activeTool === "callout") {
    return (
      <div data-testid="annotation-tool-dock" className={rootClass}>
        <TextToolSettings
          kind={activeTool}
          color={style.color}
          opacity={style.opacity}
          fontSizePx={style.widthPx}
          format={style.textFormat}
          onInk={change}
          onFontSize={(widthPx) => change({ widthPx })}
          onFormat={(patch) => change({ textFormat: patchTextFormat(style.textFormat, patch) })}
        />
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
      />
      <span className="chrome-divider" aria-hidden="true" />
      {activeTool === "pen" ? (
        <PenTypeMenu
          value={style.penType ?? "basic"}
          onPick={(penType) => change({ penType })}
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
      {style.lineStyle === "cloud" && CLOUD_TOOLS.has(activeTool) ? (
        <CloudBumpControl
          value={style.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY}
          onChange={(cloudIntensity) => change({ cloudIntensity })}
        />
      ) : null}
      {activeTool === "shape-polyline" && curveOn ? (
        <CurveControl value={style.curved === true} onChange={(curved) => change({ curved })} />
      ) : null}
      {activeTool === "shape-line" || activeTool === "shape-arrow" ? (
        <EndsPill
          start={style.startArrowhead ?? "none"}
          end={style.endArrowhead ?? "none"}
          onChange={(side, head) => change(side === "start" ? { startArrowhead: head } : { endArrowhead: head })}
        />
      ) : null}
    </div>
  );
}
