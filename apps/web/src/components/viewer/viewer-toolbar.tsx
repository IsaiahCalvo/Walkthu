"use client";

import useLoadoutTransition, { useLeavingRow, useRowCrossfade } from "@/vendor/survey-viewer/src/hooks/useLoadoutTransition.js";
import { useSelectionMode } from "./selection/selection-mode";
import { cycleLassoMode } from "@/vendor/survey-selection/lassoGeometry";
import { SELECT_MODE_OPTIONS, getSelectModeIconName } from "@/vendor/survey-selection/selectModes";
import { useNodeSelectionToolbar } from "./pin-layer/node-selection-toolbar-context";
import { usePhoneWidth } from "./use-phone-width";
import { useSubRowExitGhost } from "./use-sub-row-exit-ghost";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { pickImageToInsert } from "@/lib/inserted-image";
import { PenTypeMenu } from "./pen-type-picker";
import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
  type WalkthroughStrokeSelectionStyle,
  type WalkthroughStrokeStylePatch,
} from "@/lib/walkthrough-events";
import { useViewerActiveState } from "./viewer-active-state";
import { getStrokeStyleStore, useStrokeStyles } from "./stroke-layer/stroke-style-store";
import { useIsReadonly } from "./viewer-mode";
import { revealRailTools, revealToolStrip, useScrollEdgeFade } from "./use-scroll-edge-fade";
import { usePhoneHeaderFit } from "./use-phone-header-fit";
import "./phone-rail.css";
import type { ShapeToolId } from "./stroke-layer/shape-geometry";
import {
  onAnnotationHistoryState,
  requestAnnotationHistory,
  type UndoRedoAvailability,
} from "./stroke-layer/undo-command-bus";
import {
  PhoneToolSheet,
  pickedToolSheetBinding,
  useArmedToolSheetBinding,
  type ToolSheetTab,
} from "./phone-tool-sheet";
import {
  AnnotationToolDock,
  toolHasMoreSettings,
  CLOUD_TOOLS,
  FILL_TOOLS,
  CurveControl,
  HatchControl,
  CloudBumpControl,
  StyleControl,
  FontPill,
  TextFormatControl,
} from "./annotation-tool-dock";
import { TOP_BAR_BUTTON } from "./top-bar-button";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import { TEXT_FONT_SIZE_PRESETS } from "@/lib/text-format";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import { CalloutHeadPill, ColourCluster, EndsPill, OpacityPill, WidthPill } from "./markup-style-controls";
import { DEFAULT_FILL_OPACITY } from "./stroke-layer/shape-geometry";
import { isShapeTool } from "./stroke-layer/shape-geometry";
import { isPathTool, type PathToolId } from "./stroke-layer/path-tool";
import { MEASURE_SET_SCALE_EVENT, isMeasureTool, type MeasureToolId } from "./stroke-layer/measure-tool";
import { arrangeDrawTools, placeRuler } from "./suite-tool-groups";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { useMarkupsSnapshot } from "./markups/markups-store";
import { isPickedLine, showsFillOpacity, type OpacityChannel } from "./suite-opacity";
import { setLaserOn, toggleLaser, useLaserOn } from "./laser-switch";
import { toggleRuler, useRulerOn } from "./ruler";
import { toolIconMask } from "./survey-tool-icons";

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
  { id: "measure-angle", icon: "measure-angle", label: "Measure angle", ariaLabel: "Measure angle tool" },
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
  /**
   * Phone: the left rail's tool column (floor-rail.tsx). Given, the tools
   * leave the top bar for the rail, as Survey's phone rail holds them, and
   * the top bar keeps only its own row (history, pages, recording).
   */
  phoneToolRail?: HTMLElement | null;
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
        mask: toolIconMask(src),
        maskMode: "alpha",
        WebkitMask: toolIconMask(src),
      }}
    />
  );
}

/** Survey's own tool glyphs (public/survey-icons/tools), at Survey's 16px. */
type GroupIconName =
  | "draw-group"
  | "shapes-group"
  | "text-group"
  | "measure-group"
  | "insert-group";

const SURVEY_TOOL_ICON: Partial<Record<IconName | GroupIconName, string>> = {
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
  "measure-group": "measure-group",
  "insert-group": "insert-group",
};

export function ViewerToolIcon({
  icon,
}: {
  icon: IconName | GroupIconName;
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
    case "measure-angle":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
          <path d="M4 19H20M4 19L16 5" {...lineAttrs()} />
          <path d="M12.5 19A8.5 8.5 0 0 0 9.6 12.6" {...lineAttrs()} />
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
  return isShapeTool(tool) || isPathTool(tool);
}
const SHAPE_TOOLS = VIEWER_TOOLS.filter((tool) => isShapeGroupTool(tool.id));
const TEXT_TOOLS = VIEWER_TOOLS.filter((tool) =>
  (["text", "callout", "text-highlight"] as ToolId[]).includes(tool.id),
);
const MEASURE_TOOLS = VIEWER_TOOLS.filter((tool) => isMeasureTool(tool.id));
const INSERT_TOOLS = VIEWER_TOOLS.filter((tool) =>
  (["stamp"] as ToolId[]).includes(tool.id),
);

const TEXT_MARKUP_BUTTONS: Array<{
  kind: "highlight" | "underline" | "squiggly" | "strikeout";
  label: string;
  ariaLabel: string;
  icon: string;
}> = [
  {
    kind: "highlight",
    label: "Highlight text",
    ariaLabel: "Highlight text tool",
    icon: "highlight-text",
  },
  {
    kind: "underline",
    label: "Underline text",
    ariaLabel: "Underline text tool",
    icon: "text-underline",
  },
  {
    kind: "squiggly",
    label: "Squiggly text",
    ariaLabel: "Squiggly text tool",
    icon: "text-squiggly",
  },
  {
    kind: "strikeout",
    label: "Strikethrough text",
    ariaLabel: "Strikethrough text tool",
    icon: "text-strikeout",
  },
];

// Which side a tool's tip opens on: below the top bar's row, to the right of
// the phone rail's column, where a tip below would cover the next tool.
const ToolTipSide = createContext<"below" | "right">("below");

function ToolButtonTooltip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const side = useContext(ToolTipSide);
  // The app's one tooltip (lib/tooltip-host.ts) reads data-tip.
  return (
    <span className="inline-flex shrink-0" data-tip={label} data-tip-side={side}>
      {children}
    </span>
  );
}

/**
 * Survey's tool button: 28px square, 6px corners, a 16px glyph. The chosen
 * tool is a coral glyph on no fill, as Survey draws it.
 */
const TOOL_BUTTON = TOP_BAR_BUTTON;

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
  activeTool: ToolId | null;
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

/**
 * Nightly "suite-match": the Laser pointer and Ruler switches, moved from the
 * left rail into the Draw and Measure rows as Survey has them
 * (suite-tool-groups.ts). A switch, not a tool: it turns on and off and
 * never changes the armed tool. The layers stay on the rail.
 */
type SuiteSwitchId = "laser" | "ruler";

function SuiteSwitchButton({ id, on }: { id: SuiteSwitchId; on: boolean }) {
  const isLaser = id === "laser";
  const label = isLaser ? "Laser pointer" : "Ruler";
  const tip = isLaser
    ? on ? "Put the laser down (Esc)" : "Laser pointer"
    : on ? "Put the ruler away" : "Ruler";
  return (
    <ToolButtonTooltip label={tip}>
      <button
        type="button"
        data-tool-switch="true"
        data-suite-switch={id}
        data-testid={isLaser ? "laser-pointer-toggle" : "ruler-toggle"}
        aria-label={label}
        aria-pressed={on}
        data-active={on}
        onClick={isLaser ? toggleLaser : toggleRuler}
        className={TOOL_BUTTON}
      >
        {isLaser ? (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <circle cx="12" cy="12" r="3" fill={on ? "currentColor" : "none"} />
            <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
          </svg>
        ) : (
          <MaskedToolIcon src="/survey-icons/tools/ruler.svg" className="h-4 w-4" />
        )}
      </button>
    </ToolButtonTooltip>
  );
}

type SetRowEntry =
  | { id: string; kind: "tool"; tool: (typeof VIEWER_TOOLS)[number] }
  | { id: SuiteSwitchId; kind: "switch" }
  | { id: "measure-scale"; kind: "scale" };

export function ViewerToolbar({
  activeTool,
  onToolChange,
  actions,
  nodeDock,
  subRowPortalTarget,
  phoneToolRail,
}: Props) {
  const isReadonly = useIsReadonly();
  const activeViewer = useViewerActiveState();
  const insertImageOn = useWebFeatureOn("insert-image");
  // Nightly "suite-match": Survey's Draw order, the Laser pointer after the
  // Eraser and the Ruler last in Measure (suite-tool-groups.ts).
  const suiteMatch = useWebFeatureOn("suite-match");
  const laserFlagOn = useWebFeatureOn("laser-pointer");
  const rulerFlagOn = useWebFeatureOn("ruler");
  const laserOn = useLaserOn();
  const rulerOn = useRulerOn();
  const strokeStyles = useStrokeStyles();
  const [lastDrawTool, setLastDrawTool] = useState<ToolId>("pen");
  const [lastShapeTool, setLastShapeTool] = useState<ToolId>("shape-rect");
  const [lastTextTool, setLastTextTool] = useState<ToolId>("text");
  const [lastMeasureTool, setLastMeasureTool] = useState<ToolId>("measure-length");
  const [lastInsertTool, setLastInsertTool] = useState<ToolId>("stamp");
  // Phone with the rail's column: the tools scroll up and down there.
  const railColumn = usePhoneWidth() && Boolean(phoneToolRail);
  const { ref: toolRowRef, style: toolRowStyle } = useScrollEdgeFade(railColumn ? "y" : "x");
  const selectedStrokeStyle = useSelectedStrokeStyle(
    activeViewer.walkthroughId,
    activeViewer.isActive,
  );
  const markups = useMarkupsSnapshot(activeViewer.walkthroughId ?? "");
  const pickedMarks = useMemo(() => !suiteMatch || markups.selectedIds.size === 0
    ? []
    : Object.values(markups.annotationsByPage).flat().filter((mark) => markups.selectedIds.has(mark.id)),
  [markups.annotationsByPage, markups.selectedIds, suiteMatch]);
  const opacityMarks = pickedMarks.filter(({ id, stroke }) =>
    !id.startsWith("optimistic-") && !stroke.locked && !stroke.measure && !stroke.text && !stroke.textMarkup && !stroke.image);
  const multiOpacity = suiteMatch && pickedMarks.length > 1 && opacityMarks.length > 0;
  const selection = useSelectionMode();
  const { hasPickedNode, setToolbarSlot } = useNodeSelectionToolbar();
  const selecting = activeTool === "select" || activeTool === "pan";
  // A saved text box open for typing takes the row's style even with the Text
  // tool on: that box is what the user sees Bold on.
  const editingText = Boolean(selectedStrokeStyle?.editing);
  const strokePicked = (selecting && (Boolean(selectedStrokeStyle) || multiOpacity)) || editingText;
  const nodePicked = selecting && hasPickedNode && !strokePicked;
  const importedShapeTool = selecting && !nodePicked ? selection.importedShapeTool : null;
  const pickedTool = strokePicked && selectedStrokeStyle
    ? selectedStrokeStyle.measure
      ? selectedStrokeStyle.shapeKind === "polygon"
        ? "measure-area"
        : selectedStrokeStyle.shapeKind === "polyline"
          ? "measure-perimeter"
          : "measure-length"
      : selectedStrokeStyle.textKind ?? (selectedStrokeStyle.shapeKind
          ? `shape-${selectedStrokeStyle.shapeKind}` : selectedStrokeStyle.kind)
    : importedShapeTool;
  const contextTool = VIEWER_TOOLS.find((tool) => tool.id === pickedTool)?.id ?? activeTool;
  const activeGroup = isMeasureTool(contextTool)
    ? "measure"
    : INSERT_TOOLS.some((tool) => tool.id === contextTool)
      ? "insert"
      : isShapeGroupTool(contextTool)
        ? "shapes"
        : DRAW_TOOLS.some((tool) => tool.id === contextTool)
          ? "draw"
          : TEXT_TOOLS.some((tool) => tool.id === contextTool)
            ? "text"
            : activeTool === "place-node"
              ? "node"
              : null;

  // A pick opens its own tools' row, but only the tool in hand lights up, as in Survey.
  const groupLit = contextTool === activeTool;

  // The laser catches every press on the plan, so picking a tool, by any way
  // or the same one again (handleClick), puts it down, as Survey's.
  const laserToolRef = useRef(activeTool);
  useEffect(() => {
    if (laserToolRef.current === activeTool) return;
    laserToolRef.current = activeTool;
    setLaserOn(false);
  }, [activeTool]);

  function handleClick(toolId: ToolId) {
    setLaserOn(false);
    if (isReadonly && !READONLY_VISIBLE_TOOLS.has(toolId)) {
      console.warn("[share:readonly-mutation-blocked]", {
        attemptedAction: `tool:${toolId}`,
      });
      return;
    }
    if (DRAW_TOOLS.some((tool) => tool.id === toolId)) setLastDrawTool(toolId);
    if (isShapeGroupTool(toolId)) setLastShapeTool(toolId);
    if (TEXT_TOOLS.some((tool) => tool.id === toolId)) setLastTextTool(toolId);
    if (isMeasureTool(toolId)) setLastMeasureTool(toolId);
    if (INSERT_TOOLS.some((tool) => tool.id === toolId)) setLastInsertTool(toolId);
    onToolChange(toolId);
  }

  function handleTextMarkupPick(kind: "highlight" | "underline" | "squiggly" | "strikeout") {
    if (isReadonly) return;
    getStrokeStyleStore().setToolStyle("text-highlight", {
      textMarkupKind: kind === "highlight" ? undefined : kind,
    });
    handleClick("text-highlight");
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
  const measureTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastMeasureTool) ?? MEASURE_TOOLS[0];
  const insertTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastInsertTool) ?? INSERT_TOOLS[0];

  const setTools =
    activeGroup === "draw"
      ? DRAW_TOOLS
      : activeGroup === "shapes"
        ? SHAPE_TOOLS
        : activeGroup === "text"
          ? TEXT_TOOLS
          : activeGroup === "measure"
            ? MEASURE_TOOLS
            : activeGroup === "insert"
              ? INSERT_TOOLS
              : [];
  const activeTextMarkupKind = strokeStyles.highlighter.textMarkupKind ?? "highlight";
  const annotationToolOn = !editingText && !laserOn && (
    activeTool === "pen" ||
    activeTool === "highlighter" ||
    activeTool === "eraser" ||
    activeTool === "text" ||
    activeTool === "callout" ||
    activeTool === "stamp" ||
    activeTool === "text-highlight" ||
    isShapeGroupTool(activeTool) ||
    isMeasureTool(activeTool)
  );
  const selectOptionsOn = activeTool === "select" && !strokePicked && !importedShapeTool;
  const selectionButtons = (
    <div data-select-mode-toggle="true" role="group" aria-label="Selection mode" className="flex items-center gap-1.5">
      {SELECT_MODE_OPTIONS.map((option) => (
        <ToolButtonTooltip key={option.mode} label={`${option.label}  ${option.hint}`}>
          <button
            type="button"
            aria-label={option.label}
            aria-pressed={selection.mode === option.mode}
            data-active={selection.mode === option.mode}
            data-select-mode={option.mode}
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
  const pageScaleButton = (
    <ToolButtonTooltip label="Page scale…">
      <button
        type="button"
        aria-label="Page scale…"
        data-tool="measure-scale"
        onClick={() => {
          window.dispatchEvent(
            new CustomEvent(MEASURE_SET_SCALE_EVENT, {
              detail: { armLength: () => handleClick("measure-length") },
            }),
          );
        }}
        className={TOOL_BUTTON}
      >
        <MaskedToolIcon src="/survey-icons/tools/measure-scale.svg" className="h-4 w-4" />
      </button>
    </ToolButtonTooltip>
  );
  const suiteSetRow = (entries: readonly SetRowEntry[]) =>
    entries.map((entry) =>
      entry.kind === "switch" ? (
        <SuiteSwitchButton key={entry.id} id={entry.id} on={entry.id === "laser" ? laserOn : rulerOn} />
      ) : entry.kind === "scale" ? (
        <Fragment key={entry.id}>{pageScaleButton}</Fragment>
      ) : (
        <ToolbarToolButton key={entry.id} tool={entry.tool} activeTool={laserOn ? null : activeTool} onClick={handleClick} />
      ),
    );
  // Survey's second bar: the settings of the armed tool or the picked mark.
  // It only shows when it has something to say.
  const isPhone = usePhoneWidth();
  // Phone: the tools stand in a column in the left rail (Survey's rail).
  const toolsInRail = isPhone && Boolean(phoneToolRail);
  // Survey's one-row phone header: the pages move to their own row only
  // when they have no room between the two sides (use-phone-header-fit.ts).
  const [headerGrid, setHeaderGrid] = useState<HTMLDivElement | null>(null);
  usePhoneHeaderFit(headerGrid, toolsInRail);
  const touchLasso = isPhone && selectOptionsOn && selection.mode === "lasso";
  const hasSubRow = touchLasso ||
    (!isReadonly && (annotationToolOn || strokePicked || nodePicked || activeGroup === "node"));
  const motionEnabled = activeViewer.isActive && !isPhone;
  const [toolSlot, setToolSlot] = useState<HTMLDivElement | null>(null);
  const [toolLayer, setToolLayer] = useState<HTMLDivElement | null>(null);
  const [settingsRow, setSettingsRow] = useState<HTMLDivElement | null>(null);
  // The options row scrolls sideways on a phone too: fade the side that
  // still hides options, as the tool row does (#520).
  const { ref: settingsFadeRef, style: settingsFadeStyle } = useScrollEdgeFade();
  const setSettingsRowRef = useCallback((node: HTMLDivElement | null) => {
    setSettingsRow(node);
    settingsFadeRef(node);
  }, [settingsFadeRef]);
  const [settings, setSettings] = useState<HTMLDivElement | null>(null);
  const [settingsLayer, setSettingsLayer] = useState<HTMLDivElement | null>(null);
  useLoadoutTransition(toolSlot, toolLayer, motionEnabled);
  useRowCrossfade(settings, settingsLayer, motionEnabled);
  const { leaving, fading } = useLeavingRow(settingsRow, hasSubRow, motionEnabled);
  // Phone: the row drops in from under the header and slides back up when it
  // goes (markup-chrome.css); the desktop row fades in place instead.
  useSubRowExitGhost(settingsRow, hasSubRow, activeViewer.isActive && isPhone);

  // Survey's phone strip (MobilePdfViewerChrome.jsx MobileToolProperties):
  // the armed tool's colour and width stay on the strip, and "…" at its end
  // opens every setting of that tool in a bottom sheet, so the strip never
  // scrolls sideways. The sheet closes when the tool changes.
  // The sheet is Survey's tool sheet (phone-tool-sheet.tsx): the tool's name
  // as its title, a preview, then colour, opacity, width and the rest as
  // 44px rows. A picked mark opens the same sheet, bound to the mark.
  const dockTool = activeTool as Parameters<typeof AnnotationToolDock>[0]["activeTool"];
  const phonePickedOn = isPhone && strokePicked && Boolean(selectedStrokeStyle) && !annotationToolOn;
  const phoneMoreOn = isPhone && ((annotationToolOn && toolHasMoreSettings(dockTool)) || phonePickedOn);
  const sheetTool = phonePickedOn ? (pickedTool ?? "pen") : activeTool;
  const [moreFor, setMoreFor] = useState<string | null>(null);
  const [sheetTab, setSheetTab] = useState<ToolSheetTab>("shape");
  const moreOpen = phoneMoreOn && moreFor === sheetTool;
  const toolName = VIEWER_TOOLS.find((tool) => tool.id === sheetTool)?.label ?? "this tool";
  const moreLabel = `More settings for ${toolName}`;
  const armedSheet = useArmedToolSheetBinding(activeTool);
  const applyPickedInk = (patch: WalkthroughStrokeStylePatch) => {
    if (activeViewer.isActive && activeViewer.walkthroughId) {
      dispatchWalkthroughEvent("walkthrough.stroke.style.requested", {
        walkthroughId: activeViewer.walkthroughId,
        patch,
      });
    }
  };
  const sheetBinding = phonePickedOn && selectedStrokeStyle
    ? pickedToolSheetBinding(selectedStrokeStyle, sheetTool, applyPickedInk, opacityMarks.length > 0)
    : armedSheet;
  const openSheet = (tab: ToolSheetTab) => {
    setSheetTab(tab);
    setMoreFor(sheetTool);
  };
  const sheetIsText = sheetTool === "text" || sheetTool === "callout";
  const moreSheet = phoneMoreOn && typeof document !== "undefined"
    ? createPortal(
        <PhoneToolSheet
          open={moreOpen}
          onClose={() => setMoreFor(null)}
          title={toolName}
          binding={sheetBinding}
          tab={sheetTab}
          onTab={setSheetTab}
        />,
        document.body,
      )
    : null;

  useEffect(() => {
    // Finishing a tool (including Escape) removes its buttons. Bring Pan and
    // Select back instead of leaving the row at its old, now empty end.
    if (!isPhone || activeGroup || !toolSlot) return;
    const row = toolSlot.closest<HTMLElement>(".viewer-tool-row-scroller");
    if (row) row.scrollLeft = 0;
  }, [isPhone, activeGroup, toolSlot]);
  // The rail column holds Pan, Select and the groups above the open group's
  // tools, so nothing needs bringing back there.

  function openGroup(tool: ToolId, button: HTMLButtonElement, keyboard: boolean) {
    handleClick(tool);
    if (!isPhone || !toolSlot) return;
    // The new buttons follow all five group icons, often past the phone's
    // right edge. Only reveal them on a deliberate group pick, never when
    // selecting a mark changes the toolbar in the background.
    requestAnimationFrame(() => {
      if (!button.isConnected || button.getAttribute("aria-pressed") !== "true") return;
      const row = toolSlot.closest<HTMLElement>(".viewer-tool-row-scroller");
      const strip = toolSlot.querySelector<HTMLElement>("[data-chrome-strip]");
      const active = strip?.querySelector<HTMLElement>('button[aria-pressed="true"]') ?? strip?.querySelector("button");
      if (!row || !strip || !active) return;
      if (toolsInRail) revealRailTools(row, toolSlot, active);
      else revealToolStrip(row, toolSlot, active);
      if (keyboard) active.focus({ preventScroll: true });
    });
  }

  const toolRow = (
        <div
          ref={toolRowRef}
          style={toolRowStyle}
          className={toolsInRail
            ? "viewer-tool-row-scroller viewer-tool-row-scroller--rail flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto overflow-x-hidden overscroll-y-contain py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            : "viewer-tool-row-scroller flex h-full min-w-0 items-center overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"}
        >
          <div
            data-testid="viewer-tool-row"
            className={`flex items-center viewer-tool-groups${toolsInRail ? " flex-col gap-0" : " min-w-max gap-1.5"}${isReadonly ? " viewer-tool-groups--readonly" : ""}`}
          >
            <ToolbarToolButton
              tool={panTool}
              activeTool={activeTool}
              onClick={handleClick}
            />
            <ToolbarToolButton
              tool={selectTool}
              activeTool={activeTool}
              onClick={(toolId) => {
                if (selection.mode === "text") {
                  selection.choose("rectangle");
                  return;
                }
                handleClick(toolId);
              }}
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
                    aria-pressed={groupLit && activeGroup === "draw"}
                    onClick={(event) => openGroup(drawTool.id, event.currentTarget, event.detail === 0)}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="draw-group" />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Shapes">
                  <button
                    type="button"
                    aria-label="Shape tools"
                    aria-pressed={groupLit && activeGroup === "shapes"}
                    onClick={(event) => openGroup(shapeTool.id, event.currentTarget, event.detail === 0)}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="shapes-group" />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Text">
                  <button
                    type="button"
                    aria-label="Text tools"
                    aria-pressed={groupLit && activeGroup === "text"}
                    onClick={(event) => openGroup(textTool.id, event.currentTarget, event.detail === 0)}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="text-group" />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Measure">
                  <button
                    type="button"
                    aria-label="Measure tools"
                    aria-pressed={groupLit && activeGroup === "measure"}
                    onClick={(event) => openGroup(measureTool.id, event.currentTarget, event.detail === 0)}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="measure-group" />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Insert">
                  <button
                    type="button"
                    aria-label="Insert tools"
                    aria-pressed={groupLit && activeGroup === "insert"}
                    onClick={(event) => openGroup(insertTool.id, event.currentTarget, event.detail === 0)}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="insert-group" />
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
                        {isPhone && !toolsInRail ? (
                          <button type="button" aria-label="Back to tool groups"
                            className={`${TOOL_BUTTON} sticky left-0 z-10 bg-[var(--bg-chrome)]`}
                            onClick={(event) => {
                              const row = event.currentTarget.closest<HTMLElement>(".viewer-tool-row-scroller");
                              if (!row) return;
                              row.scrollLeft = 0;
                              if (event.detail === 0) row.querySelector("button")?.focus({ preventScroll: true });
                            }}>
                            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none">
                              <path d="M11 3.5 5.5 9l5.5 5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </button>
                        ) : null}
                        <span className="chrome-divider" aria-hidden="true" />
                        <div className="flex items-center gap-1.5" data-chrome-strip="true" data-testid="viewer-set-tools">
                          {/* Survey's Insert row puts Image before Stamp (toolbarRows.js FIVE_GROUP_INSERT_IDS). */}
                          {activeGroup === "insert" && insertImageOn && activeViewer.walkthroughId ? (
                            <ToolButtonTooltip label="Image">
                              <button
                                type="button"
                                aria-label="Add an image"
                                onClick={() => {
                                  // A chosen picture leaves Stamp (or any tool) for Select, so
                                  // the next click picks the picture, never stamps (#801).
                                  if (activeViewer.walkthroughId) {
                                    pickImageToInsert(activeViewer.walkthroughId, () => handleClick("select"));
                                  }
                                }}
                                className={TOOL_BUTTON}
                              >
                                <MaskedToolIcon src="/survey-icons/tools/image.svg" className="h-4 w-4" />
                              </button>
                            </ToolButtonTooltip>
                          ) : null}
                          {activeGroup === "text" ? (
                            <>
                              {setTools
                                .filter((tool) => tool.id !== "text-highlight")
                                .map((tool) => (
                                  <ToolbarToolButton
                                    key={tool.id}
                                    tool={tool}
                                    activeTool={activeTool}
                                    onClick={handleClick}
                                  />
                                ))}
                              {TEXT_MARKUP_BUTTONS.map((button) => {
                                const isActive =
                                  activeTool === "text-highlight" &&
                                  activeTextMarkupKind === button.kind;
                                return (
                                  <ToolButtonTooltip key={button.kind} label={button.label}>
                                    <button
                                      type="button"
                                      onClick={() => handleTextMarkupPick(button.kind)}
                                      data-tool={button.kind === "highlight" ? "text-highlight" : `text-${button.kind}`}
                                      aria-pressed={isActive}
                                      data-active={isActive}
                                      aria-label={button.ariaLabel}
                                      className={TOOL_BUTTON}
                                    >
                                      <MaskedToolIcon
                                        src={`/survey-icons/tools/${button.icon}.svg`}
                                        className="h-4 w-4"
                                      />
                                    </button>
                                  </ToolButtonTooltip>
                                );
                              })}
                            </>
                          ) : suiteMatch && (activeGroup === "draw" || activeGroup === "measure") ? null : (
                            setTools.map((tool) => (
                              <ToolbarToolButton
                                key={tool.id}
                                tool={tool}
                                activeTool={activeTool}
                                onClick={handleClick}
                              />
                            ))
                          )}
                          {suiteMatch && activeGroup === "draw"
                            ? suiteSetRow(
                                arrangeDrawTools<SetRowEntry>(
                                  [
                                    ...setTools.map((tool) => ({ id: tool.id, kind: "tool" as const, tool })),
                                    ...(laserFlagOn ? [{ id: "laser" as const, kind: "switch" as const }] : []),
                                  ],
                                  { suiteMatch },
                                ),
                              )
                            : null}
                          {suiteMatch && activeGroup === "measure"
                            ? suiteSetRow(
                                placeRuler<SetRowEntry>(
                                  [
                                    ...setTools.map((tool) => ({ id: tool.id, kind: "tool" as const, tool })),
                                    { id: "measure-scale", kind: "scale" },
                                  ],
                                  rulerFlagOn ? { id: "ruler", kind: "switch" } : null,
                                ),
                              )
                            : null}
                          {activeGroup === "measure" && !suiteMatch ? pageScaleButton : null}
                        </div>
                      </>
                    ) : null}
                  </div>
                  <div ref={setToolLayer} aria-hidden="true" inert className="pointer-events-none absolute inset-0 flex items-center" />
                </div>
              </>
            ) : null}
          </div>
        </div>
  );

  const subRow = hasSubRow || leaving ? (
    <div
      ref={setSettingsRowRef}
      style={settingsFadeStyle}
      // Its tools glide to the row's new middle when a side panel opens;
      // while they fit, the row lets them show past its new end meanwhile.
      data-panel-glide-unclip
      data-testid="viewer-tool-subrow"
      className="relative flex h-9 min-w-0 items-center overflow-x-auto overflow-y-hidden border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden phone:h-12 phone:px-2 pointer-coarse:h-12"
    >
      <div ref={setSettings} data-panel-glide="move" className="mx-auto flex w-max shrink-0 items-center gap-1.5"
        style={fading ? { visibility: "hidden" } : undefined}>
        {touchLasso ? (
          <div role="group" aria-label="Lasso options" className="flex items-center gap-1.5">
            {(["add", "subtract"] as const).map((operation) => (
              <button key={operation} type="button" aria-pressed={selection.operation === operation}
                className="h-7 rounded-md px-2 text-xs capitalize hover:bg-[var(--hover)] aria-pressed:text-[var(--accent)] phone:h-11 phone:min-w-[44px] pointer-coarse:h-11 pointer-coarse:min-w-[44px]"
                onClick={() => selection.setOperation(selection.operation === operation ? "replace" : operation)}>
                {operation}
              </button>
            ))}
            <button type="button" className="h-7 rounded-md px-2 text-xs capitalize hover:bg-[var(--hover)] phone:h-11 phone:min-w-[44px] pointer-coarse:h-11 pointer-coarse:min-w-[44px]"
              onClick={() => selection.setLassoMode(cycleLassoMode(selection.lassoMode))}>
              {selection.lassoMode}
            </button>
          </div>
        ) : null}
        {activeGroup === "node" ? nodeDock : null}
        {nodePicked ? <div ref={setToolbarSlot} /> : null}
        {annotationToolOn ? (
          <AnnotationToolDock activeTool={dockTool} placement="command-bar" part={isPhone ? "quick" : "all"} />
        ) : null}
        {phonePickedOn && selectedStrokeStyle ? (
          <PhonePickedStrip selectedStyle={selectedStrokeStyle} apply={applyPickedInk} />
        ) : null}
        {phoneMoreOn && sheetIsText ? (
          <>
            <span className="chrome-divider" aria-hidden="true" />
            <ToolButtonTooltip label="Text formatting">
              <button
                type="button"
                aria-label="Text formatting"
                aria-haspopup="dialog"
                aria-expanded={moreOpen && sheetTab === "text"}
                data-active={moreOpen && sheetTab === "text"}
                data-testid="tool-settings-text"
                className={TOOL_BUTTON}
                onClick={() => {
                  if (moreOpen && sheetTab === "text") setMoreFor(null);
                  else openSheet("text");
                }}
              >
                <span aria-hidden="true" className="text-[13px] font-semibold leading-none">Aa</span>
              </button>
            </ToolButtonTooltip>
          </>
        ) : null}
        {phoneMoreOn && !sheetIsText ? <span className="chrome-divider" aria-hidden="true" /> : null}
        {phoneMoreOn ? (
          <ToolButtonTooltip label={moreLabel}>
            <button
              type="button"
              aria-label={moreLabel}
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              data-active={moreOpen}
              data-testid="tool-settings-more"
              className={TOOL_BUTTON}
              onClick={() => {
                if (moreOpen) setMoreFor(null);
                else openSheet("shape");
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="5" cy="12" r="1.6" fill="currentColor" />
                <circle cx="12" cy="12" r="1.6" fill="currentColor" />
                <circle cx="19" cy="12" r="1.6" fill="currentColor" />
              </svg>
            </button>
          </ToolButtonTooltip>
        ) : null}
        {strokePicked && selectedStrokeStyle && !phonePickedOn ? (
          <StrokeStyleFlyout
            activeTool={activeTool}
            activeWalkthroughId={activeViewer.walkthroughId}
            ownsActiveViewer={activeViewer.isActive}
            selectedStyle={selectedStrokeStyle}
            opacityMarks={opacityMarks}
          />
        ) : strokePicked && multiOpacity && activeViewer.walkthroughId ? (
          <Fragment key={opacityMarks.map((mark) => mark.id).join(",")}>
            <SelectionOpacityPill walkthroughId={activeViewer.walkthroughId} marks={opacityMarks} kind="opacity" />
            {opacityMarks.every(({ stroke }) => showsFillOpacity(stroke.shape?.fillColor, stroke.shape?.fillOpacity ?? 1)) ? (
              <SelectionOpacityPill walkthroughId={activeViewer.walkthroughId} marks={opacityMarks} kind="fill" />
            ) : null}
          </Fragment>
        ) : null}
      </div>
      <div ref={setSettingsLayer} aria-hidden="true" inert className="pointer-events-none absolute inset-0 flex items-center overflow-clip px-3" />
    </div>
  ) : null;

  return (
    // Above the canvas layers (pinned tools dock z-75, notes rail z-90): the bar
    // itself never overlaps them, but its Share and tool menus drop over both.
    <div
      data-testid="viewer-toolbar"
      data-readonly={isReadonly ? "true" : "false"}
      // Phone with the tools in the left rail: the bar is one row, as
      // Survey's phone header (markup-chrome.css).
      data-tools-in-rail={toolsInRail ? "" : undefined}
      className="viewer-toolbar-bar relative z-[95] shrink-0 border-b border-[var(--border-1)] bg-[var(--bg-chrome)]"
    >
      <div ref={setHeaderGrid} className="viewer-toolbar-grid grid h-9 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 phone:h-12 phone:gap-1 phone:px-1.5 pointer-coarse:h-12">
        <div className="viewer-toolbar-history flex items-center">
          {!isReadonly ? (
            <UndoRedoControls
              walkthroughId={activeViewer.walkthroughId}
              ownsActiveViewer={activeViewer.isActive}
            />
          ) : null}
        </div>

        {toolsInRail ? null : toolRow}

        <div className="viewer-toolbar-actions flex items-center justify-end">{actions}</div>
      </div>

      {subRowPortalTarget === undefined
        ? subRow
        : subRowPortalTarget && subRow
          ? createPortal(subRow, subRowPortalTarget)
          : null}
      {moreSheet}
      {toolsInRail && phoneToolRail
        ? createPortal(<ToolTipSide.Provider value="right">{toolRow}</ToolTipSide.Provider>, phoneToolRail)
        : null}
    </div>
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
    <div className="flex items-center gap-1.5 phone:gap-0">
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
              className={`${TOOL_BUTTON} text-[var(--text-1)] disabled:opacity-40`}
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

function SelectionOpacityPill({
  walkthroughId,
  marks,
  kind,
}: {
  walkthroughId: string;
  marks: readonly AnnotationRecord[];
  kind: "opacity" | "border" | "fill";
}) {
  const start = useRef<readonly AnnotationRecord[] | null>(null);
  const channel: OpacityChannel = kind === "fill" ? "fillOpacity" : "opacity";
  const read = (mark: AnnotationRecord) => channel === "fillOpacity"
    ? mark.stroke.shape?.fillOpacity ?? 1
    : mark.stroke.opacity;
  const first = marks[0];
  if (!first) return null;
  const value = read(first);
  return (
    <OpacityPill kind={kind} value={value}
      color={(kind === "fill" ? first.stroke.shape?.fillColor : first.stroke.color) ?? first.stroke.color}
      mixed={marks.some((mark) => Math.round(read(mark) * 100) !== Math.round(value * 100))}
      onPreview={(value) => {
        start.current = value === null ? null : start.current ?? marks;
        dispatchWalkthroughEvent("walkthrough.stroke.opacity.preview", { walkthroughId, channel, value });
      }}
      onChange={(value) => {
        dispatchWalkthroughEvent("walkthrough.stroke.opacity.commit", {
          walkthroughId, channel, value, annotations: start.current ?? marks,
        });
      }}
    />
  );
}

/**
 * A picked mark on a phone: Survey's strip keeps its colour and width, and
 * "…" opens the tool sheet bound to the mark (SelectionQuickBar.jsx: "the
 * phone has its own selection strip for colour and line").
 */
function PhonePickedStrip({
  selectedStyle,
  apply,
}: {
  selectedStyle: WalkthroughStrokeSelectionStyle;
  apply: (patch: WalkthroughStrokeStylePatch) => void;
}) {
  const shapeTool = selectedStyle.shapeKind ? `shape-${selectedStyle.shapeKind}` : null;
  const fillable = Boolean(shapeTool && FILL_TOOLS.has(shapeTool) && !selectedStyle.measure);
  const colourTool =
    selectedStyle.kind === "highlighter"
      ? "highlighter"
      : fillable && shapeTool
        ? shapeTool
        : selectedStyle.textKind ?? shapeTool ?? "pen";
  const text = Boolean(selectedStyle.textKind);
  return (
    <div data-testid="stroke-style-panel" data-panel-tool="select" data-part="quick" className="flex items-center gap-1.5">
      <ColourCluster
        tool={colourTool}
        color={selectedStyle.color}
        opacity={selectedStyle.opacity ?? 1}
        fillColor={fillable ? selectedStyle.fillColor : undefined}
        fillOpacity={fillable ? selectedStyle.fillOpacity ?? DEFAULT_FILL_OPACITY : undefined}
        hasFill={fillable}
        swatch={fillable}
        firstPreset={text ? "none" : undefined}
        lineStyle={selectedStyle.lineStyle}
        onChange={(change) => {
          const patch: WalkthroughStrokeStylePatch = {};
          if (change.color) patch.color = change.color.toLowerCase();
          if (change.opacity !== undefined) patch.opacity = change.opacity;
          if (change.fillColor !== undefined) patch.fillColor = change.fillColor;
          if (change.fillOpacity !== undefined) patch.fillOpacity = change.fillOpacity;
          apply(patch);
        }}
      />
      <span className="chrome-divider" aria-hidden="true" />
      <WidthPill
        value={text ? (selectedStyle.fontSizePx ?? selectedStyle.widthPx) : selectedStyle.widthPx}
        onChange={(value) => apply(text ? { fontSizePx: value } : { widthPx: value })}
        label={text ? "Font size" : "Width"}
        presets={text ? TEXT_FONT_SIZE_PRESETS : undefined}
        min={text ? 6 : undefined}
        max={text ? 144 : undefined}
      />
    </div>
  );
}

/** The picked mark's settings, in the same pills the tool bar uses. */
function StrokeStyleFlyout({
  activeWalkthroughId,
  ownsActiveViewer,
  selectedStyle,
  opacityMarks,
}: {
  activeTool: ToolId;
  activeWalkthroughId: string | null;
  ownsActiveViewer: boolean;
  selectedStyle: WalkthroughStrokeSelectionStyle;
  opacityMarks: readonly AnnotationRecord[];
}) {
  const hatchOn = useWebFeatureOn("hatch-fill");
  const curveOn = useWebFeatureOn("spline-polyline");
  const suiteMatch = useWebFeatureOn("suite-match");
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
        lineStyle={selectedStyle.lineStyle}
        onChange={(change) => {
          const patch: WalkthroughStrokeStylePatch = {};
          if (change.color) patch.color = change.color.toLowerCase();
          if (change.opacity !== undefined) patch.opacity = change.opacity;
          if (change.fillColor !== undefined) patch.fillColor = change.fillColor;
          if (change.fillOpacity !== undefined) patch.fillOpacity = change.fillOpacity;
          applyInk(patch);
        }}
      />
      <span className="chrome-divider" aria-hidden="true" />
      {selectedStyle.kind === "pen" &&
      !selectedStyle.shapeKind &&
      !selectedStyle.textKind &&
      selectedStyle.penType !== undefined ? (
        <PenTypeMenu
          value={selectedStyle.penType}
          onPick={(penType) => applyInk({ penType })}
        />
      ) : null}
      {selectedStyle.textKind ? (
        <FontPill
          format={selectedStyle.textFormat}
          onChange={(textFormat) => applyInk({ textFormat })}
        />
      ) : null}
      <WidthPill
        value={
          selectedStyle.textKind
            ? (selectedStyle.fontSizePx ?? selectedStyle.widthPx)
            : selectedStyle.widthPx
        }
        onChange={(value) =>
          applyInk(selectedStyle.textKind ? { fontSizePx: value } : { widthPx: value })
        }
        label={selectedStyle.textKind ? "Font size" : "Width"}
        presets={selectedStyle.textKind ? TEXT_FONT_SIZE_PRESETS : undefined}
        min={selectedStyle.textKind ? 6 : undefined}
        max={selectedStyle.textKind ? 144 : undefined}
      />
      {suiteMatch && activeWalkthroughId && opacityMarks.length > 0 ? (
        <>
          {fillable || (selectedStyle.kind === "pen" && !selectedStyle.shapeKind && !selectedStyle.textKind)
            || selectedStyle.kind === "highlighter" || isPickedLine(selectedStyle) ? (
              <SelectionOpacityPill
                key={opacityMarks[0]?.id}
                walkthroughId={activeWalkthroughId}
                marks={opacityMarks}
                kind={fillable ? "border" : "opacity"}
              />
          ) : null}
          {fillable && showsFillOpacity(selectedStyle.fillColor, selectedStyle.fillOpacity ?? DEFAULT_FILL_OPACITY) ? (
            <SelectionOpacityPill key={`fill:${opacityMarks[0]?.id}`} walkthroughId={activeWalkthroughId} marks={opacityMarks} kind="fill" />
          ) : null}
        </>
      ) : null}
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
        <>
          <StyleControl
            value={selectedStyle.textFormat?.lineStyle ?? "solid"}
            onChange={(lineStyle) =>
              applyInk({
                textFormat: {
                  lineStyle,
                  ...(lineStyle === "cloud" && !selectedStyle.textFormat?.cloudIntensity
                    ? { cloudIntensity: DEFAULT_CLOUD_INTENSITY }
                    : {}),
                },
              })
            }
            placement="command-bar"
            allowCloud
          />
          {selectedStyle.textFormat?.lineStyle === "cloud" ? (
            <CloudBumpControl
              value={selectedStyle.textFormat.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY}
              onChange={(cloudIntensity) => applyInk({ textFormat: { cloudIntensity } })}
            />
          ) : null}
          {selectedStyle.textKind === "callout" ? (
            <CalloutHeadPill
              value={(selectedStyle.textFormat?.arrowheadStyle as ArrowheadStyle | undefined) ?? "solidTriangle"}
              onChange={(arrowheadStyle) => applyInk({ textFormat: { arrowheadStyle } })}
            />
          ) : null}
          <TextFormatControl
            format={selectedStyle.textFormat}
            onChange={(textFormat) => applyInk({ textFormat })}
            boxKind={selectedStyle.textKind}
            markColor={selectedStyle.color}
            placement="command-bar"
          />
        </>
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
