"use client";

import { useWebFeatureOn } from "@/lib/use-web-feature";
import { pickImageToInsert } from "@/lib/inserted-image";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
  type WalkthroughStrokeSelectionStyle,
  type WalkthroughStrokeStylePatch,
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
import type { ShapeToolId } from "./stroke-layer/shape-geometry";
import {
  onAnnotationHistoryState,
  requestAnnotationHistory,
  type UndoRedoAvailability,
} from "./stroke-layer/undo-command-bus";
import {
  AnnotationToolDock,
  ArrowheadControl,
  CLOUD_TOOLS,
  FILL_TOOLS,
  FillControl,
  CurveControl,
  CloudBumpControl,
  StyleControl,
  TextFormatControl,
} from "./annotation-tool-dock";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import { DEFAULT_FILL_OPACITY } from "./stroke-layer/shape-geometry";
import { isShapeTool } from "./stroke-layer/shape-geometry";
import { isPathTool, type PathToolId } from "./stroke-layer/path-tool";
import { isMeasureTool, type MeasureToolId } from "./stroke-layer/measure-tool";
import {
  captureFavoriteToolPreset,
  favoriteToolPresetMatches,
  getFavoriteToolsStore,
  useFavoriteTools,
} from "./favorite-tools-store";

export type ToolId =
  | "select"
  | "pan"
  | "place-node"
  | "pen"
  | "highlighter"
  | "eraser"
  | "text"
  | "callout"
  | "stamp"
  | "text-highlight"
  | ShapeToolId
  | PathToolId
  | MeasureToolId;

export const VIEWER_TOOLS: Array<{
  id: ToolId;
  icon:
    | "survey-select"
    | "survey-pan"
    | "record-node"
    | "survey-pen"
    | "survey-highlighter"
    | "survey-eraser-ccw"
    | "survey-text"
    | "survey-callout"
    | "stamp"
    | "text-highlight"
    | ShapeToolId
    | PathToolId
    | MeasureToolId;
  label: string;
  ariaLabel: string;
}> = [
  {
    id: "select",
    icon: "survey-select",
    label: "Select",
    ariaLabel: "Select tool",
  },
  { id: "pan", icon: "survey-pan", label: "Pan", ariaLabel: "Pan tool" },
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
  {
    id: "shape-line",
    icon: "shape-line",
    label: "Line",
    ariaLabel: "Line tool",
  },
  {
    id: "shape-arrow",
    icon: "shape-arrow",
    label: "Arrow",
    ariaLabel: "Arrow tool",
  },
  {
    id: "shape-rect",
    icon: "shape-rect",
    label: "Rectangle",
    ariaLabel: "Rectangle tool",
  },
  {
    id: "shape-ellipse",
    icon: "shape-ellipse",
    label: "Ellipse",
    ariaLabel: "Ellipse tool",
  },
  {
    id: "shape-polyline",
    icon: "shape-polyline",
    label: "Polyline",
    ariaLabel: "Polyline tool",
  },
  {
    id: "shape-polygon",
    icon: "shape-polygon",
    label: "Polygon",
    ariaLabel: "Polygon tool",
  },
  {
    id: "measure-length",
    icon: "measure-length",
    label: "Measure length",
    ariaLabel: "Measure length tool",
  },
  {
    id: "measure-area",
    icon: "measure-area",
    label: "Measure area",
    ariaLabel: "Measure area tool",
  },
  { id: "text", icon: "survey-text", label: "Text", ariaLabel: "Text tool" },
  {
    id: "callout",
    icon: "survey-callout",
    label: "Callout",
    ariaLabel: "Callout tool",
  },
  { id: "stamp", icon: "stamp", label: "Stamp", ariaLabel: "Stamp tool" },
  {
    id: "text-highlight",
    icon: "text-highlight",
    label: "Highlight text",
    ariaLabel: "Highlight text tool",
  },
];

type Props = {
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
  actions?: ReactNode;
  nodeDock?: ReactNode;
  selectedNodeTypeId?: string | null;
  subRowPortalTarget?: HTMLElement | null;
};

type IconName = (typeof VIEWER_TOOLS)[number]["icon"];

function lineAttrs() {
  return {
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 1.5,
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

export function ViewerToolIcon({ icon }: { icon: IconName }) {
  const stroke = lineAttrs();

  switch (icon) {
    case "survey-select":
      return (
        <MaskedToolIcon
          src="/survey-icons/selection-cursor-rounded.svg"
          className="h-4 w-4"
        />
      );
    case "survey-pan":
      return (
        <MaskedToolIcon
          src="/survey-icons/pan-hand-closed.svg"
          className="h-4 w-[14px]"
        />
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
            strokeWidth="1.5"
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
      return <MaskedToolIcon src="/survey-icons/highlighter-tool.svg" />;
    case "survey-eraser-ccw":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <g transform="rotate(270 12 12)">
            <g transform="rotate(-45 12 12)">
              <rect x="7" y="4" width="10" height="16" rx="2" {...stroke} />
              <line x1="7" y1="10" x2="17" y2="10" {...stroke} />
            </g>
          </g>
        </svg>
      );
    case "shape-line":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <line x1="5" y1="19" x2="19" y2="5" {...stroke} />
        </svg>
      );
    case "shape-arrow":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <line x1="5" y1="19" x2="19" y2="5" {...stroke} />
          <path d="M12 5h7v7" {...stroke} />
        </svg>
      );
    case "shape-rect":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" {...stroke} />
        </svg>
      );
    case "shape-ellipse":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <circle cx="12" cy="12" r="10" {...stroke} />
        </svg>
      );
    case "shape-polyline":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <polyline points="3 18 9 8 15 15 21 5" {...stroke} />
        </svg>
      );
    case "shape-polygon":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <polygon points="12 3 21 10 17 20 7 20 3 10" {...stroke} />
        </svg>
      );
    case "measure-length":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <rect x="2.5" y="8" width="19" height="8" rx="1" {...stroke} />
          <path d="M6.5 8v3M10.5 8v4.5M14.5 8v3M18.5 8v4.5" {...stroke} />
        </svg>
      );
    case "measure-area":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <path d="M4 4h16v16H4z" {...stroke} strokeDasharray="3 2" />
          <path d="M8 16V8l8 8V8" {...stroke} />
        </svg>
      );
    case "survey-text":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <polyline points="4 7 4 4 20 4 20 7" {...stroke} />
          <line x1="9" y1="20" x2="15" y2="20" {...stroke} />
          <line x1="12" y1="4" x2="12" y2="20" {...stroke} />
        </svg>
      );
    case "survey-callout":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <rect x="4" y="5" width="14" height="11" rx="1.5" {...stroke} />
          <path d="m18 13 3 3-3.2.2" {...stroke} />
          <line x1="7" y1="9" x2="15" y2="9" {...stroke} />
          <line x1="7" y1="12" x2="13" y2="12" {...stroke} />
        </svg>
      );
    case "text-highlight":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <rect x="3" y="9" width="18" height="8" rx="1" fill="currentColor" opacity="0.35" />
          <path d="M7 15 10 6h1l3 9M8 12h5" {...stroke} />
          <line x1="16" y1="7" x2="16" y2="15" {...stroke} />
        </svg>
      );
    case "stamp":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
          <rect x="3" y="7" width="18" height="10" {...stroke} />
          <line x1="7" y1="12" x2="17" y2="12" {...stroke} />
        </svg>
      );
  }
}

// SHARE-01 — Tools available in readonly share-link view. Owner-only mutation
// tools (place-node, pen, highlighter, eraser) are hidden.
// Diagnostic seam `[share:readonly-mutation-blocked]` covers the unlikely case
// of a programmatic dispatch slipping through.
const READONLY_VISIBLE_TOOLS: ReadonlySet<ToolId> = new Set(["select", "pan"]);

const DRAW_TOOLS = VIEWER_TOOLS.filter((tool) =>
  (["pen", "highlighter", "eraser"] as ToolId[]).includes(tool.id),
);
function isShapeGroupTool(tool: ToolId) {
  return isShapeTool(tool) || isPathTool(tool) || isMeasureTool(tool);
}
const SHAPE_TOOLS = VIEWER_TOOLS.filter((tool) => isShapeGroupTool(tool.id));
const TEXT_TOOLS = VIEWER_TOOLS.filter((tool) =>
  (["text", "callout", "stamp", "text-highlight"] as ToolId[]).includes(tool.id),
);

function ToolButtonTooltip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(
    null,
  );
  const show = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    setAnchor({ left: rect.left + rect.width / 2, top: rect.bottom + 8 });
  };

  return (
    <span
      className="inline-flex shrink-0"
      onMouseEnter={(event) => show(event.currentTarget)}
      onMouseLeave={() => setAnchor(null)}
      onFocusCapture={(event) => show(event.currentTarget)}
      onBlurCapture={() => setAnchor(null)}
    >
      {children}
      {anchor && typeof document !== "undefined"
        ? createPortal(
            <span
              role="tooltip"
              className="pointer-events-none fixed z-[999999] -translate-x-1/2 whitespace-nowrap rounded border border-[#2a3140] bg-[#1e1e1e] px-2 py-1 text-[11px] font-medium text-[#e8e2d4] shadow-[0_4px_16px_rgba(0,0,0,0.6)]"
              style={anchor}
            >
              {label}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}

function ToolbarToolButton({
  tool,
  activeTool,
  onClick,
}: {
  tool: (typeof VIEWER_TOOLS)[number];
  activeTool: ToolId;
  onClick: (toolId: ToolId) => void;
}) {
  const isActive = tool.id === activeTool;
  return (
    <ToolButtonTooltip label={tool.label}>
      <button
        type="button"
        onClick={() => onClick(tool.id)}
        data-tool={tool.id}
        data-active={isActive}
        aria-label={tool.ariaLabel}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] data-[active=true]:bg-[var(--bg-elev-2)] data-[active=true]:text-[var(--accent)]"
      >
        <ViewerToolIcon icon={tool.icon} />
      </button>
    </ToolButtonTooltip>
  );
}

export function ViewerToolbar({
  activeTool,
  onToolChange,
  actions,
  nodeDock,
  selectedNodeTypeId = null,
  subRowPortalTarget,
}: Props) {
  const isReadonly = useIsReadonly();
  const activeViewer = useViewerActiveState();
  const insertImageOn = useWebFeatureOn("insert-image");
  const strokeStyles = useStrokeStyles();
  const favoriteTools = useFavoriteTools();
  const favoriteStore = getFavoriteToolsStore();
  const [lastDrawTool, setLastDrawTool] = useState<ToolId>("pen");
  const [lastShapeTool, setLastShapeTool] = useState<ToolId>("shape-rect");
  const [lastTextTool, setLastTextTool] = useState<ToolId>("text");
  const selectedStrokeStyle = useSelectedStrokeStyle(
    activeViewer.walkthroughId,
    activeViewer.isActive,
  );
  const activeGroup = isShapeGroupTool(activeTool)
    ? "shapes"
    : DRAW_TOOLS.some((tool) => tool.id === activeTool)
      ? "draw"
      : TEXT_TOOLS.some((tool) => tool.id === activeTool)
        ? "text"
      : activeTool === "place-node"
        ? "node"
        : null;

  function handleClick(toolId: ToolId) {
    if (isReadonly && !READONLY_VISIBLE_TOOLS.has(toolId)) {
      console.warn("[share:readonly-mutation-blocked]", {
        attemptedAction: `tool:${toolId}`,
      });
      return;
    }
    if (DRAW_TOOLS.some((tool) => tool.id === toolId)) setLastDrawTool(toolId);
    if (isShapeGroupTool(toolId)) setLastShapeTool(toolId);
    if (TEXT_TOOLS.some((tool) => tool.id === toolId)) setLastTextTool(toolId);
    onToolChange(toolId);
  }

  const panTool = VIEWER_TOOLS.find((tool) => tool.id === "pan")!;
  const selectTool = VIEWER_TOOLS.find((tool) => tool.id === "select")!;
  const nodeTool = VIEWER_TOOLS.find((tool) => tool.id === "place-node")!;
  const drawTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastDrawTool) ?? DRAW_TOOLS[0];
  const shapeTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastShapeTool) ?? SHAPE_TOOLS[0];
  const textTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastTextTool) ?? TEXT_TOOLS[0];
  const hasSubRow = !isReadonly && activeGroup !== null;
  const activeFavorite = captureFavoriteToolPreset(
    activeTool,
    strokeStyles,
    selectedNodeTypeId,
    "active-tool-preview",
  );
  const activeToolIsPinned = favoriteTools.favorites.some((favorite) =>
    favoriteToolPresetMatches(favorite, activeFavorite),
  );

  const subRow = hasSubRow ? (
    <div
      data-testid="viewer-tool-subrow"
      className="flex h-[34px] min-w-0 items-center overflow-x-auto overflow-y-hidden border-b border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {activeGroup === "draw" ? (
        <div className="mx-auto flex shrink-0 items-center gap-1">
          {DRAW_TOOLS.map((tool) => (
            <ToolbarToolButton
              key={tool.id}
              tool={tool}
              activeTool={activeTool}
              onClick={handleClick}
            />
          ))}
        </div>
      ) : null}
      {activeGroup === "shapes" ? (
        <div className="mx-auto flex shrink-0 items-center gap-1">
          {SHAPE_TOOLS.map((tool) => (
            <ToolbarToolButton
              key={tool.id}
              tool={tool}
              activeTool={activeTool}
              onClick={handleClick}
            />
          ))}
        </div>
      ) : null}
      {activeGroup === "node" ? (
        <div className="mx-auto shrink-0">{nodeDock}</div>
      ) : null}
      {activeGroup === "text" ? (
        <div className="mx-auto flex shrink-0 items-center gap-2">
          {TEXT_TOOLS.map((tool) => (
            <ToolbarToolButton
              key={tool.id}
              tool={tool}
              activeTool={activeTool}
              onClick={handleClick}
            />
          ))}
          {insertImageOn && activeViewer.walkthroughId ? (
            <ToolButtonTooltip label="Image">
              <button
                type="button"
                aria-label="Add an image"
                onClick={() => {
                  if (activeViewer.walkthroughId) pickImageToInsert(activeViewer.walkthroughId);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
              >
                <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" {...lineAttrs()}>
                  <rect x="3" y="4" width="14" height="12" rx="1.5" />
                  <circle cx="7.5" cy="8.5" r="1.4" />
                  <path d="M3.5 14.5l4.5-4 3 2.5 2.5-2 3 3" />
                </svg>
              </button>
            </ToolButtonTooltip>
          ) : null}
        </div>
      ) : null}
    </div>
  ) : null;

  return (
    <div
      data-testid="viewer-toolbar"
      data-readonly={isReadonly ? "true" : "false"}
      className="relative z-50 shrink-0 border-b border-[var(--border-1)] bg-[var(--bg-chrome)]"
    >
      <div className="grid h-12 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3">
        <div className="flex items-center">
          {!isReadonly ? (
            <UndoRedoControls
              walkthroughId={activeViewer.walkthroughId}
              ownsActiveViewer={activeViewer.isActive}
            />
          ) : null}
        </div>

        <div className="flex h-full min-w-0 items-center overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="mx-auto flex min-w-max items-center gap-0.5">
            <ToolbarToolButton
              tool={panTool}
              activeTool={activeTool}
              onClick={handleClick}
            />
            <ToolbarToolButton
              tool={selectTool}
              activeTool={activeTool}
              onClick={handleClick}
            />
            {!isReadonly ? (
              <>
                <ToolbarToolButton
                  tool={nodeTool}
                  activeTool={activeTool}
                  onClick={handleClick}
                />
                <span className="mx-1 h-5 w-px bg-[var(--border-1)]" />
                <ToolButtonTooltip label="Draw">
                  <button
                    type="button"
                    aria-label="Draw tools"
                    aria-pressed={activeGroup === "draw"}
                    onClick={() => handleClick(drawTool.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <ViewerToolIcon icon="survey-pen" />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Shapes">
                  <button
                    type="button"
                    aria-label="Shape tools"
                    aria-pressed={activeGroup === "shapes"}
                    onClick={() => handleClick(shapeTool.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <ViewerToolIcon icon="shape-rect" />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Text">
                  <button
                    type="button"
                    aria-label="Text tools"
                    aria-pressed={activeGroup === "text"}
                    onClick={() => handleClick(textTool.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <ViewerToolIcon icon="survey-text" />
                  </button>
                </ToolButtonTooltip>
                {activeTool === "pen" ||
                activeTool === "highlighter" ||
                activeTool === "eraser" ||
                activeTool === "text" ||
                activeTool === "callout" ||
                activeTool === "stamp" ||
                activeTool === "text-highlight" ||
                isShapeGroupTool(activeTool) ? (
                  <>
                    <span className="mx-1 h-5 w-px bg-[var(--border-1)]" />
                    <AnnotationToolDock
                      activeTool={activeTool}
                      placement="command-bar"
                    />
                  </>
                ) : null}
                {activeTool === "select" && selectedStrokeStyle ? (
                  <>
                    <span className="mx-1 h-5 w-px bg-[var(--border-1)]" />
                    <StrokeStyleFlyout
                      activeTool={activeTool}
                      activeWalkthroughId={activeViewer.walkthroughId}
                      ownsActiveViewer={activeViewer.isActive}
                      selectedStyle={selectedStrokeStyle}
                    />
                  </>
                ) : null}
                <span className="mx-1 h-5 w-px bg-[var(--border-1)]" />
                <ToolButtonTooltip
                  label={
                    activeToolIsPinned
                      ? "Current tool is pinned"
                      : "Pin current tool"
                  }
                >
                  <button
                    type="button"
                    aria-label={
                      activeToolIsPinned
                        ? "Current tool is pinned"
                        : "Pin current tool"
                    }
                    aria-pressed={activeToolIsPinned}
                    onClick={() =>
                      favoriteStore.addFavorite(
                        captureFavoriteToolPreset(
                          activeTool,
                          strokeStyles,
                          selectedNodeTypeId,
                        ),
                      )
                    }
                    className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:text-[var(--accent)]"
                  >
                    <PinFavoriteIcon />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip
                  label={
                    favoriteTools.visible
                      ? "Hide pinned tools"
                      : "Show pinned tools"
                  }
                >
                  <button
                    type="button"
                    aria-label={
                      favoriteTools.visible
                        ? "Hide pinned tools"
                        : "Show pinned tools"
                    }
                    aria-pressed={favoriteTools.visible}
                    onClick={() => favoriteStore.toggleVisible()}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] aria-pressed:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]"
                  >
                    <FavoriteDockIcon />
                  </button>
                </ToolButtonTooltip>
              </>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-end">{actions}</div>
      </div>

      {subRowPortalTarget === undefined
        ? subRow
        : subRowPortalTarget && subRow
          ? createPortal(subRow, subRowPortalTarget)
          : null}
    </div>
  );
}

function PinFavoriteIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
      <path d="m8 4 8 0-1.4 5.1 2.9 2.9H6.5l2.9-2.9L8 4Z" {...lineAttrs()} />
      <line x1="12" y1="12" x2="12" y2="20" {...lineAttrs()} />
      <line x1="18" y1="17" x2="22" y2="17" {...lineAttrs()} />
      <line x1="20" y1="15" x2="20" y2="19" {...lineAttrs()} />
    </svg>
  );
}

function FavoriteDockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
      <rect x="3" y="5" width="18" height="14" rx="3" {...lineAttrs()} />
      <circle cx="8" cy="12" r="1.4" fill="currentColor" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      <circle cx="16" cy="12" r="1.4" fill="currentColor" />
    </svg>
  );
}

function UndoRedoControls({
  walkthroughId,
  ownsActiveViewer,
}: {
  walkthroughId: string | null;
  ownsActiveViewer: boolean;
}) {
  const [historyState, setHistoryState] = useState<{
    walkthroughId: string;
    availability: UndoRedoAvailability;
  } | null>(null);
  useEffect(() => {
    if (!walkthroughId || !ownsActiveViewer) return;
    return onAnnotationHistoryState(walkthroughId, (availability) => {
      setHistoryState({ walkthroughId, availability });
    });
  }, [ownsActiveViewer, walkthroughId]);
  const availability =
    ownsActiveViewer && historyState?.walkthroughId === walkthroughId
      ? historyState.availability
      : { canUndo: false, canRedo: false, busy: false };

  return (
    <div className="flex items-center gap-0.5 border-r border-[var(--border-1)] pr-2">
      {(["undo", "redo"] as const).map((direction) => {
        const available =
          direction === "undo" ? availability.canUndo : availability.canRedo;
        const disabled =
          !walkthroughId ||
          !ownsActiveViewer ||
          availability.busy ||
          !available;
        const label = direction === "undo" ? "Undo" : "Redo";
        return (
          <ToolButtonTooltip key={direction} label={label}>
            <button
              type="button"
              aria-label={label}
              data-action={direction}
              disabled={disabled}
              onClick={() => {
                if (!disabled && walkthroughId) {
                  requestAnnotationHistory(walkthroughId, direction);
                }
              }}
              className="flex h-9 w-9 items-center justify-center rounded-sm text-[var(--text-muted)] transition-colors enabled:hover:bg-[var(--bg-elev-2)] enabled:hover:text-[var(--text-secondary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="h-3.5 w-3.5"
              >
                <path
                  d={
                    direction === "undo"
                      ? "M9 14L5 10L9 6"
                      : "M15 14L19 10L15 6"
                  }
                  {...lineAttrs()}
                  strokeWidth={2}
                />
                <path
                  d={
                    direction === "undo"
                      ? "M5 10H16C18.2091 10 20 11.7909 20 14C20 16.2091 18.2091 18 16 18H15"
                      : "M19 10H8C5.79086 10 4 11.7909 4 14C4 16.2091 5.79086 18 8 18H9"
                  }
                  {...lineAttrs()}
                  strokeWidth={2}
                />
              </svg>
            </button>
          </ToolButtonTooltip>
        );
      })}
    </div>
  );
}

function StrokeStyleFlyout({
  activeTool,
  activeWalkthroughId,
  ownsActiveViewer,
  selectedStyle,
}: {
  activeTool: ToolId;
  activeWalkthroughId: string | null;
  ownsActiveViewer: boolean;
  selectedStyle: WalkthroughStrokeSelectionStyle | null;
}) {
  const styles = useStrokeStyles();
  const store = getStrokeStyleStore();
  const hatchOn = useWebFeatureOn("hatch-fill");
  const curveOn = useWebFeatureOn("spline-polyline");
  const selected = activeTool === "select";
  const inkTool = selected
    ? (selectedStyle?.kind ?? null)
    : activeTool === "highlighter"
      ? "highlighter"
      : "pen";
  const applyInk = (patch: WalkthroughStrokeStylePatch) => {
    if (selected) {
      if (selectedStyle && ownsActiveViewer && activeWalkthroughId) {
        dispatchWalkthroughEvent("walkthrough.stroke.style.requested", {
          walkthroughId: activeWalkthroughId,
          patch,
        });
      }
      return;
    }
    // Text format applies only to a selected text box; pens have none.
    const { textFormat, hatch, ...rest } = patch;
    void textFormat;
    const inkPatch =
      hatch === undefined ? rest : { ...rest, hatch: hatch === "none" ? undefined : hatch };
    if (inkTool === "pen") store.setPenStyle(inkPatch);
    else store.setHighlighterStyle(inkPatch);
  };

  return (
    <div
      data-testid="stroke-style-panel"
      data-panel-tool={activeTool}
      className="flex min-w-[168px] items-center gap-3 px-2"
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
      {selected && selectedStyle?.shapeKind ? (
        <>
          <StyleControl
            value={selectedStyle.lineStyle ?? "solid"}
            onChange={(lineStyle) => applyInk({ lineStyle })}
            placement="command-bar"
            allowCloud={
              !selectedStyle.measure &&
              CLOUD_TOOLS.has(`shape-${selectedStyle.shapeKind}`)
            }
          />
          {selectedStyle.lineStyle === "cloud" ? (
            <CloudBumpControl
              value={selectedStyle.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY}
              onChange={(cloudIntensity) => applyInk({ cloudIntensity })}
            />
          ) : null}
          {FILL_TOOLS.has(`shape-${selectedStyle.shapeKind}`) && !selectedStyle.measure ? (
            <FillControl
              color={selectedStyle.fillColor}
              opacity={selectedStyle.fillOpacity ?? DEFAULT_FILL_OPACITY}
              onChange={applyInk}
              placement="command-bar"
              hatch={selectedStyle.hatch}
              onHatchChange={hatchOn ? (hatch) => applyInk({ hatch }) : undefined}
            />
          ) : null}
          {selectedStyle.shapeKind === "polyline" && !selectedStyle.measure && curveOn ? (
            <CurveControl
              value={selectedStyle.curved === true}
              onChange={(curved) => applyInk({ curved })}
            />
          ) : null}
          {selectedStyle.shapeKind === "line" || selectedStyle.shapeKind === "polyline" ? (
            <>
              <ArrowheadControl
                end="start"
                value={selectedStyle.startArrowhead ?? "none"}
                onChange={(startArrowhead) => applyInk({ startArrowhead })}
                placement="command-bar"
              />
              <ArrowheadControl
                end="end"
                value={selectedStyle.endArrowhead ?? "none"}
                onChange={(endArrowhead) => applyInk({ endArrowhead })}
                placement="command-bar"
              />
            </>
          ) : null}
        </>
      ) : null}
      {selected && selectedStyle?.textKind ? (
        <TextFormatControl
          format={selectedStyle.textFormat}
          onChange={(textFormat) => applyInk({ textFormat })}
          boxKind={selectedStyle.textKind}
          markColor={selectedStyle.color}
          placement="command-bar"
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
