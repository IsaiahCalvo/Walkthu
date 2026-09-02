"use client";

import { useEffect, useRef, useState } from "react";
import type { StrokeKind } from "./stroke-layer/stroke-layer-model";
import {
  ERASER_MAX_RADIUS_PX,
  ERASER_MIN_RADIUS_PX,
  getStrokeStyleStore,
  useStrokeStyles,
  type StrokeToolStyle,
} from "./stroke-layer/stroke-style-store";
import { isShapeTool, type ShapeToolId } from "./stroke-layer/shape-geometry";
import type { ToolId } from "./viewer-toolbar";

type AnnotationToolDockProps = {
  activeTool: Extract<ToolId, "pen" | "highlighter" | "eraser"> | ShapeToolId;
  placement?: "floating" | "command-bar";
};

const COLOR_PRESETS = [
  "#000000",
  "#ffffff",
  "#ef4444",
  "#f97316",
  "#fde047",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#64748b",
  "#a16207",
];

const WIDTH_PRESETS: Record<StrokeKind, number[]> = {
  pen: [1, 2, 3, 4, 6, 8],
  highlighter: [6, 8, 12, 16, 20, 24],
};

function isHexColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

function ToolMark({
  tool,
  color,
}: {
  tool: AnnotationToolDockProps["activeTool"];
  color?: string;
}) {
  if (tool === "eraser") {
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4">
        <path
          d="m5 13 6.8-8a2 2 0 0 1 2.8-.2l1 .9a2 2 0 0 1 .2 2.8L9 16.5H5.7L4 15a1.5 1.5 0 0 1-.1-2.1Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="m8.2 9.2 4.6 4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
      </svg>
    );
  }
  return (
    <span
      className="flex h-4 w-5 items-center justify-center"
      aria-hidden="true"
    >
      <span
        className="block w-5 rounded-full"
        style={{
          height: tool === "pen" ? 2 : 6,
          background: color,
          opacity: tool === "highlighter" ? 0.65 : 1,
        }}
      />
    </span>
  );
}

function ColorControl({
  color,
  opacity,
  onChange,
  placement,
}: {
  color: string;
  opacity: number;
  onChange: (color: string) => void;
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(color);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function commitDraft() {
    if (isHexColor(draft)) onChange(draft.toLowerCase());
    else setDraft(color);
  }

  return (
    <div ref={rootRef} className="relative flex">
      <button
        type="button"
        aria-label="Stroke color"
        aria-expanded={open}
        onClick={() => {
          if (!open) setDraft(color);
          setOpen((value) => !value);
        }}
        className="flex h-9 items-center gap-2 rounded-sm px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"
      >
        <span
          className="h-5 w-5 rounded-full border border-[var(--border-2)] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
          style={{ background: color, opacity }}
        />
        <span>Color</span>
        <span
          aria-hidden="true"
          className="text-[9px] text-[var(--text-muted)]"
        >
          ⌄
        </span>
      </button>
      {open ? (
        <div className={`absolute left-1/2 z-50 w-[214px] -translate-x-1/2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-3 shadow-[0_12px_30px_rgba(0,0,0,0.55)] ${placement === "command-bar" ? "top-full mt-2" : "bottom-full mb-2"}`}>
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Stroke color
          </div>
          <div
            className="grid grid-cols-6 gap-1.5"
            role="listbox"
            aria-label="Stroke color presets"
          >
            {COLOR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                role="option"
                aria-selected={color.toLowerCase() === preset}
                aria-label={preset}
                onClick={() => {
                  setDraft(preset);
                  onChange(preset);
                }}
                className="h-6 w-6 rounded-full border border-black/30 outline-none ring-[var(--accent)] focus-visible:ring-2 aria-selected:ring-2"
                style={{ background: preset }}
              />
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 border-t border-[var(--border-1)] pt-3">
            <label
              className="relative h-7 w-7 shrink-0 overflow-hidden rounded-sm border border-[var(--border-2)]"
              title="Pick any color"
            >
              <span
                className="absolute inset-0"
                style={{ background: color }}
              />
              <input
                type="color"
                value={color}
                aria-label="Pick any stroke color"
                onChange={(event) => {
                  setDraft(event.target.value);
                  onChange(event.target.value);
                }}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
            <input
              type="text"
              value={draft}
              aria-label="Stroke color hex value"
              maxLength={7}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commitDraft}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
              className="h-7 min-w-0 flex-1 rounded-sm border border-[var(--border-1)] bg-[var(--bg-chrome)] px-2 font-mono text-[11px] uppercase text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function WidthControl({
  tool,
  value,
  onChange,
  placement,
}: {
  tool: StrokeKind;
  value: number;
  onChange: (widthPx: number) => void;
  placement: NonNullable<AnnotationToolDockProps["placement"]>;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <div ref={rootRef} className="relative flex">
      <button
        type="button"
        aria-label="Stroke width"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 items-center gap-2 rounded-sm px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"
      >
        <span className="flex h-5 w-6 items-center justify-center">
          <span
            className="block w-5 rounded-full bg-current"
            style={{ height: Math.min(6, Math.max(1, value / 2)) }}
          />
        </span>
        <span className="tabular-nums">{value}px</span>
        <span
          aria-hidden="true"
          className="text-[9px] text-[var(--text-muted)]"
        >
          ⌄
        </span>
      </button>
      {open ? (
        <div className={`absolute left-1/2 z-50 w-[150px] -translate-x-1/2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-2 shadow-[0_12px_30px_rgba(0,0,0,0.55)] ${placement === "command-bar" ? "top-full mt-2" : "bottom-full mb-2"}`}>
          <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Width
          </div>
          <div role="listbox" aria-label="Stroke width presets">
            {WIDTH_PRESETS[tool].map((preset) => (
              <button
                key={preset}
                type="button"
                role="option"
                aria-selected={value === preset}
                onClick={() => {
                  onChange(preset);
                  setOpen(false);
                }}
                className="flex h-7 w-full items-center gap-3 rounded-sm px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)] aria-selected:bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] aria-selected:text-[var(--text-primary)]"
              >
                <span className="flex h-4 flex-1 items-center">
                  <span
                    className="block w-full rounded-full bg-current"
                    style={{ height: Math.min(6, Math.max(1, preset / 3)) }}
                  />
                </span>
                <span className="w-6 text-right tabular-nums">{preset}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AnnotationToolDock({
  activeTool,
  placement = "floating",
}: AnnotationToolDockProps) {
  const styles = useStrokeStyles();
  const store = getStrokeStyleStore();

  if (activeTool === "eraser") {
    const radius = Math.round(styles.eraser.radiusPx);
    return (
      <div
        data-testid="annotation-tool-dock"
        className={placement === "command-bar"
          ? "flex min-w-max items-center"
          : "absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-1.5 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.55)]"}
        style={{ maxWidth: "calc(100% - 28px)" }}
      >
        {placement === "floating" ? (
          <>
            <div className="flex h-9 items-center gap-2 px-2 text-[11px] font-semibold text-[var(--text-primary)]">
              <ToolMark tool="eraser" />
              Eraser
            </div>
            <span className="h-5 w-px bg-[var(--border-1)]" />
          </>
        ) : null}
        <div className="flex items-center gap-1 px-1">
          {(["partial", "entire"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-label={`${mode === "partial" ? "Partial" : "Whole"} erase mode`}
              aria-pressed={styles.eraser.mode === mode}
              onClick={() => store.setEraserSettings({ mode })}
              className="h-7 rounded-sm px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)] aria-pressed:bg-[var(--bg-elev-1)] aria-pressed:text-[var(--accent)]"
            >
              {mode === "partial" ? "Partial" : "Whole"}
            </button>
          ))}
        </div>
        <span className="h-5 w-px bg-[var(--border-1)]" />
        <label className="flex h-9 items-center gap-2 px-2 text-[11px] text-[var(--text-secondary)]">
          <span className="hidden sm:inline">Size</span>
          <input
            type="range"
            min={ERASER_MIN_RADIUS_PX}
            max={ERASER_MAX_RADIUS_PX}
            value={radius}
            aria-label="Eraser size"
            onInput={(event) =>
              store.setEraserSettings({ radiusPx: Number(event.currentTarget.value) })
            }
            className="h-1 w-20 cursor-pointer accent-[var(--accent)]"
          />
          <span className="w-9 text-right tabular-nums">{radius}px</span>
        </label>
      </div>
    );
  }

  const strokeTool: StrokeKind = activeTool === "highlighter" ? "highlighter" : "pen";
  const style = styles[strokeTool];
  const label = isShapeTool(activeTool)
    ? ({
        "shape-line": "Line",
        "shape-arrow": "Arrow",
        "shape-rect": "Rectangle",
        "shape-ellipse": "Ellipse",
      } satisfies Record<ShapeToolId, string>)[activeTool]
    : activeTool === "pen"
      ? "Pen"
      : "Highlighter";
  const opacityPercent = Math.round(style.opacity * 100);

  function changeStyle(patch: Partial<StrokeToolStyle>) {
    if (strokeTool === "pen") store.setPenStyle(patch);
    else store.setHighlighterStyle(patch);
  }

  function updateOpacity(value: string) {
    if (value.trim() === "") return;
    const next = Number(value);
    if (!Number.isFinite(next)) return;
    changeStyle({
      opacity: Math.min(100, Math.max(10, next)) / 100,
    });
  }

  return (
    <div
      data-testid="annotation-tool-dock"
      className={placement === "command-bar"
        ? "flex min-w-max items-center"
        : "absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-1.5 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.55)]"}
      style={{ maxWidth: "calc(100% - 28px)" }}
    >
      {placement === "floating" ? (
        <>
          <div className="flex h-9 items-center gap-2 px-2 text-[11px] font-semibold text-[var(--text-primary)]">
            <ToolMark tool={strokeTool} color={style.color} />
            {label}
          </div>
          <span className="h-5 w-px bg-[var(--border-1)]" />
        </>
      ) : null}
      <ColorControl
        color={style.color}
        opacity={style.opacity}
        onChange={(color) => changeStyle({ color })}
        placement={placement}
      />
      <span className="h-5 w-px bg-[var(--border-1)]" />
      <WidthControl
        tool={strokeTool}
        value={style.widthPx}
        onChange={(widthPx) => changeStyle({ widthPx })}
        placement={placement}
      />
      <span className="h-5 w-px bg-[var(--border-1)]" />
      <div className="flex h-9 items-center gap-2 px-2 text-[11px] text-[var(--text-secondary)]">
        <span className="hidden sm:inline">Opacity</span>
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={opacityPercent}
          aria-label="Stroke opacity"
          onInput={(event) => updateOpacity(event.currentTarget.value)}
          className="h-1 w-16 cursor-pointer accent-[var(--accent)] sm:w-20"
        />
        <span className="relative">
          <input
            type="number"
            min={10}
            max={100}
            step={5}
            value={opacityPercent}
            aria-label="Stroke opacity value"
            onChange={(event) => updateOpacity(event.currentTarget.value)}
            className="h-7 w-12 appearance-none rounded-sm border border-[var(--border-1)] bg-[var(--bg-chrome)] pl-1.5 pr-4 text-right text-[11px] tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent)] sm:w-14 sm:pl-2 sm:pr-5 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-[10px] text-[var(--text-muted)]">
            %
          </span>
        </span>
      </div>
    </div>
  );
}
