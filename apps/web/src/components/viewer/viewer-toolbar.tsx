"use client";

import { useEffect, useState } from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
  type WalkthroughStrokeSelectionStyle,
} from "@/lib/walkthrough-events";
import { useViewerActiveState } from "./viewer-active-state";
import {
  ERASER_MAX_RADIUS_PX,
  ERASER_MIN_RADIUS_PX,
  HIGHLIGHTER_COLOR_PRESETS,
  HIGHLIGHTER_WIDTH_PRESETS,
  PEN_COLOR_PRESETS,
  PEN_WIDTH_PRESETS,
  getStrokeStyleStore,
  useStrokeStyles,
  type EraserMode,
} from "./stroke-layer/stroke-style-store";
import { useIsReadonly } from "./viewer-mode";

export type ToolId =
  "select" | "pan" | "place-node" | "pen" | "highlighter" | "eraser";

export const VIEWER_TOOLS: Array<{
  id: ToolId;
  icon:
    | "select-option-1"
    | "pan-option-2"
    | "record-node"
    | "survey-pen"
    | "survey-highlighter"
    | "survey-eraser-ccw";
  label: string;
  ariaLabel: string;
}> = [
  {
    id: "select",
    icon: "select-option-1",
    label: "Select",
    ariaLabel: "Select tool",
  },
  { id: "pan", icon: "pan-option-2", label: "Pan", ariaLabel: "Pan tool" },
  {
    id: "place-node",
    icon: "record-node",
    label: "Node",
    ariaLabel: "Node tool",
  },
  { id: "pen", icon: "survey-pen", label: "Pen", ariaLabel: "Pen tool" },
  {
    id: "highlighter",
    icon: "survey-highlighter",
    label: "Highlighter",
    ariaLabel: "Highlighter tool",
  },
  {
    id: "eraser",
    icon: "survey-eraser-ccw",
    label: "Eraser",
    ariaLabel: "Eraser tool",
  },
];

type Props = {
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
};

type IconName = (typeof VIEWER_TOOLS)[number]["icon"];

function lineAttrs() {
  return {
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 1.8,
  };
}

function MaskedToolIcon({
  src,
  className = "h-5 w-5",
}: {
  src: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`block bg-current ${className}`}
      style={{
        mask: `url('${src}') center / contain no-repeat`,
        maskMode: "alpha",
        WebkitMask: `url('${src}') center / contain no-repeat`,
      }}
    />
  );
}

function ViewerToolIcon({ icon }: { icon: IconName }) {
  const stroke = lineAttrs();

  switch (icon) {
    case "select-option-1":
      return (
        <MaskedToolIcon
          src="/toolbar-select.svg"
          className="h-[22px] w-[22px]"
        />
      );
    case "pan-option-2":
      return (
        <MaskedToolIcon src="/toolbar-pan.svg" className="h-[22px] w-[22px]" />
      );
    case "record-node":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <circle
            cx="12"
            cy="12"
            r="7.2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <circle cx="12" cy="12" r="3.4" fill="currentColor" />
        </svg>
      );
    case "survey-pen":
      return (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="h-5 w-5"
          style={{
            transform:
              "matrix(1, 0, 0, 1, 0, -0.298866) rotate(630deg) scaleY(-1)",
          }}
        >
          <path
            d="M.75,17.5A.751.751,0,0,1,0,16.75V12.569a.755.755,0,0,1,.22-.53L11.461.8a2.72,2.72,0,0,1,3.848,0L16.7,2.191a2.72,2.72,0,0,1,0,3.848L5.462,17.28a.747.747,0,0,1-.531.22ZM1.5,12.879V16h3.12l7.91-7.91L9.41,4.97ZM13.591,7.03l2.051-2.051a1.223,1.223,0,0,0,0-1.727L14.249,1.858a1.222,1.222,0,0,0-1.727,0L10.47,3.91Z"
            fill="currentColor"
            transform="translate(3.25 3.25)"
          />
        </svg>
      );
    case "survey-highlighter":
      return <MaskedToolIcon src="/highlighter-icon.svg" />;
    case "survey-eraser-ccw":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <g transform="rotate(-90 12 12)">
            <g transform="rotate(-45 12 12)">
              <rect x="7" y="4" width="10" height="16" rx="2" {...stroke} />
              <line x1="7" y1="10" x2="17" y2="10" {...stroke} />
            </g>
          </g>
        </svg>
      );
  }
}

// SHARE-01 — Tools available in readonly share-link view. Owner-only mutation
// tools (place-node, pen, highlighter, eraser) are hidden.
// Diagnostic seam `[share:readonly-mutation-blocked]` covers the unlikely case
// of a programmatic dispatch slipping through.
const READONLY_VISIBLE_TOOLS: ReadonlySet<ToolId> = new Set(["select", "pan"]);

export function ViewerToolbar({ activeTool, onToolChange }: Props) {
  const isReadonly = useIsReadonly();
  const activeViewer = useViewerActiveState();
  const selectedStrokeStyle = useSelectedStrokeStyle(
    activeViewer.walkthroughId,
    activeViewer.isActive,
  );
  const visibleTools = isReadonly
    ? VIEWER_TOOLS.filter((t) => READONLY_VISIBLE_TOOLS.has(t.id))
    : VIEWER_TOOLS;

  function handleClick(toolId: ToolId) {
    if (isReadonly && !READONLY_VISIBLE_TOOLS.has(toolId)) {
      console.warn("[share:readonly-mutation-blocked]", {
        attemptedAction: `tool:${toolId}`,
      });
      return;
    }
    onToolChange(toolId);
  }

  return (
    <div
      data-testid="viewer-toolbar"
      data-readonly={isReadonly ? "true" : "false"}
      className="absolute left-4 top-4 z-20 flex flex-col gap-1 rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-chrome)] p-1 shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
    >
      {visibleTools.map((tool) => {
        const isActive = tool.id === activeTool;
        const iconColorClass = isActive
          ? "text-[var(--accent)]"
          : tool.id === "highlighter"
            ? "text-[var(--text-secondary)]"
            : "text-[var(--text-muted)]";
        return (
          <button
            key={tool.id}
            type="button"
            onClick={() => handleClick(tool.id)}
            data-tool={tool.id}
            data-active={isActive}
            aria-label={tool.ariaLabel}
            title={tool.label}
            className="flex h-10 w-10 items-center justify-center rounded-[2px] transition-colors hover:bg-[var(--bg-elev-2)]"
          >
            <span className={iconColorClass}>
              <ViewerToolIcon icon={tool.icon} />
            </span>
          </button>
        );
      })}
      {!isReadonly &&
      ["select", "pen", "highlighter", "eraser"].includes(activeTool) ? (
        <StrokeStyleFlyout
          activeTool={activeTool as "select" | "pen" | "highlighter" | "eraser"}
          activeWalkthroughId={activeViewer.walkthroughId}
          ownsActiveViewer={activeViewer.isActive}
          selectedStyle={selectedStrokeStyle}
        />
      ) : null}
    </div>
  );
}

function StrokeStyleFlyout({
  activeTool,
  activeWalkthroughId,
  ownsActiveViewer,
  selectedStyle,
}: {
  activeTool: "select" | "pen" | "highlighter" | "eraser";
  activeWalkthroughId: string | null;
  ownsActiveViewer: boolean;
  selectedStyle: WalkthroughStrokeSelectionStyle | null;
}) {
  const styles = useStrokeStyles();
  const store = getStrokeStyleStore();
  const selected = activeTool === "select";
  const inkTool = selected
    ? (selectedStyle?.kind ?? null)
    : activeTool === "highlighter"
      ? "highlighter"
      : "pen";
  const applyInk = (patch: { color?: string; widthPx?: number }) => {
    if (selected) {
      if (selectedStyle && ownsActiveViewer && activeWalkthroughId) {
        dispatchWalkthroughEvent("walkthrough.stroke.style.requested", {
          walkthroughId: activeWalkthroughId,
          patch,
        });
      }
      return;
    }
    if (inkTool === "pen") store.setPenStyle(patch);
    else store.setHighlighterStyle(patch);
  };

  return (
    <div
      data-testid="stroke-style-panel"
      data-panel-tool={activeTool}
      className="absolute left-full top-0 ml-2 flex w-[168px] flex-col gap-2 rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-chrome)] p-2 shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
    >
      {activeTool === "eraser" ? (
        <EraserControls
          radiusPx={styles.eraser.radiusPx}
          mode={styles.eraser.mode}
          onChange={(patch) => store.setEraserSettings(patch)}
        />
      ) : selected && !selectedStyle ? (
        <span className="text-[11px] text-[var(--text-muted)]">
          Select a stroke
        </span>
      ) : inkTool ? (
        <InkControls
          label={
            selected
              ? "Selected stroke"
              : inkTool === "pen"
                ? "Pen"
                : "Highlighter"
          }
          colors={withCurrentValue(
            inkTool === "pen" ? PEN_COLOR_PRESETS : HIGHLIGHTER_COLOR_PRESETS,
            selectedStyle?.color,
          )}
          widths={withCurrentValue(
            inkTool === "pen" ? PEN_WIDTH_PRESETS : HIGHLIGHTER_WIDTH_PRESETS,
            selectedStyle?.widthPx,
          )}
          current={selectedStyle ?? styles[inkTool]}
          onChange={applyInk}
        />
      ) : null}
    </div>
  );
}

function useSelectedStrokeStyle(
  walkthroughId: string | null,
  isActive: boolean,
): WalkthroughStrokeSelectionStyle | null {
  const [selectionState, setSelectionState] = useState<{
    walkthroughId: string;
    style: WalkthroughStrokeSelectionStyle | null;
  } | null>(null);
  useEffect(
    () =>
      addWalkthroughEventListener(
        "walkthrough.stroke.selectionStyle.changed",
        ({ detail }) => {
          setSelectionState({
            walkthroughId: detail.walkthroughId,
            style: detail.selection,
          });
        },
      ),
    [],
  );
  return isActive &&
    walkthroughId &&
    selectionState?.walkthroughId === walkthroughId
    ? selectionState.style
    : null;
}

function withCurrentValue<T extends string | number>(
  values: ReadonlyArray<T>,
  current: T | undefined,
): ReadonlyArray<T> {
  return current === undefined || values.includes(current)
    ? values
    : [current, ...values];
}

function InkControls({
  label,
  colors,
  widths,
  current,
  onChange,
}: {
  label: string;
  colors: ReadonlyArray<string>;
  widths: ReadonlyArray<number>;
  current: { color: string; widthPx: number };
  onChange: (patch: { color?: string; widthPx?: number }) => void;
}) {
  return (
    <>
      <span className="text-[11px] text-[var(--text-muted)]">{label}</span>
      <div className="flex items-center gap-1.5">
        {colors.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={`Ink color ${color}`}
            aria-pressed={color === current.color}
            data-stroke-color={color}
            onClick={() => onChange({ color })}
            className={`h-6 w-6 rounded-full border ${color === current.color ? "border-[var(--accent)] ring-1 ring-[var(--accent)]" : "border-[var(--border-2)]"}`}
            style={{ backgroundColor: color }}
          />
        ))}
      </div>
      <div className="flex gap-1">
        {widths.map((widthPx) => (
          <button
            key={widthPx}
            type="button"
            aria-label={`Stroke width ${widthPx} pixels`}
            aria-pressed={widthPx === current.widthPx}
            data-stroke-width={widthPx}
            onClick={() => onChange({ widthPx })}
            className={`h-7 flex-1 rounded-[2px] border text-[11px] transition-colors ${
              widthPx === current.widthPx
                ? "border-[var(--accent)] bg-[var(--bg-elev-2)] text-[var(--accent)]"
                : "border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)]"
            }`}
          >
            {widthPx}px
          </button>
        ))}
      </div>
    </>
  );
}

function EraserControls({
  radiusPx,
  mode,
  onChange,
}: {
  radiusPx: number;
  mode: EraserMode;
  onChange: (patch: { radiusPx?: number; mode?: EraserMode }) => void;
}) {
  return (
    <>
      <div className="flex gap-1">
        {(["partial", "entire"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-label={`${value === "partial" ? "Partial" : "Whole"} erase mode`}
            data-eraser-mode={value}
            onClick={() => onChange({ mode: value })}
            className={`h-7 flex-1 rounded-[2px] text-[11px] ${mode === value ? "bg-[var(--bg-elev-2)] text-[var(--accent)]" : "text-[var(--text-muted)]"}`}
          >
            {value === "partial" ? "Partial" : "Whole"}
          </button>
        ))}
      </div>
      <label className="text-[11px] text-[var(--text-muted)]">
        Size · {Math.round(radiusPx)}px
        <input
          aria-label="Eraser size"
          type="range"
          min={ERASER_MIN_RADIUS_PX}
          max={ERASER_MAX_RADIUS_PX}
          value={radiusPx}
          onChange={(event) =>
            onChange({ radiusPx: Number(event.target.value) })
          }
          className="w-full accent-[var(--accent)]"
        />
      </label>
    </>
  );
}
