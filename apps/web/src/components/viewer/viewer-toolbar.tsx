"use client";

import { SuiteIcon } from "@/components/ui/suite-icon";
import { iconRedo, iconUndo } from "@/vendor/survey-look/suiteIcons";
import useLoadoutTransition, { useLeavingRow, useRowCrossfade } from "@/vendor/survey-viewer/src/hooks/useLoadoutTransition.js";
import { deviceCanHover } from "@/vendor/survey-viewer/src/utils/panTextSelect.js";
import type { TextDragKind } from "@/lib/text-markup";
import { useSelectionMode } from "./selection/selection-mode";
import { sharedPickTool } from "./selection/picked-tool";
import { SELECT_MODE_OPTIONS, getSelectModeIconName } from "@/vendor/survey-selection/selectModes";
import { useNodeSelectionToolbar } from "./pin-layer/node-selection-toolbar-context";
import { usePhoneWidth } from "./use-phone-width";
import { useSubRowExitGhost } from "./use-sub-row-exit-ghost";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { useBackLayer } from "@/lib/back-layer";
import { setSignatureCardOpen, useSignatureCardOpen } from "@/vendor/survey-viewer/src/components/insertCardStore.js";
import { AUDIO_NOTE_OPEN_EVENT } from "@/vendor/survey-viewer/src/utils/audioNote.js";
import { ImageInsertButton } from "./image-insert-menu";
import { PageCommentToolButton } from "./comments/page-comment-tool";
import { requestPageComment, usePagePins } from "./comments/page-pins-store";
import { replaceMarkSelection } from "./selection/replace-mark-selection";
import { MOTION_MS } from "@/lib/motion";
import { StampDrawer } from "./stamp-drawer";
import { StampPickerCard } from "./stamp-picker-card";
import { useExitPresence } from "./use-exit-presence";
import { useHeldMark } from "./stroke-layer/held-mark";
import { useStampPageTool } from "./stroke-layer/stamp-tool";
import { useLastGroupTool } from "./use-last-group-tool";
import { useToolHint } from "./tool-key-bindings";
import { PenTypeMenu } from "./pen-type-picker";
import { Fragment, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
  type WalkthroughStrokeSelectionStyle,
  type WalkthroughStrokeStylePatch,
} from "@/lib/walkthrough-events";
import { useViewerActiveState } from "./viewer-active-state";
import { getStrokeStyleStore, textMarkOf, useStrokeStyles } from "./stroke-layer/stroke-style-store";
import { useIsReadonly } from "./viewer-mode";
import { useMiddleUnderTools } from "./use-middle-under-tools";
import { revealRailTools, revealToolStrip, useScrollEdgeFade } from "./use-scroll-edge-fade";
import { usePhoneHeaderFit } from "./use-phone-header-fit";
import { useToolRowPlace } from "./use-tool-row-place";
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
  CLOUD_TOOLS,
  FILL_TOOLS,
  CurveControl,
  StyleControl,
} from "./annotation-tool-dock";
import { TextMarkSettings } from "./selection/text-mark-settings";
import { focusTextMark, setTextMarkRowSlot, useTextMarkFocus } from "./selection/text-mark-focus";
import { CounterSettings } from "./counter/counter-settings";
import { CounterToolSheet } from "./survey-tool-drawer";
import { TextToolSettings } from "./text-tool-settings";
import { MoreDots, PhoneSelectStrip, PhoneToolStrip } from "./phone-tool-strip";
import { useTextTyping } from "./text-typing-store";
import { TOP_BAR_BUTTON } from "./top-bar-button";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import { CloudBumpControl, ColourCluster, type ColourChangeMeta, EndsPill, OpacityPill, WidthPill } from "./markup-style-controls";
import { DEFAULT_FILL_OPACITY, takesEndings } from "./stroke-layer/shape-geometry";
import { isShapeTool } from "./stroke-layer/shape-geometry";
import { isPathTool, type PathToolId } from "./stroke-layer/path-tool";
import { isDepthMeasureKind } from "@/lib/measure/measure-scale";
import {
  MEASURE_SET_SCALE_EVENT,
  OPEN_TOOL_ROW_EVENT,
  isMeasureTool,
  measureKindForTool,
  measureToolForKind,
  type MeasureToolId,
} from "./stroke-layer/measure-tool";
import { arrangeDrawTools, placeRuler } from "./suite-tool-groups";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { savedMarkId } from "./stroke-layer/stroke-layer-model";
import { useMarkupsSnapshot } from "./markups/markups-store";
import { groupStyle } from "./selection/group-style";
import { usePickedPdfMarks, type PickSummary } from "./selection/pick-move";
import { GroupStyleRow, useGroupSheetBinding } from "./group-style-row";
import { isPickedLine, showsFillOpacity, type OpacityChannel } from "./suite-opacity";
import { setLaserOn, toggleLaser, useLaserOn } from "./laser-switch";
import { toggleRuler, useRulerOn } from "./ruler";
import { MaskedToolIcon } from "./masked-tool-icon";
import { OPEN_TOOL_SETTINGS_EVENT, showToolSettingsRow } from "@/vendor/survey-viewer/src/pinnedTools/toolSettingsEvent";
import { useToolBarHidden } from "@/vendor/survey-viewer/src/utils/toolBarVisibility";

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
  | "counter"
  | "hyperlink"
  | "snapshot"
  | "text-highlight"
  | "area-redact"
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
    | "counter"
    | "hyperlink"
    | "snapshot"
    | "text-highlight"
    | "area-redact"
    | ShapeToolId
    | PathToolId
    | MeasureToolId;
  label: string;
}> = [
  {
    id: "select",
    icon: "survey-select",
    label: "Select",
  },
  { id: "pan", icon: "survey-pan", label: "Pan" },
  {
    id: "place-node",
    icon: "record-node",
    label: "Node",
  },
  { id: "pen", icon: "survey-pen", label: "Pen" },
  {
    id: "highlighter",
    icon: "survey-highlighter",
    label: "Highlighter",
  },
  {
    id: "eraser",
    icon: "survey-eraser-ccw",
    label: "Eraser",
  },
  {
    id: "shape-rect",
    icon: "shape-rect",
    label: "Rectangle",
  },
  {
    id: "shape-ellipse",
    icon: "shape-ellipse",
    label: "Ellipse",
  },
  {
    id: "shape-polygon",
    icon: "shape-polygon",
    label: "Polygon",
  },
  {
    id: "shape-cloud",
    icon: "shape-cloud",
    label: "Cloud",
  },
  {
    id: "shape-polyline",
    icon: "shape-polyline",
    label: "Polyline",
  },
  {
    id: "shape-line",
    icon: "shape-line",
    label: "Line",
  },
  {
    id: "shape-arrow",
    icon: "shape-arrow",
    label: "Arrow",
  },
  {
    id: "measure-length",
    icon: "measure-length",
    label: "Length",
  },
  {
    id: "measure-area",
    icon: "measure-area",
    label: "Area",
  },
  { id: "measure-perimeter", icon: "measure-perimeter", label: "Perimeter" },
  { id: "measure-angle", icon: "measure-angle", label: "Angle" },
  { id: "measure-polylength", icon: "measure-polylength", label: "Polylength" },
  { id: "measure-wall-area", icon: "measure-wall-area", label: "Wall area" },
  { id: "measure-volume", icon: "measure-volume", label: "Volume" },
  { id: "counter", icon: "counter", label: "Counter" },
  { id: "text", icon: "survey-text", label: "Text" },
  {
    id: "callout",
    icon: "survey-callout",
    label: "Callout",
  },
  { id: "hyperlink", icon: "hyperlink", label: "Hyperlink" },
  { id: "snapshot", icon: "snapshot", label: "Copy area as image" },
  { id: "stamp", icon: "stamp", label: "Stamp" },
  {
    id: "text-highlight",
    icon: "text-highlight",
    label: "Highlight text",
  },
  { id: "area-redact", icon: "area-redact", label: "Redact area" },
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
  "measure-angle": "measure-angle",
  "measure-polylength": "measure-polylength",
  "measure-wall-area": "measure-wall-area",
  "measure-volume": "measure-volume",
  counter: "counter",
  "survey-text": "text-box",
  "survey-callout": "callout",
  stamp: "stamp",
  hyperlink: "hyperlink",
  snapshot: "snapshot",
  "text-highlight": "highlight-text",
  "area-redact": "area-redact",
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
  (["text", "callout", "text-highlight", "area-redact"] as ToolId[]).includes(tool.id),
);
const AREA_REDACT_TOOL = VIEWER_TOOLS.find((tool) => tool.id === "area-redact")!;
/** Survey's Measure row, in its order. */
const MEASURE_ROW: readonly ToolId[] = [
  "measure-length",
  "measure-polylength",
  "measure-perimeter",
  "measure-area",
  "measure-wall-area",
  "measure-volume",
  "measure-angle",
  "counter",
];
/** The Counter sits in the Measure row, as Survey's. */
const isMeasureGroupTool = (tool: ToolId) => isMeasureTool(tool) || tool === "counter";
const MEASURE_TOOLS = VIEWER_TOOLS.filter((tool) => isMeasureGroupTool(tool.id));
/** The Insert tools that stay in hand; Image, Audio note and Signature are buttons. */
const INSERT_ARMED_TOOLS: readonly ToolId[] = ["hyperlink", "snapshot"];
const INSERT_TOOLS = VIEWER_TOOLS.filter((tool) => tool.id === "stamp" || INSERT_ARMED_TOOLS.includes(tool.id));
/** What a group's button comes back to: never a tool that rides the words, nor the Counter (Survey). */
const REMEMBERED_TEXT_TOOLS = TEXT_TOOLS.filter(({ id }) => id === "text" || id === "callout");
const REMEMBERED_MEASURE_TOOLS = MEASURE_ROW.filter((id) => id !== "counter").map((id) => ({ id }));
/** Page comment stays armed too, though it rides on Pan. It comes first, as in Survey. */
const REMEMBERED_INSERT_TOOLS: ReadonlyArray<{ id: ToolId | "page-comment" }> = [
  { id: "page-comment" }, ...INSERT_ARMED_TOOLS.map((id) => ({ id })),
];
const insertTool = (id: ToolId) => INSERT_TOOLS.find((tool) => tool.id === id)!;

/** The Text tools that ride the page's words, in Survey's order. */
const TEXT_MARKUP_BUTTONS: Array<{
  kind: TextDragKind;
  label: string;
  icon: string;
}> = [
  {
    kind: "highlight",
    label: "Highlight text",
    icon: "highlight-text",
  },
  {
    kind: "underline",
    label: "Underline text",
    icon: "text-underline",
  },
  {
    kind: "squiggly",
    label: "Squiggle text",
    icon: "text-squiggly",
  },
  {
    kind: "strikeout",
    label: "Strike through text",
    icon: "text-strikeout",
  },
  {
    kind: "remove",
    label: "Remove text marks",
    icon: "text-remove",
  },
  {
    kind: "redact",
    label: "Redact text",
    icon: "text-redact",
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
  name,
  activeTool,
  onClick,
}: {
  tool: (typeof VIEWER_TOOLS)[number];
  /** The button's name, when its hint says more than that. */
  name?: string;
  activeTool: ToolId | null;
  onClick: (toolId: ToolId) => void;
}) {
  const isActive = tool.id === activeTool;
  const hint = useToolHint(tool.label, tool.id);
  return (
    // Select's label already names its kind and key.
    <ToolButtonTooltip label={tool.id === "select" ? tool.label : hint}>
      <button
        type="button"
        onClick={() => onClick(tool.id)}
        data-morph-icon={morphGlyph[tool.id]}
        data-tool={tool.id}
        data-tool-switch="true"
        aria-pressed={isActive}
        data-active={isActive}
        aria-label={name ?? tool.label}
        className={TOOL_BUTTON}
      >
        <ViewerToolIcon icon={tool.icon} />
      </button>
    </ToolButtonTooltip>
  );
}

/** An Insert button that opens something of its own, so it is no tool in hand. */
function InsertActionButton({ label, icon, pressed, onClick }: {
  label: string;
  icon: string;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <ToolButtonTooltip label={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        data-active={pressed}
        data-tool={icon}
        data-tool-switch="true"
        className={TOOL_BUTTON}
        onClick={onClick}
      >
        <MaskedToolIcon src={`/survey-icons/tools/${icon}.svg`} className="h-4 w-4" />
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

const NO_PAINT: PickSummary["paint"] = [];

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
  const lastDrawTool = useLastGroupTool(activeTool, DRAW_TOOLS, "walkthru.last-draw-tool");
  const lastShapeTool = useLastGroupTool(activeTool, SHAPE_TOOLS, "walkthru.last-shape-tool");
  const lastTextTool = useLastGroupTool(activeTool, REMEMBERED_TEXT_TOOLS, "walkthru.last-text-tool");
  const lastMeasureTool = useLastGroupTool(activeTool, REMEMBERED_MEASURE_TOOLS, "walkthru.last-measure-tool");
  const commentWalk = activeViewer.walkthroughId ?? null;
  const commentReady = usePagePins((state) => commentWalk !== null && state.readyFor === commentWalk);
  const commentArmed = usePagePins((state) => commentWalk !== null && state.armedFor === commentWalk);
  const lastInsertTool = useLastGroupTool<ToolId | "page-comment">(
    commentArmed ? "page-comment" : activeTool, REMEMBERED_INSERT_TOOLS, "walkthru.last-insert-tool",
  );
  const signatureOpen = useSignatureCardOpen();
  const [stampShown, stampLeaving] = useExitPresence(activeTool === "stamp", MOTION_MS.panelExit);
  // A group's row held open on Pan until a tool is picked (Survey's toolRowHold).
  const [heldRow, setHeldRow] = useState<"insert" | "measure" | null>(null);
  if (heldRow && activeTool !== "pan" && !(heldRow === "insert" && activeTool === "stamp")) setHeldRow(null);
  // Phone with the rail's column: the tools scroll up and down there.
  const isPhone = usePhoneWidth();
  const railColumn = isPhone && Boolean(phoneToolRail);
  const { ref: toolRowRef, style: toolRowStyle } = useScrollEdgeFade(railColumn ? "y" : "x");
  const onlyStrokeStyle = useSelectedStrokeStyle(
    activeViewer.walkthroughId,
    activeViewer.isActive,
  );
  const markups = useMarkupsSnapshot(activeViewer.walkthroughId ?? "");
  const pickedMarks = useMemo(() => !suiteMatch || markups.selectedIds.size === 0
    ? []
    : Object.values(markups.annotationsByPage).flat().filter((mark) => markups.selectedIds.has(mark.id)),
  [markups.annotationsByPage, markups.selectedIds, suiteMatch]);
  const opacityMarks = pickedMarks.filter(({ stroke }) =>
    !stroke.locked && (!stroke.measure || stroke.shape?.kind === "polygon") && !stroke.text && !stroke.textMarkup && !stroke.image && !stroke.counter);
  // The PDF's own marks take the row's settings too, alone or with yours, as in
  // Survey: on a phone too, on its strip and in the "…" sheet.
  const pickedPdf = usePickedPdfMarks(activeViewer.walkthroughId ?? "");
  const pdfPaint = suiteMatch ? pickedPdf.paint : NO_PAINT;
  const selectedStrokeStyle = pdfPaint.length > 0 && !onlyStrokeStyle?.editing ? null : onlyStrokeStyle;
  const pickCount = pickedMarks.length + pickedPdf.count;
  const several = useMemo(
    () => (pickedMarks.length > 1 || pdfPaint.length > 0 ? groupStyle(pickedMarks, pdfPaint) : null),
    [pdfPaint, pickedMarks],
  );
  const selection = useSelectionMode();
  const { hasPickedNode, setToolbarSlot } = useNodeSelectionToolbar();
  // A new pick, a stamp or signature just placed too, ends the held row (Survey's toolRowHoldEnds).
  const pickKey = [...pickedMarks.map((mark) => mark.id.replace(/^optimistic-/, "")), pickedPdf.count, hasPickedNode && "node"].filter(Boolean).join();
  const [seenPick, setSeenPick] = useState(pickKey);
  if (seenPick !== pickKey) {
    setSeenPick(pickKey);
    if (heldRow && pickKey) setHeldRow(null);
  }
  // With the Stamp card open the page is on Pan or Select, and that button lights too.
  const pageTool = useStampPageTool(activeTool);
  const selecting = pageTool === "select" || pageTool === "pan" || INSERT_ARMED_TOOLS.includes(activeTool);
  // A saved text box open for typing takes the row's style even with the Text
  // tool on: that box is what the user sees Bold on.
  const editingText = Boolean(selectedStrokeStyle?.editing);
  const textTyping = useTextTyping();
  const pickedCounter = pickedMarks.length === 1 && pickedPdf.count === 0 && pickedMarks[0]!.stroke.counter && !pickedMarks[0]!.stroke.locked
    ? pickedMarks[0]! : null;
  const strokePicked = (selecting && (Boolean(selectedStrokeStyle) || several !== null || pickedCounter !== null)) || editingText;
  const nodePicked = selecting && hasPickedNode && !strokePicked;
  const importedShapeTool = selecting && !nodePicked ? selection.importedShapeTool : null;
  const pickedTool = strokePicked && selectedStrokeStyle
    ? selectedStrokeStyle.textMark
      ? // The marks on words have their own row, under the Select tools (Survey).
        null
      : selectedStrokeStyle.measure
      ? measureToolForKind(selectedStrokeStyle.measureKind ?? "length")
      : selectedStrokeStyle.textKind ?? (selectedStrokeStyle.shapeKind
          ? `shape-${selectedStrokeStyle.shapeKind}` : selectedStrokeStyle.kind)
    : pickedCounter && selecting
      ? "counter"
      : pickCount > 1
      ? (selecting && !railColumn ? sharedPickTool(pickedMarks, pdfPaint) : null)
      : importedShapeTool;
  // A pick opens its own tools' row; on the phone's rail it opens none, as Survey's.
  const contextTool = (railColumn || INSERT_ARMED_TOOLS.includes(activeTool) ? undefined : VIEWER_TOOLS.find((tool) => tool.id === pickedTool)?.id) ?? activeTool;
  // A picture or signature on the pointer keeps the Insert row up until it is down.
  const held = useHeldMark();
  const placing = contextTool === "select" && held?.kind === "image" && pickCount === 0;
  const rowHeld = contextTool === "pan" ? heldRow : placing ? "insert" : null;
  const activeGroup = isMeasureGroupTool(contextTool) || rowHeld === "measure"
    ? "measure"
    : INSERT_TOOLS.some((tool) => tool.id === contextTool) || rowHeld === "insert"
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

  // Only the tool in hand lights up, as in Survey.
  const groupLit = contextTool === activeTool;

  // On the phone's rail, Back folds the open group's tools away and keeps the
  // tool in hand, as Survey's; another tool, or its group's button, opens them.
  const railRow = railColumn && activeGroup && activeGroup !== "node" ? `${activeGroup}:${activeTool}` : null;
  const [foldedRow, setFoldedRow] = useState<string | null>(null);
  if (foldedRow && foldedRow !== railRow) setFoldedRow(null);
  const rowFolded = railRow !== null && foldedRow === railRow;
  useBackLayer(railRow !== null && !rowFolded, () => setFoldedRow(railRow));

  // The laser catches every press on the plan, so picking a tool, by any way
  // or the same one again (handleClick), puts it down, as Survey's.
  const laserToolRef = useRef(activeTool);
  useEffect(() => {
    if (laserToolRef.current === activeTool) return;
    laserToolRef.current = activeTool;
    setLaserOn(false);
    // A placed signature goes to Select, and its card stays up for the next one.
    if (activeTool !== "pan" && activeTool !== "select") setSignatureCardOpen(false);
  }, [activeTool]);

  /** The Stamp and Signature cards open with nothing picked, as Survey's: a
   * picked mark's bar would lie over them. The page sees no tool change here. */
  function dropPick() {
    if (activeViewer.walkthroughId) replaceMarkSelection(activeViewer.walkthroughId, { nativeIds: [] });
  }

  function handleClick(toolId: ToolId) {
    setLaserOn(false);
    if (isReadonly && !READONLY_VISIBLE_TOOLS.has(toolId)) {
      console.warn("[share:readonly-mutation-blocked]", {
        attemptedAction: `tool:${toolId}`,
      });
      return;
    }
    setSignatureCardOpen(false);
    // The Stamp card closes on a second press of its button, back to its row.
    if (toolId === "stamp" && activeTool === "stamp") {
      openInsertRow();
      return;
    }
    if (toolId === "stamp") dropPick();
    setHeldRow(toolId === "stamp" ? "insert" : null);
    onToolChange(toolId);
  }

  /** A group's row with nothing armed, as Survey's: the page pans. */
  function holdRow(row: "insert" | "measure") {
    if (isReadonly) return;
    setLaserOn(false);
    setHeldRow(row);
    onToolChange("pan");
  }
  const openInsertRow = () => holdRow("insert");
  const holdRowRef = useRef(holdRow);
  useLayoutEffect(() => {
    holdRowRef.current = holdRow;
  });
  useEffect(() => {
    if (!activeViewer.isActive) return;
    const onOpen = (event: Event) => holdRowRef.current((event as CustomEvent<{ row: "insert" | "measure" }>).detail.row);
    window.addEventListener(OPEN_TOOL_ROW_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_TOOL_ROW_EVENT, onOpen);
  }, [activeViewer.isActive]);

  /** Signatures are placed from their card: the row stays, and no tool is in hand. */
  function toggleSignatureCard() {
    if (isReadonly) return;
    openInsertRow();
    if (!signatureOpen) dropPick();
    setSignatureCardOpen(!signatureOpen);
  }
  function openAudioNote() {
    if (isReadonly) return;
    setSignatureCardOpen(false);
    if (activeTool === "stamp") openInsertRow();
    window.dispatchEvent(new CustomEvent(AUDIO_NOTE_OPEN_EVENT));
  }

  function handleTextMarkupPick(kind: TextDragKind) {
    if (isReadonly) return;
    // A second press lets go of the mark and keeps picking words, as Survey's.
    if (activeTool === "text-highlight" && activeTextMarkupKind === kind && deviceCanHover()) {
      setLaserOn(false);
      selection.choose("text");
      return;
    }
    const textMarkupKind = kind === "highlight" ? undefined : kind;
    getStrokeStyleStore().setToolStyle("text-highlight", { textMarkupKind });
    focusTextMark(textMarkOf(textMarkupKind));
    handleClick("text-highlight");
  }

  const panTool = VIEWER_TOOLS.find((tool) => tool.id === "pan")!;
  const selectedMode = SELECT_MODE_OPTIONS.find((option) => option.mode === selection.mode)!;
  const selectTool = {
    ...VIEWER_TOOLS.find((tool) => tool.id === "select")!,
    label: `${selectedMode.label}  ${selectedMode.hint}`,
  };
  const nodeTool = VIEWER_TOOLS.find((tool) => tool.id === "place-node")!;
  // As Survey's: the Text group names the Text tool's key.
  const textGroupHint = useToolHint("Text", "text");
  const drawTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastDrawTool) ?? DRAW_TOOLS[0];
  const shapeTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastShapeTool) ?? SHAPE_TOOLS[0];
  const textTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastTextTool) ?? TEXT_TOOLS[0];
  const measureTool =
    VIEWER_TOOLS.find((tool) => tool.id === lastMeasureTool) ?? MEASURE_TOOLS[0];

  const setTools = rowFolded
    ? []
    : activeGroup === "draw"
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
    isShapeGroupTool(activeTool) ||
    isMeasureGroupTool(activeTool)
  );
  // Marks of more than one kind borrow no group's tools: Select's own stay (Survey).
  // So does a PDF's own mark on the page's words, which no tool here draws.
  const mixedPick = !railColumn && (pickCount > 1 || pdfPaint.length > 0) && !pickedTool && !editingText;
  const selectOptionsOn = activeTool === "select" && ((!strokePicked && !pickedTool) || mixedPick || Boolean(selectedStrokeStyle?.textMark));
  const selectionButtons = (
    <div data-select-mode-toggle="true" role="group" aria-label="Selection mode" className="flex items-center gap-[var(--chrome-tool-gap)]">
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
    <ToolButtonTooltip label="Page scale">
      <button
        type="button"
        aria-label="Page scale"
        data-tool="measure-scale"
        data-tool-switch="true"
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
  // Phone: the tools stand in a column in the left rail (Survey's rail).
  const toolsInRail = isPhone && Boolean(phoneToolRail);
  // Survey's one-row phone header: the pages move to their own row only
  // when they have no room between the two sides (use-phone-header-fit.ts).
  const [headerGrid, setHeaderGrid] = useState<HTMLDivElement | null>(null);
  usePhoneHeaderFit(headerGrid, toolsInRail);
  // Draw to Insert never move when another set of tools comes in (Survey).
  const toolRowLeft = useToolRowPlace(headerGrid, !isPhone && !isReadonly);
  // Select's Box / Lasso / Text stand in the phone's strip, not the rail.
  const pickedTextMark = strokePicked ? selectedStrokeStyle?.textMark : undefined;
  const { wordsPicked } = useTextMarkFocus();
  const phoneSelectOn = isPhone && selectOptionsOn && !nodePicked && !pickedTextMark && !(selection.textSelect && wordsPicked);
  // One place for a mark on the page's words, armed or picked, and for Text
  // Select, so an open colour picker stays up from one to the next.
  const textMarkRow = !isReadonly && !laserOn && !editingText &&
    (activeTool === "text-highlight" || Boolean(pickedTextMark) || (selection.textSelect && selectOptionsOn && !phoneSelectOn));
  // A phone has one strip: the marks for the picked words stand on it, over their settings (Survey).
  const textActionsOnStrip = toolsInRail && textMarkRow && (Boolean(pickedTextMark) || wordsPicked);
  const hasSubRow = phoneSelectOn || textMarkRow ||
    (!isReadonly && (annotationToolOn || strokePicked || nodePicked || activeGroup === "node"));
  const motionEnabled = activeViewer.isActive && !isPhone;
  const [toolSlot, setToolSlot] = useState<HTMLDivElement | null>(null);
  const [toolLayer, setToolLayer] = useState<HTMLDivElement | null>(null);
  const [settingsRow, setSettingsRow] = useState<HTMLDivElement | null>(null);
  // The options row scrolls sideways on a phone too: fade the side that
  // still hides options, as the tool row does (#520).
  const { ref: settingsFadeRef, style: settingsFadeStyle } = useScrollEdgeFade();
  useMiddleUnderTools(settingsRow, toolRowLeft);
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
  const requestGroupStyle: Parameters<typeof GroupStyleRow>[0]["onStyle"] = (patch, meta) => {
    if (!activeViewer.walkthroughId) return;
    dispatchWalkthroughEvent("walkthrough.stroke.style.requested", { walkthroughId: activeViewer.walkthroughId, patch, ...meta });
  };
  const groupSheet = useGroupSheetBinding(isPhone && strokePicked && !selectedStrokeStyle ? several : null, requestGroupStyle);
  const phonePickedOn = isPhone && strokePicked && Boolean(selectedStrokeStyle || groupSheet) && !pickedTextMark && !annotationToolOn;
  // The Counter has its own strip and settings.
  const counterOn = (activeTool === "counter" || (strokePicked && pickedCounter)) && activeViewer.walkthroughId
    ? {
        walkthroughId: activeViewer.walkthroughId,
        picked: pickedCounter,
        armed: activeTool === "counter",
        onArm: () => handleClick("counter"),
      }
    : null;
  const phoneCounterOn = isPhone && Boolean(counterOn);
  const phoneStripOn = isPhone && (annotationToolOn || phonePickedOn) && activeTool !== "counter";
  const phoneMoreOn = phoneStripOn || phoneCounterOn;
  const sheetTool = phoneCounterOn ? "counter" : phonePickedOn ? groupSheet?.values.tool ?? pickedTool ?? "pen" : activeTool;
  const [moreFor, setMoreFor] = useState<string | null>(null);
  const [sheetTab, setSheetTab] = useState<ToolSheetTab>("shape");
  const moreOpen = phoneMoreOn && moreFor === sheetTool;
  const toolName = VIEWER_TOOLS.find((tool) => tool.id === sheetTool)?.label ?? "this tool";
  const moreLabel = `More settings for ${toolName}`;
  const armedSheet = useArmedToolSheetBinding(activeTool);
  const applyPickedInk = (patch: WalkthroughStrokeStylePatch, meta?: ColourChangeMeta) => {
    if (activeViewer.isActive && activeViewer.walkthroughId) {
      dispatchWalkthroughEvent("walkthrough.stroke.style.requested", {
        walkthroughId: activeViewer.walkthroughId,
        patch,
        phase: meta?.phase,
      });
    }
  };
  const sheetBinding = phonePickedOn && selectedStrokeStyle
    ? pickedToolSheetBinding(selectedStrokeStyle, sheetTool, applyPickedInk, opacityMarks.length > 0)
    : phonePickedOn && groupSheet ? groupSheet : armedSheet;
  const openSheet = (tab: ToolSheetTab) => {
    setSheetTab(tab);
    setMoreFor(sheetTool);
  };
  // A pinned tool's Settings (KAL-1066). The pin arms its tool first, so on a
  // phone the sheet is ready for it by name. On a computer the settings are the
  // row under the tool bar: a hidden tool bar comes back and the row is pointed
  // at.
  const [toolBarHidden, setToolBarHidden] = useToolBarHidden();
  useEffect(() => {
    if (!activeViewer.isActive) return undefined;
    const onAsk = (event: Event) => {
      const { tool, keyboard } = (event as CustomEvent<{ tool: string; keyboard: boolean }>).detail;
      if (isPhone) {
        setSheetTab("shape");
        setMoreFor(tool);
        return;
      }
      const hidden = !isPhone && toolBarHidden;
      if (hidden) setToolBarHidden(false);
      window.setTimeout(() => showToolSettingsRow(document.querySelector("[data-testid=viewer-tool-subrow]"), {
        wash: "var(--accent-bg)", keyboard,
      }), hidden ? 240 : 40);
    };
    window.addEventListener(OPEN_TOOL_SETTINGS_EVENT, onAsk);
    return () => window.removeEventListener(OPEN_TOOL_SETTINGS_EVENT, onAsk);
  }, [activeViewer.isActive, isPhone, setToolBarHidden, toolBarHidden]);
  const sheetIsText = sheetTool === "text" || sheetTool === "callout";
  // A box open for typing, a new one still being placed included.
  const typingBox = editingText || (textTyping && sheetIsText);
  const moreSheet = phoneMoreOn && typeof document !== "undefined"
    ? createPortal(
        counterOn && phoneCounterOn
          ? <CounterToolSheet open={moreOpen} onClose={() => setMoreFor(null)} {...counterOn} />
          : <PhoneToolSheet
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

  /** On a phone a second tap on the open group closes it and goes back to Pan, as in Survey and Drawboard. */
  function closeOpenGroup(group: NonNullable<typeof activeGroup>): boolean {
    if (!toolsInRail || !groupLit || activeGroup !== group) return false;
    // Its tools are put away already: this press brings them back.
    if (rowFolded) setFoldedRow(null);
    else handleClick("pan");
    return true;
  }

  function openGroup(group: NonNullable<typeof activeGroup>, tool: ToolId, button: HTMLButtonElement, keyboard: boolean) {
    if (closeOpenGroup(group)) return;
    handleClick(tool);
    revealGroup(button, keyboard);
  }

  function revealGroup(button: HTMLButtonElement, keyboard: boolean) {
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
      if (toolsInRail) {
        // In a short window the whole rail scrolls, not the tools' column (phone-rail.css).
        const column = getComputedStyle(row).overflowY === "visible" ? row.closest<HTMLElement>('[data-testid="floor-rail-strip"]') : null;
        revealRailTools(column ?? row, toolSlot, active);
      }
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
            style={toolRowLeft === null ? undefined : { marginLeft: toolRowLeft, marginRight: 0 }}
            className={`flex items-center desk:mx-auto viewer-tool-groups${toolsInRail ? " flex-col gap-0" : " min-w-max gap-[var(--chrome-tool-gap)]"}${isReadonly ? " viewer-tool-groups--readonly" : ""}`}
          >
            <ToolbarToolButton
              tool={panTool}
              // With a row held open its group is lit, as in Survey, and Pan is not.
              activeTool={rowHeld ? null : pageTool}
              onClick={handleClick}
            />
            <ToolbarToolButton
              tool={selectTool}
              name={selectedMode.label}
              activeTool={pageTool}
              onClick={(toolId) => {
                if (selection.mode === "text") {
                  selection.choose("rectangle");
                  return;
                }
                handleClick(toolId);
              }}
            />
            {isReadonly && selectOptionsOn && !isPhone ? selectionButtons : null}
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
                    aria-label="Draw"
                    data-tool-group={true}
                    data-tool-switch="true"
                    aria-pressed={groupLit && activeGroup === "draw"}
                    onClick={(event) => openGroup("draw", drawTool.id, event.currentTarget, event.detail === 0)}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="draw-group" />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Shapes">
                  <button
                    type="button"
                    aria-label="Shapes"
                    data-tool-group={true}
                    data-tool-switch="true"
                    aria-pressed={groupLit && activeGroup === "shapes"}
                    onClick={(event) => openGroup("shapes", shapeTool.id, event.currentTarget, event.detail === 0)}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="shapes-group" />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label={textGroupHint}>
                  <button
                    type="button"
                    aria-label="Text"
                    data-tool-group={true}
                    data-tool-switch="true"
                    aria-pressed={groupLit && activeGroup === "text"}
                    onClick={(event) => openGroup("text", textTool.id, event.currentTarget, event.detail === 0)}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="text-group" />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Measure">
                  <button
                    type="button"
                    aria-label="Measure"
                    data-tool-group={true}
                    data-tool-switch="true"
                    aria-pressed={groupLit && activeGroup === "measure"}
                    onClick={(event) => {
                      if (isDepthMeasureKind(measureKindForTool(measureTool.id as MeasureToolId))) {
                        // Survey never starts a tool that asks a size first: its card
                        // opens when the tool itself is picked.
                        if (closeOpenGroup("measure") || (activeGroup === "measure" && groupLit)) return;
                        holdRow("measure");
                        revealGroup(event.currentTarget, event.detail === 0);
                      } else openGroup("measure", measureTool.id, event.currentTarget, event.detail === 0);
                    }}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="measure-group" />
                  </button>
                </ToolButtonTooltip>
                <ToolButtonTooltip label="Insert">
                  <button
                    type="button"
                    aria-label="Insert"
                    data-tool-group={true}
                    data-tool-switch="true"
                    aria-pressed={groupLit && activeGroup === "insert"}
                    onClick={(event) => {
                      if (lastInsertTool !== "page-comment") {
                        openGroup("insert", lastInsertTool, event.currentTarget, event.detail === 0);
                        return;
                      }
                      if (closeOpenGroup("insert") || isReadonly || (activeGroup === "insert" && groupLit)) return;
                      // Where a page can't take a comment, the next tool of the row, as Survey's.
                      if (!commentReady || !commentWalk) {
                        openGroup("insert", INSERT_ARMED_TOOLS[0], event.currentTarget, event.detail === 0);
                        return;
                      }
                      openInsertRow();
                      requestPageComment(commentWalk);
                      revealGroup(event.currentTarget, event.detail === 0);
                    }}
                    className={TOOL_BUTTON}
                  >
                    <ViewerToolIcon icon="insert-group" />
                  </button>
                </ToolButtonTooltip>
                <div className="relative flex shrink-0 items-center">
                  <div ref={setToolSlot} className="flex items-center gap-[var(--chrome-tool-gap)]">
                    {selectOptionsOn && !isPhone ? (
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
                        <div className="flex items-center gap-[var(--chrome-tool-gap)]" data-chrome-strip="true" data-testid="viewer-set-tools">
                          {/* Survey's Insert row, in its order (toolbarRows.js FIVE_GROUP_INSERT_IDS). */}
                          {activeGroup === "insert" && activeViewer.walkthroughId ? (
                            <PageCommentToolButton
                              walkthroughId={activeViewer.walkthroughId}
                              className={TOOL_BUTTON}
                              onOpen={openInsertRow}
                            />
                          ) : null}
                          {activeGroup === "insert" && insertImageOn && activeViewer.walkthroughId ? (
                            <ImageInsertButton
                              walkthroughId={activeViewer.walkthroughId}
                              className={TOOL_BUTTON}
                              // Survey shuts the Stamp card first, so the next click
                              // picks the picture and never stamps (#801).
                              onOpen={() => {
                                setSignatureCardOpen(false);
                                openInsertRow();
                              }}
                              onPicked={(aim) => (aim ? handleClick("select") : openInsertRow())}
                            />
                          ) : null}
                          {activeGroup === "insert" ? (
                            <>
                              <ToolbarToolButton tool={insertTool("hyperlink")} activeTool={activeTool} onClick={handleClick} />
                              <InsertActionButton label="Audio note" icon="audio-note" onClick={openAudioNote} />
                              <ToolbarToolButton tool={insertTool("snapshot")} activeTool={activeTool} onClick={handleClick} />
                              <InsertActionButton label="Signature" icon="signature" pressed={signatureOpen} onClick={toggleSignatureCard} />
                              <ToolbarToolButton tool={insertTool("stamp")} activeTool={activeTool} onClick={handleClick} />
                            </>
                          ) : null}
                          {activeGroup === "text" ? (
                            <>
                              {setTools
                                .filter((tool) => tool.id !== "text-highlight" && tool.id !== "area-redact")
                                .map((tool) => (
                                  <ToolbarToolButton
                                    key={tool.id}
                                    tool={tool}
                                    activeTool={activeTool}
                                    onClick={handleClick}
                                  />
                                ))}
                              {/* A phone marks words from Select's Text, as Survey's. */}
                              {(toolsInRail ? [] : TEXT_MARKUP_BUTTONS).map((button) => {
                                const isActive =
                                  activeTool === "text-highlight" &&
                                  activeTextMarkupKind === button.kind;
                                return (
                                  <ToolButtonTooltip key={button.kind} label={button.label}>
                                    <button
                                      type="button"
                                      onClick={() => handleTextMarkupPick(button.kind)}
                                      data-tool={button.kind === "highlight" ? "text-highlight" : `text-${button.kind}`}
                                      data-tool-switch="true"
                                      aria-pressed={isActive}
                                      data-active={isActive}
                                      aria-label={button.label}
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
                              <ToolbarToolButton tool={AREA_REDACT_TOOL} activeTool={activeTool} onClick={handleClick} />
                            </>
                          ) : activeGroup === "insert" || (suiteMatch && (activeGroup === "draw" || activeGroup === "measure")) ? null : (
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
                                    { id: "measure-scale", kind: "scale" },
                                    ...MEASURE_ROW.map((id) => VIEWER_TOOLS.find((tool) => tool.id === id)!)
                                      .map((tool) => ({ id: tool.id, kind: "tool" as const, tool })),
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
      // No fade on a phone: the bar paints to the screen's edge, as Survey's.
      // A mask here also fades the bar's own fill and shows the page behind it.
      style={isPhone ? undefined : settingsFadeStyle}
      inert={textActionsOnStrip}
      // Its settings stand under the tool icons, panel open or not, and give way
      // only where a panel would cover them (.viewer-settings-row).
      data-panel-glide-unclip
      data-testid="viewer-tool-subrow"
      className="viewer-settings-row relative flex h-[var(--chrome-bar-h)] min-w-0 items-center overflow-x-auto overflow-y-hidden border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-[var(--kv-size-tool-bar-pad)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden phone:h-12 phone:px-2"
    >
      <div ref={setSettings} data-panel-glide="move" className="mx-auto flex w-max shrink-0 items-center gap-1.5"
        style={fading ? { visibility: "hidden" } : undefined}>
        {phoneSelectOn ? <PhoneSelectStrip selection={selection} /> : null}
        {activeGroup === "node" ? nodeDock : null}
        {nodePicked ? <div ref={setToolbarSlot} /> : null}
        {phoneStripOn && !phoneCounterOn ? (
          <PhoneToolStrip key={sheetTool} binding={sheetBinding} picked={phonePickedOn} editing={typingBox} />
        ) : counterOn ? (
          <CounterSettings {...counterOn} phone={isPhone} />
        ) : textMarkRow ? (
          <TextMarkSettings
            picked={
              pickedTextMark && selectedStrokeStyle
                ? {
                    kind: pickedTextMark.kind,
                    paint: { color: selectedStrokeStyle.color, opacity: selectedStrokeStyle.opacity ?? 1 },
                    overlapMode: pickedTextMark.overlapMode,
                    onChange: applyPickedInk,
                  }
                : null
            }
          />
        ) : annotationToolOn ? (
          <AnnotationToolDock activeTool={dockTool} placement="command-bar" onPickTool={onToolChange} />
        ) : null}
        {/* A box open for typing has its words' controls on the strip, and no
            "Aa" or "…", as Survey's. */}
        {phoneMoreOn && sheetIsText && !typingBox ? (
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
                <span aria-hidden="true" className="phone-strip__aa">Aa</span>
              </button>
            </ToolButtonTooltip>
          </>
        ) : null}
        {phoneMoreOn && !sheetIsText ? <span className="chrome-divider" aria-hidden="true" /> : null}
        {phoneMoreOn && !typingBox ? (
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
              <MoreDots />
            </button>
          </ToolButtonTooltip>
        ) : null}
        {strokePicked && selectedStrokeStyle && !pickedTextMark && !phonePickedOn ? (
          <StrokeStyleFlyout
            activeTool={activeTool}
            activeWalkthroughId={activeViewer.walkthroughId}
            ownsActiveViewer={activeViewer.isActive}
            selectedStyle={selectedStrokeStyle}
            opacityMarks={opacityMarks}
            // A mark just drawn keeps its row when it gets its saved id.
            pick={pickedMarks[0]?.id.replace(/^optimistic-/, "")}
          />
        ) : strokePicked && several && activeViewer.walkthroughId && !phonePickedOn ? (
          <GroupStyleRow
            key={[...pickedMarks.map((mark) => savedMarkId(mark.id)), ...pickedPdf.ids].join(",")}
            group={several}
            onStyle={requestGroupStyle}
          />
        ) : null}
      </div>
      <div ref={setSettingsLayer} aria-hidden="true" inert className="pointer-events-none absolute inset-0 flex items-center overflow-clip px-3" />
    </div>
  ) : null;

  // Survey's second row, for the picked words, sits under the settings.
  const belowBar = (
    <>
      {subRow}
      {textMarkRow && activeViewer.isActive ? (
        <div
          ref={setTextMarkRowSlot}
          data-testid="text-action-slot"
          className={`survey-panel ${toolsInRail ? "mobile-pdf-work-area absolute inset-x-0 top-0" : ""}`}
        />
      ) : null}
    </>
  );

  return (
    // Above the canvas layers (pinned tools dock z-75, notes rail z-90): the bar
    // itself never overlaps them, but its Share and tool menus drop over both.
    <div
      data-testid="viewer-toolbar"
      // Survey's Toolbars switch finds the bar by these (toolBarFold.js); a
      // read-only link has no switch, so its bar never hides.
      data-chrome-tool-bar={isReadonly ? undefined : ""}
      id={activeViewer.isActive && !isReadonly ? "chrome-top-host" : undefined}
      data-readonly={isReadonly ? "true" : "false"}
      // Phone with the tools in the left rail: the bar is one row, as
      // Survey's phone header (markup-chrome.css).
      data-tools-in-rail={toolsInRail ? "" : undefined}
      // mobile-pdf-header: Survey's own cards (RailFlyout.jsx) stay below it.
      // While Share is open the bar is over a picked mark's own bar (100): the
      // menu hangs in here, and that bar lay across its rows.
      className={`viewer-toolbar-bar relative z-[95] has-[[data-rail-menu]]:z-[101] shrink-0 border-b border-[var(--border-1)] bg-[var(--bg-chrome)]${activeViewer.isActive ? " mobile-pdf-header" : ""}`}
    >
      {/* On a computer use-tool-row-place.ts holds the tools where they are when
          the set of tools changes or the recording buttons come and go. */}
      <div ref={setHeaderGrid} className="viewer-toolbar-grid grid h-[calc(var(--chrome-bar-h)-1px)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-[var(--kv-size-tool-bar-pad)] phone:h-12 phone:gap-1 phone:px-1.5">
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
        ? belowBar
        : subRowPortalTarget
          ? createPortal(belowBar, subRowPortalTarget)
          : null}
      {moreSheet}
      {isPhone ? (
        <StampDrawer open={activeTool === "stamp" && activeViewer.isActive} walkthroughId={activeViewer.walkthroughId} onClose={openInsertRow} />
      ) : stampShown && activeViewer.isActive ? (
        <StampPickerCard walkthroughId={activeViewer.walkthroughId} belowRow={hasSubRow} leaving={stampLeaving} onClose={openInsertRow} />
      ) : null}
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
    <div className="flex items-center gap-[var(--chrome-tool-gap)] phone:gap-0">
      {(["undo", "redo"] as const).map((direction) => {
        // A press while something saves waits its turn, so the button stays on:
        // what is being saved can be undone too.
        const available =
          direction === "undo"
            ? availability.canUndo || availability.busy
            : availability.canRedo;
        const disabled = !walkthroughId || !ownsActiveViewer || !available;
        const label = direction === "undo" ? "Undo" : "Redo";
        const hint = disabled ? `Nothing to ${direction}` : label;
        return (
          <ToolButtonTooltip key={direction} label={hint}>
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
              className={`${TOOL_BUTTON} text-[var(--text-1)]`}
            >
<SuiteIcon icon={direction === "undo" ? iconUndo : iconRedo} className="h-3.5 w-3.5" />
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

/** The picked mark's settings, in the same pills the tool bar uses. */
function StrokeStyleFlyout({
  activeWalkthroughId,
  ownsActiveViewer,
  selectedStyle,
  opacityMarks,
  pick,
}: {
  pick: string | undefined;
  activeTool: ToolId;
  activeWalkthroughId: string | null;
  ownsActiveViewer: boolean;
  selectedStyle: WalkthroughStrokeSelectionStyle;
  opacityMarks: readonly AnnotationRecord[];
}) {
  const curveOn = useWebFeatureOn("spline-polyline");
  const suiteMatch = useWebFeatureOn("suite-match");
  const applyInk = (patch: WalkthroughStrokeStylePatch, meta?: ColourChangeMeta) => {
    if (ownsActiveViewer && activeWalkthroughId) {
      dispatchWalkthroughEvent("walkthrough.stroke.style.requested", {
        walkthroughId: activeWalkthroughId,
        patch,
        phase: meta?.phase,
      });
    }
  };
  const shapeTool = selectedStyle.shapeKind ? `shape-${selectedStyle.shapeKind}` : null;
  const fillable = Boolean(shapeTool && FILL_TOOLS.has(shapeTool));
  const colourTool =
    selectedStyle.kind === "highlighter"
      ? "highlighter"
      : selectedStyle.link
      ? "hyperlink"
      : fillable && shapeTool
        ? shapeTool
        : shapeTool ?? "pen";

  if (selectedStyle.textKind) {
    return (
      <div data-testid="stroke-style-panel" data-panel-tool="select" className="flex items-center gap-1.5">
        <TextToolSettings
          target={pick}
          kind={selectedStyle.textKind}
          color={selectedStyle.color}
          opacity={selectedStyle.opacity ?? 1}
          fontSizePx={selectedStyle.fontSizePx ?? selectedStyle.widthPx}
          format={selectedStyle.textFormat}
          canMoveUpDown={selectedStyle.canMoveUpDown}
          onInk={applyInk}
          onFontSize={(fontSizePx) => applyInk({ fontSizePx })}
          onFormat={(textFormat, meta) => applyInk({ textFormat }, meta)}
          onEditText={() => {
            if (ownsActiveViewer && activeWalkthroughId) {
              dispatchWalkthroughEvent("walkthrough.stroke.text.edit.requested", { walkthroughId: activeWalkthroughId });
            }
          }}
        />
      </div>
    );
  }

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
        lineStyle={selectedStyle.lineStyle}
        widthPx={selectedStyle.widthPx}
        onChange={(change, meta) => {
          const patch: WalkthroughStrokeStylePatch = {};
          if (change.color) patch.color = change.color.toLowerCase();
          if (change.opacity !== undefined) patch.opacity = change.opacity;
          if (change.fillColor !== undefined) patch.fillColor = change.fillColor;
          if (change.fillOpacity !== undefined) patch.fillOpacity = change.fillOpacity;
          applyInk(patch, meta);
        }}
      />
      <span className="chrome-divider" aria-hidden="true" />
      {!selectedStyle.shapeKind &&
      selectedStyle.penType !== undefined ? (
        <PenTypeMenu
          value={selectedStyle.penType}
          onPick={(penType) => applyInk({ penType })}
        />
      ) : null}
      <WidthPill value={selectedStyle.widthPx} onChange={(widthPx) => applyInk({ widthPx })} />
      {suiteMatch && activeWalkthroughId && opacityMarks.length > 0 ? (
        <>
          {fillable || (selectedStyle.kind === "pen" && !selectedStyle.shapeKind)
            || selectedStyle.kind === "highlighter" || isPickedLine(selectedStyle) ? (
              <SelectionOpacityPill
                key={savedMarkId(opacityMarks[0]!.id)}
                walkthroughId={activeWalkthroughId}
                marks={opacityMarks}
                kind={fillable ? "border" : "opacity"}
              />
          ) : null}
          {fillable && showsFillOpacity(selectedStyle.fillColor, selectedStyle.fillOpacity ?? DEFAULT_FILL_OPACITY) ? (
            <SelectionOpacityPill key={`fill:${savedMarkId(opacityMarks[0]!.id)}`} walkthroughId={activeWalkthroughId} marks={opacityMarks} kind="fill" />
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
          {selectedStyle.shapeKind === "polyline" && (!selectedStyle.measure || selectedStyle.measureKind === "polylength") && curveOn ? (
            <CurveControl
              value={selectedStyle.curved === true}
              onChange={(curved) => applyInk({ curved })}
            />
          ) : null}
          {takesEndings(selectedStyle.shapeKind, selectedStyle.measureKind) ? (
            <EndsPill
              start={selectedStyle.startArrowhead ?? "none"}
              end={selectedStyle.endArrowhead ?? "none"}
              onChange={(side, head) => applyInk(side === "start" ? { startArrowhead: head } : { endArrowhead: head })}
            />
          ) : null}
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
