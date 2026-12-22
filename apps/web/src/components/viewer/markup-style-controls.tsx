"use client";

/**
 * The markup bar's colour, width and line controls, built to Survey's own
 * shapes: the colour discs and picker are Survey's code (src/vendor/
 * survey-viewer), the pills and menus copy Survey's CSS (markup-chrome.css).
 * The tool bar and the picked-mark quick bar both use these, so a pen's
 * settings look the same wherever they show.
 */

import { leavingProps, useExitPresence } from "./use-exit-presence";
import { MIN_STROKE_OPACITY } from "./suite-opacity";
import { pagePxToPt, ptToPagePx } from "./markup-units";
import { normalizeAnnotationSize, sizeSliderFractionOf, sizeSliderValueAt } from "@/vendor/survey-viewer/src/utils/annotationSize";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { placeSelectionMenu, toolbarSelection } from "./selection/clear-menu-placement";
import { placeHangingPopover } from "@/lib/keep-on-screen";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import { arrowheadParts } from "@/lib/markup-geometry/arrowheads";
import CompactColorPickerJs from "@/vendor/survey-viewer/src/components/CompactColorPicker";
import DismissBarrierJs from "@/vendor/survey-viewer/src/components/DismissBarrier";
import {
  QuickColourDots as QuickColourDotsJs,
  QuickPaintSwatch as QuickPaintSwatchJs,
} from "@/vendor/survey-viewer/src/components/QuickStyleControls";
import { quickColoursForTool } from "@/vendor/survey-viewer/src/utils/quickStylePresets";
import "@/vendor/survey-viewer/src/styles/swatches.css";
import "./markup-chrome.css";
import "./phone-tool-sheet.css";
import { PhoneSheet } from "@/components/phone-sheet";
import { usePhoneWidth } from "./use-phone-width";

// Survey's parts are plain JavaScript; these are the props Walkthru passes.
const CompactColorPicker = CompactColorPickerJs as unknown as ComponentType<{
  color: string;
  opacity: number;
  onChange: (hex: string, alpha: number, meta?: { phase: "preview" | "commit" }) => void;
  /** None: no tap-outside barrier (a phone sheet closes itself). */
  onClose?: () => void;
  /** 'phone' fills its host's width, as Survey's phone colour sheet. */
  platform?: "desktop" | "phone";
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
  onDismiss: (event?: Event) => void;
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
      const frame = toolbarSelection(anchor);
      const bar = anchor.closest("[data-selection-quick-bar]");
      const clear = frame && bar ? placeSelectionMenu(frame, { width, height }, next, {
        extra: [bar.getBoundingClientRect()], scrollable: true,
      }) : null;
      if (frame && !clear) { setPlace(null); return; }
      const { left, top } = clear ?? next;
      const maxHeight = clear ? (clear.height < height ? clear.height : null) : next.maxHeight;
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
    const bar = anchorRef.current?.closest("[data-selection-quick-bar]");
    const moved = bar ? new MutationObserver(update) : null;
    if (bar) moved?.observe(bar, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      moved?.disconnect();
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
  popup = "listbox",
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
  popup?: "listbox" | "dialog";
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className="chrome-pill"
      data-state={open ? "open" : "closed"}
      data-testid={testId}
      aria-label={typeof value === "string" ? `${label}: ${value}` : label}
      aria-haspopup={popup}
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
  // The menu goes back the way it came on the menu exit time.
  const [shown, leaving] = useExitPresence(open);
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
      {shown ? (
        <>
          {open ? <DismissBarrier active insideRefs={[menuRef, buttonRef]} onDismiss={close} menu /> : null}
          <AnchoredLayer anchorRef={buttonRef}>
            {(side) => (
              <div
                ref={menuRef}
                role={leaving ? undefined : "listbox"}
                aria-label={leaving ? undefined : label}
                {...leavingProps(leaving)}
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
 * Survey's width pill and its size card: the typed number on top, a slider
 * (owner 2026-12-21: "we should be able to use a slider"), then twelve quick
 * picks. A pick's line grows by rank, not by value, so a 10 and a 12 still
 * look different at this size.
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
      <SizeSlider
        label={label}
        unit={unit}
        min={Math.max(min, presets[0] ?? min)}
        max={Math.min(max, presets[presets.length - 1] ?? max)}
        decimals={shape === "dot" ? 0 : 1}
        value={value}
        onSlide={(next) => setText(String(next))}
        onRelease={(next) => {
          setText(String(next));
          onChange(next);
        }}
      />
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

/**
 * The size card's slider, as Survey's (src/components/AnnotationSizeControl.jsx
 * SizeSlider): a wedge filled to the thumb, on Survey's log scale (the vendored
 * annotationSize.js), so thin widths get most of the track. The field follows
 * the thumb; letting go sets the width once, so a drag is one change.
 */
function SizeSlider({
  label,
  unit,
  min,
  max,
  decimals,
  value,
  onSlide,
  onRelease,
}: {
  label: string;
  unit: string;
  min: number;
  max: number;
  decimals: number;
  value: number;
  onSlide: (value: number) => void;
  onRelease: (value: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number | null; last: number | null }>({ id: null, last: null });
  const [local, setLocal] = useState<number | null>(null);
  const shown = local ?? value;
  const fraction = sizeSliderFractionOf(shown, min, max);
  const at = fraction === null ? "0%" : `calc(9px + (100% - 18px) * ${fraction})`;
  const valueAt = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return shown;
    return sizeSliderValueAt((clientX - rect.left - 9) / Math.max(1, rect.width - 18), min, max, decimals);
  };
  const end = (event?: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current.id === null || (event && event.pointerId !== drag.current.id)) return;
    const { last } = drag.current;
    drag.current = { id: null, last: null };
    setLocal(null);
    if (last !== null) onRelease(last);
  };
  const stepBy = (direction: number) => {
    const base = Number.isFinite(value) ? value : min;
    const step = decimals > 0 && (direction > 0 ? base : base - 0.5) < 10 ? 0.5 : 1;
    const next = normalizeAnnotationSize(base + direction * step, min, max, decimals);
    onSlide(next);
    onRelease(next);
  };
  return (
    <div
      ref={ref}
      className="size-card__slider"
      role="slider"
      tabIndex={0}
      aria-label={`${label} slider`}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={shown}
      aria-valuetext={`${shown}${unit ? ` ${unit}` : ""}`}
      data-size-slider="true"
      onKeyDown={(event) => {
        const direction = ({ ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 } as Record<string, number>)[event.key];
        if (direction) {
          event.preventDefault();
          stepBy(direction);
        } else if (event.key === "Home" || event.key === "End") {
          event.preventDefault();
          const next = event.key === "Home" ? min : max;
          onSlide(next);
          onRelease(next);
        }
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        const next = valueAt(event.clientX);
        drag.current = { id: event.pointerId, last: next };
        setLocal(next);
        onSlide(next);
      }}
      onPointerMove={(event) => {
        if (drag.current.id !== event.pointerId) return;
        const next = valueAt(event.clientX);
        if (next === drag.current.last) return;
        drag.current.last = next;
        setLocal(next);
        onSlide(next);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <span className="size-card__track" style={{ "--size-slider-at": at } as CSSProperties}>
        <svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
          <path className="size-card__wedge" d="M0 5.3 L100 0 L100 12 L0 6.7 Z" />
        </svg>
        <svg className="size-card__wedge-fill" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 5.3 L100 0 L100 12 L0 6.7 Z" />
        </svg>
        {fraction !== null && <span className="size-card__thumb" style={{ left: at }} />}
      </span>
    </div>
  );
}

export type LineStyleOption = "solid" | "dashed" | "dotted" | "longDash" | "dashDot" | "cloud";

function LineSample({ style, width = 16 }: { style: LineStyleOption; width?: number }) {
  if (style === "cloud") {
    return (
      <svg width={width} height="8" viewBox="0 0 16 8" aria-hidden="true">
        <path d="M1 6.5 Q3 1 5 6.5 Q7 1 9 6.5 Q11 1 13 6.5 Q14 4 15 6.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  const dash =
    style === "dashed"
      ? "4 2.5"
      : style === "dotted"
        ? "0.01 3"
        : style === "longDash"
          ? "7 3.2"
          : style === "dashDot"
            ? "6 2.2 1 2.2"
            : undefined;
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
  longDash: "Long dash",
  dashDot: "Dash-dot",
  cloud: "Cloud",
};

/** Survey's line-style pill: Solid, Dashed, Dotted, Long dash, Dash-dot (and Cloud on shapes). */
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
    ? ["solid", "dashed", "dotted", "longDash", "dashDot", "cloud"]
    : ["solid", "dashed", "dotted", "longDash", "dashDot"];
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

export type OpacityPillKind = "opacity" | "border" | "fill";

const OPACITY_LABELS: Record<OpacityPillKind, string> = {
  opacity: "Opacity",
  border: "Border opacity",
  fill: "Fill opacity",
};

function percent(value: number): number {
  return Math.round(value * 100);
}

/** The pill's 12px mark: a half-filled circle, a hollow square or a filled one. */
function OpacityGlyph({ kind }: { kind: OpacityPillKind }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" data-opacity-glyph={kind}>
      {kind === "opacity" ? (
        <>
          <circle cx="6" cy="6" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M6 1.25 A4.75 4.75 0 0 0 6 10.75 Z" fill="currentColor" />
        </>
      ) : kind === "border" ? (
        <rect x="1.75" y="1.75" width="8.5" height="8.5" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      ) : (
        <rect x="1" y="1" width="10" height="10" rx="1.5" fill="currentColor" />
      )}
    </svg>
  );
}

export function OpacityPill({
  kind = "opacity",
  value,
  color,
  mixed = false,
  onPreview,
  onChange,
}: {
  kind?: OpacityPillKind;
  value: number;
  color: string;
  mixed?: boolean;
  onPreview?: (value: number | null) => void;
  onChange: (value: number) => void;
}) {
  const label = OPACITY_LABELS[kind];
  const min = kind === "fill" ? 0 : percent(MIN_STROKE_OPACITY);
  const current = percent(value);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const start = useRef({ value: current, mixed });
  const preview = useRef(onPreview);
  preview.current = onPreview;
  const shown = draft ?? current;

  const cancel = useCallback(() => {
    if (pointer.current === null) return;
    const id = pointer.current;
    pointer.current = null;
    if (sliderRef.current?.hasPointerCapture?.(id)) sliderRef.current.releasePointerCapture(id);
    setDraft(null);
    preview.current?.(null);
  }, []);
  const close = useCallback(() => {
    cancel();
    setOpen(false);
  }, [cancel]);

  useEffect(() => () => {
    if (pointer.current !== null) preview.current?.(null);
  }, []);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => sliderRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const commit = (next: number) => {
    if (next !== current || mixed) onChange(next / 100);
  };
  const at = (x: number, track: HTMLElement) => {
    const rect = track.getBoundingClientRect();
    return Math.max(min, Math.min(100, Math.round(min + (100 - min) * (x - rect.left) / (rect.width || 1))));
  };
  return (
    <>
      <ChromePill
        buttonRef={buttonRef}
        label={label}
        value={mixed && draft === null ? "Mixed" : `${shown}%`}
        preview={<OpacityGlyph kind={kind} />}
        width="var(--chrome-field-w-opacity)"
        testId={`markup-opacity-pill-${kind}`}
        popup="dialog"
        open={open}
        onToggle={() => open ? close() : setOpen(true)}
      />
      {open ? (
        <>
          <DismissBarrier active insideRefs={[dialogRef, buttonRef]} onDismiss={(event) => {
            close();
            if (event instanceof KeyboardEvent && event.key === "Escape") buttonRef.current?.focus();
          }} />
          <AnchoredLayer anchorRef={buttonRef}>
            {(side) => (
              <div ref={dialogRef} role="dialog" aria-label={label} className="chrome-menu chrome-opacity-dialog" data-side={side}
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return;
                  event.preventDefault();
                  event.stopPropagation();
                  close();
                  buttonRef.current?.focus();
                }}>
                <div className="chrome-opacity-dialog__heading">
                  <span>{label}</span>
                  <span>{shown}%</span>
                </div>
                <div
                  ref={sliderRef}
                  className="chrome-opacity-slider"
                  role="slider"
                  tabIndex={0}
                  aria-label={label}
                  aria-valuemin={Math.min(min, current)}
                  aria-valuemax={100}
                  aria-valuenow={shown}
                  aria-valuetext={`${shown}%`}
                  style={{ "--opacity-progress": `${100 * (Math.max(min, shown) - min) / (100 - min)}%`, "--opacity-ink": color } as CSSProperties}
                  onPointerDown={(event) => {
                    if (event.button !== 0 || pointer.current !== null) return;
                    event.preventDefault();
                    event.currentTarget.focus();
                    pointer.current = event.pointerId;
                    start.current = { value: current, mixed };
                    event.currentTarget.setPointerCapture?.(event.pointerId);
                    const next = at(event.clientX, event.currentTarget);
                    setDraft(next);
                    onPreview?.(next / 100);
                  }}
                  onPointerMove={(event) => {
                    if (event.pointerId !== pointer.current) return;
                    const next = at(event.clientX, event.currentTarget);
                    setDraft(next);
                    onPreview?.(next / 100);
                  }}
                  onPointerUp={(event) => {
                    if (event.pointerId !== pointer.current) return;
                    const next = at(event.clientX, event.currentTarget);
                    if (next !== start.current.value || start.current.mixed) onChange(next / 100);
                    cancel();
                  }}
                  onPointerCancel={cancel}
                  onLostPointerCapture={cancel}
                  onKeyDown={(event) => {
                    const step = event.shiftKey ? 10 : 1;
                    const values: Partial<Record<string, number>> = {
                      ArrowLeft: shown - step, ArrowDown: shown - step,
                      ArrowRight: shown + step, ArrowUp: shown + step, Home: min, End: 100,
                    };
                    const next = values[event.key];
                    if (next === undefined) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (pointer.current === null) commit(Math.max(min, Math.min(100, next)));
                  }}
                >
                  <span className="chrome-opacity-slider__track" />
                </div>
              </div>
            )}
          </AnchoredLayer>
        </>
      ) : null}
    </>
  );
}

export type ColourChange = { color?: string; opacity?: number; fillColor?: string; fillOpacity?: number };

/**
 * Survey's colour cluster. A one-colour tool (pen, highlighter, line, arrow)
 * shows three quick discs and the rainbow disc; a tool with a border and a
 * fill (shapes, text box, callout) shows one swatch. Either opens Survey's
 * picker under it.
 */
function previewDashArray(lineStyle?: string): string | undefined {
  if (lineStyle === "dashed") return "8 5";
  if (lineStyle === "dotted") return "2 5";
  if (lineStyle === "longDash") return "16 7";
  if (lineStyle === "dashDot") return "13 5 2.5 5";
  return undefined;
}

function ColourPreviewCard({
  tool,
  color,
  opacity,
  fillColor,
  fillOpacity,
  hasFill,
  lineStyle,
}: {
  tool: string;
  color: string;
  opacity: number;
  fillColor?: string;
  fillOpacity?: number;
  hasFill: boolean;
  lineStyle?: string;
}) {
  const strokeOpacity = Math.min(1, Math.max(0, opacity));
  const hasVisibleFill = Boolean(hasFill && fillColor && fillColor !== "none" && (fillOpacity ?? 1) > 0);
  const fillVal = hasVisibleFill ? fillColor! : "none";
  const fillAlpha = hasVisibleFill ? Math.min(1, Math.max(0, fillOpacity ?? 1)) : 0;
  const dash = previewDashArray(lineStyle);
  const normalized = tool.toLowerCase();
  const isText = normalized === "text" || normalized === "callout";
  const isLine = normalized === "line" || normalized === "arrow" || normalized === "measure-length";
  const isPolyline = normalized === "polyline" || normalized === "measure-perimeter";
  const isShape =
    hasFill ||
    normalized === "rect" ||
    normalized === "rectangle" ||
    normalized === "ellipse" ||
    normalized === "circle" ||
    normalized === "polygon" ||
    normalized === "cloud" ||
    normalized === "measure-area";

  const previewKind = isText ? "text" : isShape ? "shape" : isLine ? "line" : isPolyline ? "polyline" : "stroke";

  return (
    <div className="tool-style-preview" data-tool-style-preview={previewKind} aria-hidden="true">
      <div className="tool-style-preview__paper">
        {isText ? (
          <span
            style={{
              color,
              opacity: strokeOpacity,
              backgroundColor: hasVisibleFill ? fillColor : "transparent",
              padding: "2px 8px",
              borderRadius: 3,
              fontSize: 13,
              fontWeight: 600,
              border: normalized === "callout" ? `1.5px solid ${color}` : undefined,
            }}
          >
            Sample text
          </span>
        ) : (
          <svg viewBox="0 0 320 48" preserveAspectRatio="xMidYMid meet">
            {isShape ? (
              normalized === "ellipse" || normalized === "circle" ? (
                <ellipse
                  cx="160"
                  cy="24"
                  rx="62"
                  ry="15"
                  fill={fillVal}
                  fillOpacity={fillAlpha}
                  stroke={color}
                  strokeOpacity={strokeOpacity}
                  strokeWidth="3"
                  strokeDasharray={dash}
                />
              ) : normalized === "polygon" || normalized === "measure-area" ? (
                <path
                  d="M118 38 L106 18 L150 8 L210 14 L206 38 Z"
                  fill={fillVal}
                  fillOpacity={fillAlpha}
                  stroke={color}
                  strokeOpacity={strokeOpacity}
                  strokeWidth="3"
                  strokeLinejoin="round"
                  strokeDasharray={dash}
                />
              ) : (
                <rect
                  x="98"
                  y="9"
                  width="124"
                  height="30"
                  rx="1"
                  fill={fillVal}
                  fillOpacity={fillAlpha}
                  stroke={color}
                  strokeOpacity={strokeOpacity}
                  strokeWidth="3"
                  strokeLinejoin="round"
                  strokeDasharray={dash}
                />
              )
            ) : isLine ? (
              <>
                <path
                  d="M44 24 H272"
                  fill="none"
                  stroke={color}
                  strokeOpacity={strokeOpacity}
                  strokeWidth="3"
                  strokeDasharray={dash}
                />
                {normalized === "arrow" ? (
                  <path d="M279 24 L268 18 L268 30 Z" fill={color} fillOpacity={strokeOpacity} />
                ) : null}
              </>
            ) : isPolyline ? (
              <path
                d="M44 34 L104 12 L164 34 L224 12 L276 30"
                fill="none"
                stroke={color}
                strokeOpacity={strokeOpacity}
                strokeWidth="3"
                strokeLinejoin="round"
                strokeDasharray={dash}
              />
            ) : (
              <path
                d="M40 30 C 86 4, 118 44, 160 24 S 238 6, 280 22"
                fill="none"
                stroke={color}
                strokeOpacity={strokeOpacity}
                strokeWidth={normalized === "highlighter" ? "10" : "3.5"}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={dash}
              />
            )}
          </svg>
        )}
      </div>
    </div>
  );
}

/** What a pick in the picker changes: the fill on the Fill tab (see-through
 * with no fill yet means none), else the border, never below its floor. */
export function pickedColourChange(
  onFillTab: boolean,
  filled: boolean,
  hex: string,
  alpha: number,
  minOpacity?: number,
): ColourChange {
  if (onFillTab) {
    return alpha <= 0 && !filled ? { fillColor: "none" } : { fillColor: hex, fillOpacity: alpha };
  }
  // The see-through cell would hide the mark; a border keeps a floor.
  return { color: hex, opacity: Math.max(minOpacity ?? MIN_STROKE_OPACITY, alpha) };
}

/**
 * The colour picker laid in a phone sheet rather than over a swatch, as
 * Survey's phone colour sheet (boards 17/18): it fills the sheet's width,
 * shows Fill and Border tabs for a shape that can be filled, and has no
 * tap-outside barrier of its own (the sheet closes itself).
 */
export function SheetColourPicker({
  color,
  opacity,
  fillColor,
  fillOpacity,
  hasFill = false,
  minOpacity,
  onChange,
}: {
  color: string;
  opacity: number;
  fillColor?: string;
  fillOpacity?: number;
  hasFill?: boolean;
  minOpacity?: number;
  onChange: (change: ColourChange) => void;
}) {
  const [tab, setTab] = useState<"fill" | "border">(() => (hasFill ? "fill" : "border"));
  const filled = Boolean(fillColor && fillColor !== "none");
  const onFillTab = hasFill && tab === "fill";
  return (
    <CompactColorPicker
      platform="phone"
      color={onFillTab ? (filled ? fillColor! : "#ffffff") : color}
      opacity={onFillTab ? (filled ? fillOpacity ?? 1 : 0) : opacity}
      minOpacity={onFillTab ? 0 : minOpacity ?? MIN_STROKE_OPACITY}
      firstPreset="transparent"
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
      onChange={(hex: string, alpha: number) => onChange(pickedColourChange(onFillTab, filled, hex, alpha, minOpacity))}
    />
  );
}

/**
 * The shared colour picker as a phone bottom sheet (Survey's
 * MobileColorPickerSurface, boards 17 and 18): the handle, the title and a
 * gold Done, then the one shared picker edge to edge. It slides up like every
 * other phone sheet and closes on Done, a tap outside, a swipe or Back.
 */
export function ColourPickerSheet({
  open,
  onClose,
  title = "Color",
  testId,
  ...picker
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  testId?: string;
} & Parameters<typeof SheetColourPicker>[0]) {
  return (
    <PhoneSheet
      open={open}
      onClose={onClose}
      label={`${title} picker`}
      head={
        <div className="phone-tool-sheet__header phone-tool-sheet__header--done">
          <strong>{title}</strong>
          <button type="button" className="phone-tool-sheet__done" aria-label="Done" onClick={onClose}>
            Done
          </button>
        </div>
      }
      testId={testId}
    >
      <SheetColourPicker {...picker} />
    </PhoneSheet>
  );
}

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
  lineStyle,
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
  lineStyle?: string;
  onChange: (change: ColourChange) => void;
}) {
  const [open, setOpen] = useState(false);
  // The picker slides in from its swatch and back on the menu times.
  const [pickerShown, pickerLeaving] = useExitPresence(open);
  const [tab, setTab] = useState<"fill" | "border">(() => (hasFill ? "fill" : "border"));
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const filled = Boolean(fillColor && fillColor !== "none");
  const onFillTab = hasFill && tab === "fill";
  const { colours, names } = quickColoursForTool(tool, true);

  const pickerColour = onFillTab ? (filled ? fillColor! : "#ffffff") : color;
  const pickerOpacity = onFillTab ? (filled ? fillOpacity ?? 1 : 0) : opacity;

  const apply = (hex: string, alpha: number) => onChange(pickedColourChange(onFillTab, filled, hex, alpha, minOpacity));
  // A phone opens the picker as a bottom sheet, as Survey's strip does.
  const phone = usePhoneWidth();

  return (
    <span ref={anchorRef} className="inline-flex items-center" data-survey-part="" data-markup-colour="">
      {swatch ? (
        <QuickPaintSwatch
          ring={color}
          center={hasFill ? (filled ? fillColor : "transparent") : color}
          label={hasFill ? "Border and fill colors" : "Color"}
          onOpen={() => {
            setTab(hasFill ? "fill" : "border");
            setOpen((next) => !next);
          }}
        />
      ) : (
        <QuickColourDots
          value={color}
          colours={colours}
          names={names}
          onPick={(hex: string) => onChange({ color: hex, opacity: Math.max(opacity, minOpacity ?? MIN_STROKE_OPACITY) })}
          onOpenPicker={() => {
            setTab(hasFill ? "fill" : "border");
            setOpen((next) => !next);
          }}
        />
      )}
      {phone && typeof document !== "undefined"
        ? createPortal(
            <ColourPickerSheet
              open={open}
              onClose={() => setOpen(false)}
              title={hasFill ? "Fill and border" : "Color"}
              testId="colour-picker-sheet"
              color={color}
              opacity={opacity}
              fillColor={hasFill ? fillColor ?? "none" : undefined}
              fillOpacity={hasFill ? fillOpacity : undefined}
              hasFill={hasFill}
              minOpacity={minOpacity}
              onChange={onChange}
            />,
            document.body,
          )
        : null}
      {pickerShown && !phone ? (
        <AnchoredLayer
          anchorRef={anchorRef}
          align="center"
          gap={10}
          dataAttrs={{
            "data-annotation-color-picker": "",
            "data-menu-motion": "",
            ...(pickerLeaving ? { "data-leaving": "", "aria-hidden": "true" } : null),
          }}
        >
          {() => (
            <>
              <ColourPreviewCard
                tool={tool}
                color={color}
                opacity={opacity}
                fillColor={fillColor}
                fillOpacity={fillOpacity}
                hasFill={hasFill}
                lineStyle={lineStyle}
              />
              <CompactColorPicker
                color={pickerColour}
                opacity={pickerOpacity}
                showOpacity={showOpacity}
                minOpacity={onFillTab ? 0 : minOpacity ?? MIN_STROKE_OPACITY}
                firstPreset={onFillTab ? "transparent" : firstPreset ?? "transparent"}
                dismissInsideSelector="[data-markup-colour], [data-annotation-color-picker]"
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
            </>
          )}
        </AnchoredLayer>
      ) : null}
    </span>
  );
}

/** Survey's names for all ten line endings (plus imported Open triangle). */
export const ENDING_NAMES: Record<ArrowheadStyle, string> = {
  none: "None",
  slash: "Slash",
  square: "Square",
  vShape: "Open arrow",
  rOpenArrow: "Reverse open arrow",
  openCircle: "Circle",
  solidTriangle: "Closed arrow",
  rClosedArrow: "Reverse closed arrow",
  diamond: "Diamond",
  horizontalLine: "Butt",
  openTriangle: "Open triangle",
};
/** Survey's exact 10-ending grid order (LINE_ENDING_GRID_ORDER, two rows of five). */
export const ENDING_GRID: readonly ArrowheadStyle[] = [
  "none",
  "slash",
  "square",
  "vShape",
  "rOpenArrow",
  "openCircle",
  "solidTriangle",
  "rClosedArrow",
  "diamond",
  "horizontalLine",
];
const ENDING_QUICK_FIXED = ENDING_GRID.slice(0, 4);

/** How far a head reaches past its tip and back over its line, in head sizes. */
const HEAD_REACH: Partial<Record<ArrowheadStyle, [forward: number, back: number]>> = {
  square: [0.5, 0.5],
  openCircle: [0.5, 0.5],
  diamond: [0.5, 0.5],
  solidTriangle: [2 / 3, 1 / 3],
  openTriangle: [2 / 3, 1 / 3],
  rClosedArrow: [0, 0.6],
};

/**
 * A short line with its two heads, as Survey's Ends pill and tiles draw it:
 * each head sits inside the box and the line stops at a closed head's back.
 */
export function LineEndsSample({
  start = "none",
  end = "none",
  width = 32,
  height = 20,
  strokeWidth = 1.4,
}: {
  start?: ArrowheadStyle;
  end?: ArrowheadStyle;
  width?: number;
  height?: number;
  strokeWidth?: number;
}) {
  const y = height / 2;
  const pad = 2;
  // arrowheadParts sizes heads for the page; draw them at half the box.
  const scale = (height * 0.5) / Math.max(8, strokeWidth * 3);
  const size = height * 0.5;
  const place = (style: ArrowheadStyle, edge: number, inward: 1 | -1) => {
    const [forward, back] = HEAD_REACH[style] ?? [0, 0];
    const tip = edge + inward * forward * size;
    return { tip, lineEnd: style === "none" ? edge : tip + inward * back * size };
  };
  const left = place(start, pad, 1);
  const right = place(end, width - pad, -1);
  const head = (style: ArrowheadStyle, tipX: number, fromX: number, key: string) => {
    const tip = { x: tipX, y };
    return arrowheadParts(style, tip, { x: fromX, y }, strokeWidth).map((part, index) =>
      part.type === "circle" ? (
        <circle key={`${key}${index}`} cx={tip.x} cy={tip.y} r={part.r * scale} fill="none" stroke="currentColor" strokeWidth={strokeWidth} />
      ) : (
        <path
          key={`${key}${index}`}
          d={`M ${part.points.map((p) => `${tip.x + (p.x - tip.x) * scale} ${tip.y + (p.y - tip.y) * scale}`).join(" L ")}${part.closed ? " Z" : ""}`}
          fill={part.filled ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinejoin="miter"
          strokeLinecap="butt"
        />
      ),
    );
  };
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
      <line x1={left.lineEnd} y1={y} x2={right.lineEnd} y2={y} stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="butt" />
      {head(start, left.tip, width, "s")}
      {head(end, right.tip, 0, "e")}
    </svg>
  );
}

/**
 * Survey's Ends pill: the line with both heads and the word "Ends". It opens
 * Survey's Endings card: a Start / End switch, five quick heads and a chevron
 * for all of them.
 */
export function EndsPill({
  start,
  end,
  onChange,
}: {
  start: ArrowheadStyle;
  end: ArrowheadStyle;
  onChange: (side: "start" | "end", style: ArrowheadStyle) => void;
}) {
  return (
    <PillMenu
      label="Endings"
      value="Ends"
      preview={<LineEndsSample start={start} end={end} width={22} height={14} strokeWidth={1} />}
      width="var(--chrome-field-w-arrowhead)"
      menuWidth="auto"
      testId="markup-ends-pill"
    >
      {() => <EndingsCard start={start} end={end} onChange={onChange} />}
    </PillMenu>
  );
}

function EndingsCard({
  start,
  end,
  onChange,
}: {
  start: ArrowheadStyle;
  end: ArrowheadStyle;
  onChange: (side: "start" | "end", style: ArrowheadStyle) => void;
}) {
  const [side, setSide] = useState<"start" | "end">("end");
  const [expanded, setExpanded] = useState(false);
  const current = side === "start" ? start : end;
  // The fifth quick tile is the current pick when it isn't one of the four
  // fixed ones; otherwise the next head in the grid (Survey).
  const fifth = ENDING_QUICK_FIXED.includes(current) ? ENDING_GRID[4]! : current;
  const tile = (style: ArrowheadStyle, key: string) => (
    <button
      key={key}
      type="button"
      className={`endings__tile${style === current ? " is-current" : ""}`}
      aria-label={ENDING_NAMES[style]}
      aria-pressed={style === current}
      data-tip={ENDING_NAMES[style]}
      data-tip-side="below"
      onClick={() => onChange(side, style)}
    >
      <LineEndsSample {...(side === "start" ? { start: style } : { end: style })} />
    </button>
  );
  return (
    <div className="endings" data-endings="true">
      <div className="endings__head">
        <span className="endings__title">Endings</span>
        <div className="endings__switch" role="group" aria-label="Which end">
          {(["start", "end"] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={`endings__side${side === value ? " is-current" : ""}`}
              aria-pressed={side === value}
              onClick={() => setSide(value)}
            >
              {value === "start" ? "Start" : "End"}
            </button>
          ))}
        </div>
      </div>
      <div className="endings__row" role="group" aria-label={side === "start" ? "Start ending" : "End ending"}>
        {[...ENDING_QUICK_FIXED, fifth].map((style) => tile(style, `q-${style}`))}
        <button
          type="button"
          className={`endings__more${expanded ? " is-open" : ""}`}
          aria-label={expanded ? "Fewer endings" : "All endings"}
          aria-expanded={expanded}
          data-tip={expanded ? "Fewer endings" : "All endings"}
          data-tip-side="below"
          onClick={() => setExpanded((open) => !open)}
        >
          <PillChevron />
        </button>
      </div>
      {expanded ? (
        <div className="endings__grid" role="group" aria-label="All endings">
          {ENDING_GRID.map((style) => tile(style, `g-${style}`))}
        </div>
      ) : null}
    </div>
  );
}

/** Single-end arrowhead picker for callout leaders using Survey's 10-ending grid. */
export function CalloutHeadPill({
  value = "solidTriangle",
  onChange,
}: {
  value?: ArrowheadStyle;
  onChange: (style: ArrowheadStyle) => void;
}) {
  const current = value ?? "solidTriangle";
  return (
    <PillMenu
      label="Arrowhead"
      value="Ends"
      preview={<LineEndsSample end={current} width={22} height={14} strokeWidth={1.3} />}
      width="var(--chrome-field-w-arrowhead)"
      menuWidth="auto"
      testId="callout-arrowhead-pill"
    >
      {(close) => (
        <div className="endings" data-endings="true">
          <div className="endings__head">
            <span className="endings__title">Arrowhead</span>
          </div>
          <div className="endings__grid" role="group" aria-label="Callout arrowhead">
            {ENDING_GRID.map((style) => (
              <button
                key={style}
                type="button"
                className={`endings__tile${style === current ? " is-current" : ""}`}
                aria-label={ENDING_NAMES[style]}
                aria-pressed={style === current}
                data-tip={ENDING_NAMES[style]}
                data-tip-side="below"
                onClick={() => {
                  onChange(style);
                  close();
                }}
              >
                <LineEndsSample end={style} />
              </button>
            ))}
          </div>
        </div>
      )}
    </PillMenu>
  );
}

export { DismissBarrier };
export { PT_PER_PAGE_PX, pagePxToPt, ptToPagePx } from "./markup-units";
