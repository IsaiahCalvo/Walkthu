"use client";

import useLoadoutTransition, { useLeavingRow, useRowCrossfade } from "@/vendor/survey-toolbar/hooks/useLoadoutTransition";
import { useSelectionMode } from "./selection/selection-mode";
import { cycleLassoMode } from "@/vendor/survey-selection/lassoGeometry";
import { SELECT_MODE_OPTIONS, getSelectModeIconName } from "@/vendor/survey-selection/selectModes";
import { useNodeSelectionToolbar } from "./pin-layer/node-selection-toolbar-context";
import { usePhoneWidth } from "./use-phone-width";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { pickImageToInsert } from "@/lib/inserted-image";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
  type WalkthroughStrokeSelectionStyle,
  type WalkthroughStrokeStylePatch,
} from "@/lib/walkthrough-events";
import { useViewerActiveState } from "./viewer-active-state";
import { useStrokeStyles } from "./stroke-layer/stroke-style-store";
import { useIsReadonly } from "./viewer-mode";
import { useScrollEdgeFade } from "./use-scroll-edge-fade";
import type { ShapeToolId } from "./stroke-layer/shape-geometry";
import {
  onAnnotationHistoryState,
  requestAnnotationHistory,
  type UndoRedoAvailability,
} from "./stroke-layer/undo-command-bus";
import {
  AnnotationToolDock,
  CLOUD_TOOLS,
  FILL_TOOLS,
  CurveControl,
  HatchControl,
  CloudBumpControl,
  StyleControl,
  FontPill,
  TextFormatControl,
} from "./annotation-tool-dock";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import { AnchoredLayer, ColourCluster, DismissBarrier, EndsPill, MenuOption, WidthPill } from "./markup-style-controls";
import { DEFAULT_FILL_OPACITY } from "./stroke-layer/shape-geometry";
import { isShapeTool } from "./stroke-layer/shape-geometry";
import { isPathTool, type PathToolId } from "./stroke-layer/path-tool";
import { MEASURE_SET_SCALE_EVENT, isMeasureTool, type MeasureToolId } from "./stroke-layer/measure-tool";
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
    id: "shape-polygon",
    icon: "shape-polygon",
    label: "Polygon",
    ariaLabel: "Polygon tool",
  },
  {
    id: "shape-cloud",
    icon: "shape-cloud",
    label: "Cloud",
    ariaLabel: "Cloud tool",
  },
  {
    id: "shape-polyline",
    icon: "shape-polyline",
    label: "Polyline",
    ariaLabel: "Polyline tool",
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
  { id: "measure-perimeter", icon: "measure-perimeter", label: "Measure perimeter", ariaLabel: "Measure perimeter tool" },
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

/** Survey's own tool glyphs (public/survey-icons/tools), at Survey's 16px. */
const SURVEY_TOOL_ICON: Partial<Record<IconName | "draw-group" | "shapes-group" | "text-group", string>> = {
  "survey-select": "select",
  "survey-pan": "pan",
  "survey-pen": "pen",
  "survey-highlighter": "highlighter",
  "survey-eraser-ccw": "eraser",
  "shape-line": "line",
  "shape-arrow": "arrow",
  "shape-rect": "rect",
  "shape-ellipse": "ellipse",
  "shape-polyline": "polyline",
  "shape-polygon": "polygon",
  "shape-cloud": "cloud",
  "measure-length": "measure-length",
  "measure-area": "measure-area",
  "measure-perimeter": "measure-perimeter",
  "survey-text": "text-box",
  "survey-callout": "callout",
  stamp: "stamp",
  "text-highlight": "highlight-text",
  "draw-group": "draw-group",
  "shapes-group": "shapes-group",
  "text-group": "text-group",
};

export function ViewerToolIcon({
  icon,
}: {
  icon: IconName | "draw-group" | "shapes-group" | "text-group";
}) {
  const survey = SURVEY_TOOL_ICON[icon];
  if (survey) {
    return <MaskedToolIcon src={`/survey-icons/tools/${survey}.svg`} className="h-4 w-4" />;
  }
  switch (icon) {
    case "record-node":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
          <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="12" cy="12" r="3.6" fill="currentColor" />
        </svg>
      );
    default:
      return null;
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
// All measurement kinds share one physical button in the Shapes group.
const SHAPE_TOOLS = VIEWER_TOOLS.filter((tool) =>
  isMeasureTool(tool.id) ? tool.id === "measure-length" : isShapeGroupTool(tool.id),
);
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
  // The app's one tooltip (lib/tooltip-host.ts) reads data-tip.
  return (
    <span className="inline-flex shrink-0" data-tip={label} data-tip-side="below">
      {children}
    </span>
  );
}

/**
 * Survey's tool button: 28px square, 6px corners, a 16px glyph. The chosen
 * tool is a coral glyph on no fill, as Survey draws it.
 */
const TOOL_BUTTON =
  "flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-2)] transition-[background-color,color] duration-150 ease-[cubic-bezier(0.33,1,0.68,1)] hover:bg-[var(--hover)] hover:text-[var(--text-1)] active:bg-[var(--pressed)] active:duration-0 data-[active=true]:text-[var(--accent)] aria-pressed:text-[var(--accent)] disabled:cursor-not-allowed disabled:text-[var(--text-off)] disabled:hover:bg-transparent";

// These names select the matching path data in Survey's motion code.
const selectionModeIcons = {
  rectangle: "selection-cursor-rounded", lasso: "lasso-select-rounded", text: "text-select-rounded",
} as const;
const morphGlyph: Partial<Record<ToolId, string>> = {
  pen: "pen", highlighter: "highlighter", eraser: "eraser",
  "shape-rect": "rect", "shape-ellipse": "ellipse", "shape-polygon": "polygon",
  text: "textBox", callout: "callout",
};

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
        data-morph-icon={morphGlyph[tool.id]}
        data-tool={tool.id}
        aria-pressed={isActive}
        data-active={isActive}
        aria-label={tool.ariaLabel}
        className={TOOL_BUTTON}
      >
        <ViewerToolIcon icon={tool.icon} />
      </button>
    </ToolButtonTooltip>
  );
}

const MEASURE_OPTIONS: { id: MeasureToolId; label: string }[] = [
  { id: "measure-length", label: "Length" },
  { id: "measure-area", label: "Area" },
  { id: "measure-perimeter", label: "Perimeter" },
];

/**
 * Survey's one Measure button: it opens a menu of the kinds of measure and
 * the page scale. It shows the chosen kind's mark while one is armed.
 */
function MeasureMenuButton({
  activeTool,
  onPick,
}: {
  activeTool: ToolId;
  onPick: (toolId: ToolId) => void;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const armed = isMeasureTool(activeTool);
  return (
    <>
      <ToolButtonTooltip label="Measure">
        <button
          ref={buttonRef}
          type="button"
          aria-label="Measure"
          aria-pressed={armed}
          aria-haspopup="menu"
          aria-expanded={open}
          data-active={armed}
          data-tool="measure"
          onClick={() => setOpen((next) => !next)}
          className={TOOL_BUTTON}
        >
          {armed
            ? <ViewerToolIcon icon={activeTool} />
            : <MaskedToolIcon src="/survey-icons/tools/measure.svg" className="h-4 w-4" />}
        </button>
      </ToolButtonTooltip>
      {open ? (
        <>
          <DismissBarrier active insideRefs={[menuRef, buttonRef]} onDismiss={() => setOpen(false)} menu />
          <AnchoredLayer anchorRef={buttonRef}>
            {(side) => (
              <div
                ref={menuRef}
                role="listbox"
                aria-label="Measure"
                className="chrome-menu"
                data-side={side}
                style={{ "--chrome-menu-field-w": "230px", "--chrome-menu-row-h": "40px", "--chrome-menu-pad": "4px" } as CSSProperties}
              >
                {MEASURE_OPTIONS.map((option) => (
                  <MenuOption
                    key={option.id}
                    label={option.label}
                    active={activeTool === option.id}
                    sample={<ViewerToolIcon icon={option.id} />}
                    onPick={() => {
                      onPick(option.id);
                      setOpen(false);
                    }}
                  >
                    <span>{option.label}</span>
                    <kbd className="ml-auto font-sans text-[11px] text-[var(--text-3)]">Alt+Shift+{option.label[0]}</kbd>
                  </MenuOption>
                ))}
                <MenuOption
                  label="Page scale…"
                  active={false}
                  sample={<MaskedToolIcon src="/survey-icons/tools/ruler.svg" className="h-4 w-4" />}
                  onPick={() => {
                    setOpen(false);
                    window.dispatchEvent(new CustomEvent(MEASURE_SET_SCALE_EVENT, {
                      detail: { armLength: () => onPick("measure-length") },
                    }));
                  }}
                >
                  Page scale…
                </MenuOption>
              </div>
            )}
          </AnchoredLayer>
        </>
      ) : null}
    </>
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
  const { ref: toolRowRef, style: toolRowStyle } = useScrollEdgeFade();
  const selectedStrokeStyle = useSelectedStrokeStyle(
    activeViewer.walkthroughId,
    activeViewer.isActive,
  );
  const selection = useSelectionMode();
  const { hasPickedNode, setToolbarSlot } = useNodeSelectionToolbar();
  const selecting = activeTool === "select" || activeTool === "pan";
  const strokePicked = selecting && Boolean(selectedStrokeStyle);
  const nodePicked = selecting && hasPickedNode && !selectedStrokeStyle;
  const importedShapeTool = selecting && !nodePicked ? selection.importedShapeTool : null;
  const pickedTool = strokePicked && selectedStrokeStyle
    ? selectedStrokeStyle.textKind ?? (selectedStrokeStyle.shapeKind
        ? `shape-${selectedStrokeStyle.shapeKind}` : selectedStrokeStyle.kind)
    : importedShapeTool;
  const contextTool = VIEWER_TOOLS.find((tool) => tool.id === pickedTool)?.id ?? activeTool;
  const activeGroup = isShapeGroupTool(contextTool)
    ? "shapes"
    : DRAW_TOOLS.some((tool) => tool.id === contextTool)
      ? "draw"
      : TEXT_TOOLS.some((tool) => tool.id === contextTool)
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
  const selectedMode = SELECT_MODE_OPTIONS.find((option) => option.mode === selection.mode)!;
  const selectTool = {
    ...VIEWER_TOOLS.find((tool) => tool.id === "select")!,
    label: `${selectedMode.label}  ${selectedMode.hint}`,
  };
  const nodeTool = VIEWER_TOOLS.find((tool) => tool.id === "place-node")!;
  const drawTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastDrawTool) ?? DRAW_TOOLS[0];
  const shapeTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastShapeTool) ?? SHAPE_TOOLS[0];
  const textTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastTextTool) ?? TEXT_TOOLS[0];
  const activeFavorite = captureFavoriteToolPreset(
    activeTool,
    strokeStyles,
    selectedNodeTypeId,
    "active-tool-preview",
  );
  const activeToolIsPinned = favoriteTools.favorites.some((favorite) =>
    favoriteToolPresetMatches(favorite, activeFavorite),
  );

  const setTools =
    activeGroup === "draw"
      ? DRAW_TOOLS
      : activeGroup === "shapes"
        ? SHAPE_TOOLS
        : activeGroup === "text"
          ? TEXT_TOOLS
          : [];
  const annotationToolOn =
    activeTool === "pen" ||
    activeTool === "highlighter" ||
    activeTool === "eraser" ||
    activeTool === "text" ||
    activeTool === "callout" ||
    activeTool === "stamp" ||
    activeTool === "text-highlight" ||
    isShapeGroupTool(activeTool);
  const selectOptionsOn = activeTool === "select" && !strokePicked && !importedShapeTool;
  const selectionButtons = (
    <div data-select-mode-toggle="true" role="group" aria-label="Selection mode" className="flex items-center gap-1.5">
      {SELECT_MODE_OPTIONS.map((option) => (
        <ToolButtonTooltip key={option.mode} label={`${option.label}  ${option.hint}`}>
          <button
            type="button"
            aria-label={option.label}
            aria-pressed={selection.mode === option.mode}
            data-morph-icon={getSelectModeIconName(option.mode)}
            data-tool-switch="true"
            className={TOOL_BUTTON}
            onClick={() => selection.choose(option.mode)}
          >
            <MaskedToolIcon src={`/survey-icons/tools/${selectionModeIcons[option.mode]}.svg`} className="h-4 w-4" />
          </button>
        </ToolButtonTooltip>
      ))}
    </div>
  );
  // Survey's second bar: the settings of the armed tool or the picked mark.
  // It only shows when it has something to say.
  const isPhone = usePhoneWidth();
  const touchLasso = isPhone && selectOptionsOn && selection.mode === "lasso";
  const hasSubRow = touchLasso ||
    (!isReadonly && (annotationToolOn || strokePicked || nodePicked || activeGroup === "node"));
  const motionEnabled = activeViewer.isActive && !isPhone;
  const [toolSlot, setToolSlot] = useState<HTMLDivElement | null>(null);
  const [toolLayer, setToolLayer] = useState<HTMLDivElement | null>(null);
  const [settingsRow, setSettingsRow] = useState<HTMLDivElement | null>(null);
  const [settings, setSettings] = useState<HTMLDivElement | null>(null);
  const [settingsLayer, setSettingsLayer] = useState<HTMLDivElement | null>(null);
  useLoadoutTransition(toolSlot, toolLayer, motionEnabled);
  useRowCrossfade(settings, settingsLayer, motionEnabled);
  const { leaving, fading } = useLeavingRow(settingsRow, hasSubRow, motionEnabled);

  const subRow = hasSubRow || leaving ? (
    <div
      ref={setSettingsRow}
      data-testid="viewer-tool-subrow"
      className="relative flex h-9 min-w-0 items-center overflow-x-auto overflow-y-hidden border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <div ref={setSettings} className="mx-auto flex w-max shrink-0 items-center gap-1.5"
        style={fading ? { visibility: "hidden" } : undefined}>
        {touchLasso ? (
          <div role="group" aria-label="Lasso options" className="flex items-center gap-1.5">
            {(["add", "subtract"] as const).map((operation) => (
              <button key={operation} type="button" aria-pressed={selection.operation === operation}
                className="h-7 rounded-md px-2 text-xs capitalize hover:bg-[var(--hover)] aria-pressed:text-[var(--accent)]"
                onClick={() => selection.setOperation(selection.operation === operation ? "replace" : operation)}>
                {operation}
              </button>
            ))}
            <button type="button" className="h-7 rounded-md px-2 text-xs capitalize hover:bg-[var(--hover)]"
              onClick={() => selection.setLassoMode(cycleLassoMode(selection.lassoMode))}>
              {selection.lassoMode}
            </button>
          </div>
        ) : null}
        {activeGroup === "node" ? nodeDock : null}
        {nodePicked ? <div ref={setToolbarSlot} /> : null}
        {annotationToolOn ? (
          <AnnotationToolDock activeTool={activeTool as Parameters<typeof AnnotationToolDock>[0]["activeTool"]} placement="command-bar" />
        ) : null}
        {strokePicked && selectedStrokeStyle ? (
          <StrokeStyleFlyout
            activeTool={activeTool}
            activeWalkthroughId={activeViewer.walkthroughId}
            ownsActiveViewer={activeViewer.isActive}
            selectedStyle={selectedStrokeStyle}
          />
        ) : null}
      </div>
      <div ref={setSettingsLayer} aria-hidden="true" inert className="pointer-events-none absolute inset-0 flex items-center overflow-clip px-3" />
    </div>
  ) : null;

  return (
    <div
      data-testid="viewer-toolbar"
      data-readonly={isReadonly ? "true" : "false"}
      className="relative z-50 shrink-0 border-b border-[var(--border-1)] bg-[var(--bg-chrome)]"
    >
      <div className="grid h-9 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3">
        <div className="flex items-center">
          {!isReadonly ? (
            <UndoRedoControls
              walkthroughId={activeViewer.walkthroughId}
              ownsActiveViewer={activeViewer.isActive}
            />
          ) : null}
        </div>

        <div
          ref={toolRowRef}
          style={toolRowStyle}
          className="flex h-full min-w-0 items-center overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div
            data-testid="viewer-tool-row"
            className={`flex min-w-max items-center gap-1.5 ${isReadonly ? "mx-auto" : "viewer-tool-groups"}`}
          >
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
            {isReadonly && selectOptionsOn ? selectionButtons : null}
            {!isReadonly ? (
              <>
                <ToolbarToolButton
                  tool={nodeTool}
                  activeTool={activeTool}
                  onClick={handleClick}
                />
                <span className="chrome-divider" aria-hidden="true" />
                <ToolButtonTooltip label="Draw">
                  <button
                    type="button"
                    aria-label="Draw tools"
                    aria-pressed={activeGroup === "draw"}
                    onClick={() => handleClick(drawTool.id)}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="draw-group" />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Shapes">
                  <button
                    type="button"
                    aria-label="Shape tools"
                    aria-pressed={activeGroup === "shapes"}
                    onClick={() => handleClick(shapeTool.id)}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="shapes-group" />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Text">
                  <button
                    type="button"
                    aria-label="Text tools"
                    aria-pressed={activeGroup === "text"}
                    onClick={() => handleClick(textTool.id)}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="text-group" />
                  </button>
                </ToolButtonTooltip>
                <div className="relative flex shrink-0 items-center">
                  <div ref={setToolSlot} className="flex items-center gap-1.5">
                    {selectOptionsOn ? (
                      <>
                        <span className="chrome-divider" aria-hidden="true" />
                        {selectionButtons}
                      </>
                    ) : null}
                    {setTools.length > 0 ? (
                      <>
                        <span className="chrome-divider" aria-hidden="true" />
                        <div className="flex items-center gap-1.5" data-chrome-strip="true" data-testid="viewer-set-tools">
                          {setTools.map((tool) =>
                            tool.id === "measure-length" ? (
                              <MeasureMenuButton key="measure" activeTool={contextTool} onPick={handleClick} />
                            ) : (
                              <ToolbarToolButton
                                key={tool.id}
                                tool={tool}
                                activeTool={contextTool}
                                onClick={handleClick}
                              />
                            ),
                          )}
                          {activeGroup === "text" && insertImageOn && activeViewer.walkthroughId ? (
                            <ToolButtonTooltip label="Image">
                              <button
                                type="button"
                                aria-label="Add an image"
                                onClick={() => {
                                  if (activeViewer.walkthroughId) pickImageToInsert(activeViewer.walkthroughId);
                                }}
                                className={TOOL_BUTTON}
                              >
                                <MaskedToolIcon src="/survey-icons/tools/image.svg" className="h-4 w-4" />
                              </button>
                            </ToolButtonTooltip>
                          ) : null}
                        </div>
                      </>
                    ) : null}
                  </div>
                  <div ref={setToolLayer} aria-hidden="true" inert className="pointer-events-none absolute inset-0 flex items-center" />
                </div>
                <span className="chrome-divider" aria-hidden="true" />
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
                    className={TOOL_BUTTON}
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
                    className={TOOL_BUTTON}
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
    <div className="flex items-center gap-1.5">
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
              className={TOOL_BUTTON}
            >
{/* Survey's undo and redo glyphs, drawn the way Survey turns them. */}
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="h-3.5 w-3.5"
                style={{ transform: "rotate(180deg) scaleX(-1)" }}
              >
                <g transform={direction === "undo" ? "translate(0.5 1.5)" : "translate(-0.5 1.5)"}>
                  <path
                    d={
                      direction === "undo"
                        ? "M9 14H14C17.3137 14 20 11.3137 20 8C20 4.68629 17.3137 2 14 2H9"
                        : "M15 14H10C6.68629 14 4 11.3137 4 8C4 4.68629 6.68629 2 10 2H15"
                    }
                    {...lineAttrs()}
                  />
                  <path
                    d={direction === "undo" ? "M9 14V19L3 14L9 9V14Z" : "M15 14V19L21 14L15 9V14Z"}
                    {...lineAttrs()}
                    fill="currentColor"
                  />
                </g>
              </svg>
            </button>
          </ToolButtonTooltip>
        );
      })}
    </div>
  );
}

/** The picked mark's settings, in the same pills the tool bar uses. */
function StrokeStyleFlyout({
  activeWalkthroughId,
  ownsActiveViewer,
  selectedStyle,
}: {
  activeTool: ToolId;
  activeWalkthroughId: string | null;
  ownsActiveViewer: boolean;
  selectedStyle: WalkthroughStrokeSelectionStyle;
}) {
  const hatchOn = useWebFeatureOn("hatch-fill");
  const curveOn = useWebFeatureOn("spline-polyline");
  const applyInk = (patch: WalkthroughStrokeStylePatch) => {
    if (ownsActiveViewer && activeWalkthroughId) {
      dispatchWalkthroughEvent("walkthrough.stroke.style.requested", {
        walkthroughId: activeWalkthroughId,
        patch,
      });
    }
  };
  const shapeTool = selectedStyle.shapeKind ? `shape-${selectedStyle.shapeKind}` : null;
  const fillable = Boolean(shapeTool && FILL_TOOLS.has(shapeTool) && !selectedStyle.measure);
  const colourTool =
    selectedStyle.kind === "highlighter"
      ? "highlighter"
      : fillable && shapeTool
        ? shapeTool
        : selectedStyle.textKind ?? shapeTool ?? "pen";

  return (
    <div
      data-testid="stroke-style-panel"
      data-panel-tool="select"
      className="flex items-center gap-1.5"
    >
      <ColourCluster
        tool={colourTool}
        color={selectedStyle.color}
        opacity={selectedStyle.opacity ?? 1}
        fillColor={fillable ? selectedStyle.fillColor : undefined}
        fillOpacity={fillable ? selectedStyle.fillOpacity ?? DEFAULT_FILL_OPACITY : undefined}
        hasFill={fillable}
        swatch={fillable}
        firstPreset={selectedStyle.textKind ? "none" : undefined}
        onChange={(change) => {
          const patch: WalkthroughStrokeStylePatch = {};
          if (change.color) patch.color = change.color.toLowerCase();
          if (change.opacity !== undefined) patch.opacity = change.opacity;
          if (change.fillColor !== undefined) patch.fillColor = change.fillColor;
          if (change.fillOpacity !== undefined) patch.fillOpacity = Math.max(0.05, change.fillOpacity);
          applyInk(patch);
        }}
      />
      <span className="chrome-divider" aria-hidden="true" />
      {selectedStyle.textKind ? (
        <FontPill
          format={selectedStyle.textFormat}
          onChange={(textFormat) => applyInk({ textFormat })}
        />
      ) : null}
      <WidthPill
        value={selectedStyle.widthPx}
        onChange={(widthPx) => applyInk({ widthPx })}
        label={selectedStyle.textKind ? "Font size" : "Width"}
      />
      {selectedStyle.shapeKind ? (
        <>
          <StyleControl
            value={selectedStyle.lineStyle ?? "solid"}
            onChange={(lineStyle) => applyInk({ lineStyle })}
            placement="command-bar"
            allowCloud={!selectedStyle.measure && Boolean(shapeTool && CLOUD_TOOLS.has(shapeTool))}
          />
          {selectedStyle.lineStyle === "cloud" ? (
            <CloudBumpControl
              value={selectedStyle.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY}
              onChange={(cloudIntensity) => applyInk({ cloudIntensity })}
            />
          ) : null}
          {fillable && hatchOn ? (
            <HatchControl
              value={selectedStyle.hatch ?? "none"}
              onChange={(hatch) => applyInk({ hatch })}
            />
          ) : null}
          {selectedStyle.shapeKind === "polyline" && !selectedStyle.measure && curveOn ? (
            <CurveControl
              value={selectedStyle.curved === true}
              onChange={(curved) => applyInk({ curved })}
            />
          ) : null}
          {selectedStyle.shapeKind === "line" || selectedStyle.shapeKind === "arrow" || selectedStyle.shapeKind === "polyline" ? (
            <EndsPill
              start={selectedStyle.startArrowhead ?? "none"}
              end={selectedStyle.endArrowhead ?? "none"}
              onChange={(side, head) => applyInk(side === "start" ? { startArrowhead: head } : { endArrowhead: head })}
            />
          ) : null}
        </>
      ) : null}
      {selectedStyle.textKind ? (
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
          if (detail.walkthroughId !== walkthroughId) return;
          setSelectionState({
            walkthroughId: detail.walkthroughId,
            style: detail.selection,
          });
        },
      ),
    [walkthroughId],
  );
  return isActive &&
    walkthroughId &&
    selectionState?.walkthroughId === walkthroughId
    ? selectionState.style
    : null;
}
