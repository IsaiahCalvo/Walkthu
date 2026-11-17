"use client";

/**
 * The markup bar's colour, width and line controls, built to Survey's own
 * shapes: the colour discs and picker are Survey's code (src/vendor/
 * survey-color), the pills and menus copy Survey's CSS (markup-chrome.css).
 * The tool bar and the picked-mark quick bar both use these, so a pen's
 * settings look the same wherever they show.
 */

import { pagePxToPt, ptToPagePx } from "./markup-units";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { placeHangingPopover } from "@/lib/keep-on-screen";
import CompactColorPickerJs from "@/vendor/survey-color/components/CompactColorPicker";
import DismissBarrierJs from "@/vendor/survey-color/components/DismissBarrier";
import {
  QuickColourDots as QuickColourDotsJs,
  QuickPaintSwatch as QuickPaintSwatchJs,
} from "@/vendor/survey-color/components/QuickStyleControls";
import { quickColoursForTool } from "@/vendor/survey-color/utils/quickStylePresets";
import "@/vendor/survey-color/styles/swatches.css";
import "./markup-chrome.css";

// Survey's parts are plain JavaScript; these are the props Walkthru passes.
const CompactColorPicker = CompactColorPickerJs as unknown as ComponentType<{
  color: string;
  opacity: number;
  onChange: (hex: string, alpha: number, meta?: { phase: "preview" | "commit" }) => void;
  onClose: () => void;
  showOpacity?: boolean;
  minOpacity?: number;
  firstPreset?: "transparent" | "none";
  dismissInsideSelector?: string;
  tabs?: {
    items: { id: string; label: string }[];
    active: string;
    onSelect: (id: string) => void;
  } | null;
}>;
const DismissBarrier = DismissBarrierJs as unknown as ComponentType<{
  active?: boolean;
  onDismiss: () => void;
  insideRefs?: RefObject<HTMLElement | null>[];
  menu?: boolean;
}>;
const QuickColourDots = QuickColourDotsJs as unknown as ComponentType<{
  value: string;
  onPick: (hex: string) => void;
  onOpenPicker?: () => void;
  colours?: readonly string[];
  names?: Readonly<Record<string, string>>;
}>;
const QuickPaintSwatch = QuickPaintSwatchJs as unknown as ComponentType<{
  ring: string;
  center?: string;
  label?: string;
  onOpen: () => void;
}>;

type Side = "bottom" | "top";

/**
 * A pop-up that hangs under the control that opened it, slides only as far
 * as it must to stay in the window, and turns upward when there is no room
 * below. It sits on the page so a bar that scrolls sideways can't clip it.
 */
export function AnchoredLayer({
  anchorRef,
  children,
  align = "start",
  gap = 6,
  className,
  style,
  dataAttrs,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  children: (side: Side) => ReactNode;
  align?: "start" | "center";
  gap?: number;
  className?: string;
  style?: CSSProperties;
  dataAttrs?: Record<string, string>;
}) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState<{ left: number; top: number; side: Side; maxHeight: number | null } | null>(null);

  useLayoutEffect(() => {
    const update = () => {
      const anchor = anchorRef.current;
      const layer = layerRef.current;
      if (!anchor || !layer) return;
      const rect = anchor.getBoundingClientRect();
      const width = layer.offsetWidth;
      // KAL-793: measure at full height (a cap from the last pass would hide
      // it), then open below, above when only that fits, else on the roomier
      // side, capped so it scrolls inside the window.
      const lastMax = layer.style.maxHeight;
      layer.style.maxHeight = "none";
      const height = layer.scrollHeight;
      layer.style.maxHeight = lastMax;
      const next = placeHangingPopover({
        barRect: rect,
        width,
        height,
        preferred: "below",
        bounds: { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight },
        align: align === "center" ? "centre" : "start",
        gap,
      });
      const side: Side = next.side === "below" ? "bottom" : "top";
      const { left, top, maxHeight } = next;
      setPlace((previous) =>
        previous && previous.left === left && previous.top === top && previous.side === side && previous.maxHeight === maxHeight
          ? previous
          : { left, top, side, maxHeight },
      );
    };
    update();
    const frame = window.requestAnimationFrame(update);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
    if (layerRef.current) observer?.observe(layerRef.current);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [align, anchorRef, gap]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={layerRef}
      data-tool-dock-popover=""
      data-survey-part=""
      {...dataAttrs}
      className={className}
      style={{
        position: "fixed",
        zIndex: 1000,
        left: place?.left ?? 0,
        top: place?.top ?? 0,
        visibility: place ? "visible" : "hidden",
        ...(place?.maxHeight ? { maxHeight: place.maxHeight, overflowY: "auto" as const } : null),
        ...style,
      }}
    >
      {children(place?.side ?? "bottom")}
    </div>,
    document.body,
  );
}

export function PillChevron() {
  return (
    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** Survey's setting pill: a preview, the value, a small chevron. */
export function ChromePill({
  buttonRef,
  label,
  value,
  preview,
  open,
  width,
  onToggle,
  disabled,
  testId,
}: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  label: string;
  value: ReactNode;
  preview?: ReactNode;
  open: boolean;
  width?: string;
  onToggle: () => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className="chrome-pill"
      data-state={open ? "open" : "closed"}
      data-testid={testId}
      aria-label={typeof value === "string" ? `${label}: ${value}` : label}
      aria-haspopup="listbox"
      aria-expanded={open}
      data-tip={label}
      data-tip-side="below"
      disabled={disabled}
      style={width ? ({ "--chrome-pill-w": width } as CSSProperties) : undefined}
      onClick={onToggle}
    >
      {preview ? <span className="chrome-pill__preview" aria-hidden="true">{preview}</span> : null}
      <span className="chrome-pill__label">{value}</span>
      <span className="chrome-pill__chevron" aria-hidden="true"><PillChevron /></span>
    </button>
  );
}

/** A pill and the menu it opens, closed by Survey's own dismiss rules. */
export function PillMenu({
  label,
  value,
  preview,
  width,
  menuWidth,
  sizeCard = false,
  disabled,
  testId,
  children,
}: {
  label: string;
  value: ReactNode;
  preview?: ReactNode;
  width?: string;
  menuWidth?: string;
  sizeCard?: boolean;
  disabled?: boolean;
  testId?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <ChromePill
        buttonRef={buttonRef}
        label={label}
        value={value}
        preview={preview}
        open={open}
        width={width}
        disabled={disabled}
        testId={testId}
        onToggle={() => setOpen((next) => !next)}
      />
      {open ? (
        <>
          <DismissBarrier active insideRefs={[menuRef, buttonRef]} onDismiss={close} menu />
          <AnchoredLayer anchorRef={buttonRef}>
            {(side) => (
              <div
                ref={menuRef}
                role="listbox"
                aria-label={label}
                className="chrome-menu"
                data-side={side}
                data-size-card={sizeCard ? "true" : undefined}
                style={{ "--chrome-menu-field-w": menuWidth ?? width ?? "var(--chrome-field-w)" } as CSSProperties}
              >
                {children(close)}
              </div>
            )}
          </AnchoredLayer>
        </>
      ) : null}
    </>
  );
}

/** One row of a pill's menu: a sample, then the words. */
export function MenuOption({
  active,
  sample,
  children,
  onPick,
  label,
}: {
  active: boolean;
  sample?: ReactNode;
  children: ReactNode;
  onPick: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      aria-label={label}
      className={`chrome-menu__option${active ? " is-active" : ""}`}
      onClick={onPick}
    >
      {sample !== undefined ? <span className="chrome-menu__sample" aria-hidden="true">{sample}</span> : null}
      {children}
    </button>
  );
}

export const MARKUP_WIDTHS = [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 32, 50] as const;

/**
 * Survey's width pill and its size card: the typed number on top, twelve
 * quick picks under it. A pick's line grows by rank, not by value, so a 10
 * and a 12 still look different at this size.
 */
export function WidthPill({
  value,
  onChange,
  label = "Width",
  unit = "pt",
  presets = MARKUP_WIDTHS,
  min = 1,
  max = 150,
  shape = "line",
  width,
  raw = false,
}: {
  value: number;
  onChange: (value: number) => void;
  label?: string;
  unit?: string;
  /** Show and set the value as given, with no page px to pt step. */
  raw?: boolean;
  presets?: readonly number[];
  min?: number;
  max?: number;
  shape?: "line" | "dot";
  width?: string;
}) {
  const shown = raw ? value : pagePxToPt(value);
  return (
    <PillMenu label={label} value={`${shown} ${unit}`} width={width} sizeCard testId="markup-width-pill">
      {(close) => <SizeCard value={shown} onChange={(next) => onChange(raw ? next : ptToPagePx(next))} close={close} label={label} unit={unit} presets={presets} min={min} max={max} shape={shape} />}
    </PillMenu>
  );
}

function SizeCard({
  value,
  onChange,
  close,
  label,
  unit,
  presets,
  min,
  max,
  shape,
}: {
  value: number;
  onChange: (value: number) => void;
  close: () => void;
  label: string;
  unit: string;
  presets: readonly number[];
  min: number;
  max: number;
  shape: "line" | "dot";
}) {
  // The card mounts each time it opens, so it starts from the current value.
  const [text, setText] = useState(String(value));
  const commit = (raw: string) => {
    const next = Number(raw);
    if (!Number.isFinite(next) || raw.trim() === "") {
      setText(String(value));
      return;
    }
    onChange(Math.min(max, Math.max(min, next)));
  };
  return (
    <div className="size-card">
      <label className="size-card__field">
        <input
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          value={text}
          aria-label={label}
          onChange={(event) => setText(event.target.value)}
          onBlur={(event) => commit(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              commit(event.currentTarget.value);
              close();
            }
          }}
        />
        <span className="size-card__unit" aria-hidden="true">{unit}</span>
      </label>
      <div className="size-card__chips" role="listbox" aria-label={`${label} presets`}>
        {presets.map((preset, index) => {
          const active = value === preset;
          const rank = presets.length > 1 ? index / (presets.length - 1) : 0;
          const size = Math.round(2 + rank * 18);
          const lineWeight = Math.round((1 + rank * 7) * 2) / 2;
          return (
            <button
              key={preset}
              type="button"
              role="option"
              aria-selected={active}
              aria-label={String(preset)}
              className={`size-card__chip${active ? " is-active" : ""}`}
              onClick={() => {
                onChange(preset);
                close();
              }}
            >
              <span className="size-card__chip-dot" aria-hidden="true">
                {shape === "dot" ? (
                  <span style={{ width: size, height: size }} />
                ) : (
                  <span className="size-card__chip-line" style={{ height: lineWeight }} />
                )}
              </span>
              <span aria-hidden="true">{preset}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export type LineStyleOption = "solid" | "dashed" | "dotted" | "cloud";

function LineSample({ style, width = 16 }: { style: LineStyleOption; width?: number }) {
  if (style === "cloud") {
    return (
      <svg width={width} height="8" viewBox="0 0 16 8" aria-hidden="true">
        <path d="M1 6.5 Q3 1 5 6.5 Q7 1 9 6.5 Q11 1 13 6.5 Q14 4 15 6.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  const dash = style === "dashed" ? "4 2.5" : style === "dotted" ? "0.01 3" : undefined;
  return (
    <svg width={width} height="4" viewBox={`0 0 ${width} 4`} aria-hidden="true">
      <line x1="1" y1="2" x2={width - 1} y2="2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeDasharray={dash} />
    </svg>
  );
}

const LINE_STYLE_LABELS: Record<LineStyleOption, string> = {
  solid: "Solid",
  dashed: "Dashed",
  dotted: "Dotted",
  cloud: "Cloud",
};

/** Survey's line-style pill: Solid, Dashed, Dotted (and Cloud on shapes). */
export function LineStylePill({
  value,
  onChange,
  allowCloud = false,
}: {
  value: LineStyleOption;
  onChange: (value: LineStyleOption) => void;
  allowCloud?: boolean;
}) {
  // A cloud chosen on a rectangle draws a line or arrow solid.
  const shown = value === "cloud" && !allowCloud ? "solid" : value;
  const options: LineStyleOption[] = allowCloud
    ? ["solid", "dashed", "dotted", "cloud"]
    : ["solid", "dashed", "dotted"];
  return (
    <PillMenu
      label="Style"
      value={LINE_STYLE_LABELS[shown]}
      preview={<LineSample style={shown} />}
      width="var(--chrome-field-w-style)"
      testId="markup-style-pill"
    >
      {(close) =>
        options.map((option) => (
          <MenuOption
            key={option}
            active={shown === option}
            sample={<LineSample style={option} width={22} />}
            onPick={() => {
              onChange(option);
              close();
            }}
          >
            {LINE_STYLE_LABELS[option]}
          </MenuOption>
        ))
      }
    </PillMenu>
  );
}

export type ColourChange = { color?: string; opacity?: number; fillColor?: string; fillOpacity?: number };

/**
 * Survey's colour cluster. A one-colour tool (pen, highlighter, line, arrow)
 * shows three quick discs and the rainbow disc; a tool with a border and a
 * fill (shapes, text box, callout) shows one swatch. Either opens Survey's
 * picker under it.
 */
export function ColourCluster({
  tool,
  color,
  opacity,
  fillColor,
  fillOpacity,
  hasFill = false,
  swatch = false,
  showOpacity = true,
  minOpacity,
  firstPreset,
  onChange,
}: {
  tool: string;
  color: string;
  opacity: number;
  fillColor?: string;
  fillOpacity?: number;
  /** Shows the picker's Fill and Border tabs. */
  hasFill?: boolean;
  /** One swatch instead of the quick discs. */
  swatch?: boolean;
  showOpacity?: boolean;
  minOpacity?: number;
  firstPreset?: "transparent" | "none";
  onChange: (change: ColourChange) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"fill" | "border">("border");
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const filled = Boolean(fillColor && fillColor !== "none");
  const onFillTab = hasFill && tab === "fill";
  const { colours, names } = quickColoursForTool(tool, true);

  const pickerColour = onFillTab ? (filled ? fillColor! : "#ffffff") : color;
  const pickerOpacity = onFillTab ? (filled ? fillOpacity ?? 1 : 0) : opacity;

  const apply = (hex: string, alpha: number) => {
    if (onFillTab) {
      if (alpha <= 0) onChange({ fillColor: "none" });
      else onChange({ fillColor: hex, fillOpacity: alpha });
      return;
    }
    // The see-through cell would hide the mark; a border keeps a floor.
    const floor = minOpacity ?? 0.1;
    onChange({ color: hex, opacity: Math.max(floor, alpha) });
  };

  return (
    <span ref={anchorRef} className="inline-flex items-center" data-survey-part="" data-markup-colour="">
      {swatch ? (
        <QuickPaintSwatch
          ring={color}
          center={hasFill ? (filled ? fillColor : "transparent") : color}
          label={hasFill ? "Border and fill colors" : "Color"}
          onOpen={() => {
            setTab("border");
            setOpen((next) => !next);
          }}
        />
      ) : (
        <QuickColourDots
          value={color}
          colours={colours}
          names={names}
          onPick={(hex: string) => onChange({ color: hex, opacity: Math.max(opacity, minOpacity ?? 0.1) })}
          onOpenPicker={() => setOpen((next) => !next)}
        />
      )}
      {open ? (
        <AnchoredLayer anchorRef={anchorRef} align="center" gap={10} dataAttrs={{ "data-annotation-color-picker": "" }}>
          {() => (
            <CompactColorPicker
              color={pickerColour}
              opacity={pickerOpacity}
              showOpacity={showOpacity}
              minOpacity={onFillTab ? 0 : minOpacity}
              firstPreset={onFillTab ? "transparent" : firstPreset ?? "transparent"}
              dismissInsideSelector="[data-markup-colour]"
              tabs={
                hasFill
                  ? {
                      items: [
                        { id: "fill", label: "Fill" },
                        { id: "border", label: "Border" },
                      ],
                      active: tab,
                      onSelect: (id: string) => setTab(id === "fill" ? "fill" : "border"),
                    }
                  : null
              }
              onChange={(hex: string, alpha: number) => apply(hex, alpha)}
              onClose={() => setOpen(false)}
            />
          )}
        </AnchoredLayer>
      ) : null}
    </span>
  );
}

export { PT_PER_PAGE_PX, pagePxToPt, ptToPagePx } from "./markup-units";
