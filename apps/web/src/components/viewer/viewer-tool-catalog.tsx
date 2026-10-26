"use client";
import type {MeasureToolId} from "./measure-tool-dock";
import type {ShapeToolId} from "./stroke-layer/shape-geometry";
import {SurveyIcon} from "./survey/SurveyIcon";
import {useSelectionSettings} from "./survey/selection-mode-store";
import {getSelectModeIconName,type SelectMode} from "./survey/utils/selectModes";
export type ToolId =
  | "select"
  | "text-select"
  | "pan"
  | "place-node"
  | "pen"
  | "highlighter"
  | "eraser"
  | "text"
  | "callout"
  | MeasureToolId
  | ShapeToolId;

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
    | MeasureToolId
    | ShapeToolId;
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
  {id:"shape-polygon",icon:"shape-polygon",label:"Polygon",ariaLabel:"Polygon tool"},
  {id:"shape-polyline",icon:"shape-polyline",label:"Polyline",ariaLabel:"Polyline tool"},
  {id:"measure-length",icon:"measure-length",label:"Length",ariaLabel:"Length tool"},
  {id:"measure-area",icon:"measure-area",label:"Area",ariaLabel:"Area tool"},
  { id: "text", icon: "survey-text", label: "Text", ariaLabel: "Text tool" },
  {
    id: "callout",
    icon: "survey-callout",
    label: "Callout",
    ariaLabel: "Callout tool",
  },
];

type IconName=(typeof VIEWER_TOOLS)[number]["icon"];
export function ViewerToolIcon({ icon, selectionMode, size = 20 }: { icon: IconName; selectionMode?: SelectMode; size?: number }) {
  const selection=useSelectionSettings();
  const names: Record<IconName, string> = {
    "survey-select": "select", "survey-pan": "pan", "record-node": "record-node",
    "survey-pen": "pen", "survey-highlighter": "highlighter", "survey-eraser-ccw": "eraser",
    "measure-length":"measureLength", "measure-area":"measureArea", "shape-polygon":"polygon", "shape-polyline":"polyline",
    "shape-line": "line", "shape-arrow": "arrow", "shape-rect": "rect", "shape-ellipse": "ellipse",
    "survey-text": "textBox", "survey-callout": "callout",
  };
  if (icon === "record-node") return <svg viewBox="0 0 24 24" aria-hidden="true" style={{ width: size, height: size }}><circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" strokeWidth="1.5"/><circle cx="12" cy="12" r="3.4" fill="currentColor"/></svg>;
  return <SurveyIcon name={icon === "survey-select" ? getSelectModeIconName(selectionMode ?? selection.mode) : names[icon]} size={size} />;
}

