/**
 * Which marks a tool may pick, and what a press does to the pick. The rules
 * are Survey's own table (selectModes.js, copied byte for byte); this file only
 * gives Walkthru's tools and marks the names that table knows (KAL-987).
 */
import {
  canToolGrabSelection,
  canToolPickAnyGroup,
  canToolPickMark,
  getToolSwitchSelectionClearReason,
  resolveTextDoubleClick,
  resolveToolPress,
  type PressAnswer,
} from "@/vendor/survey-viewer/src/utils/selectModes.js";
import { shouldAutoSelectAfterCommit } from "@/vendor/survey-viewer/src/utils/autoSelectAfterCommit.js";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";

const SURVEY_TOOL: Readonly<Record<string, string>> = {
  "place-node": "survey-marker",
  "shape-rect": "rect",
  "shape-ellipse": "ellipse",
  "shape-line": "line",
  "shape-arrow": "arrow",
  "shape-polygon": "polygon",
  "shape-cloud": "polygon",
  "shape-polyline": "polyline",
  "measure-length": "polyline",
  "measure-perimeter": "polyline",
  "measure-angle": "polyline",
  "measure-area": "polygon",
  "measure-polylength": "polyline",
  "measure-wall-area": "polygon",
  "measure-volume": "polygon",
};

const surveyTool = (tool: string) => SURVEY_TOOL[tool] ?? tool;

type Mark = { stroke: Pick<CanonicalAnnotationStroke, "text" | "textMarkup" | "image" | "shape" | "measure" | "link"> };

/** The tool group that makes a mark; null when no group's tool does (a stamp, a picture, a text highlight). */
export function markGroup({ stroke }: Mark): "draw" | "shape" | "review" | "link" | null {
  if (stroke.link) return "link";
  if (stroke.textMarkup || stroke.image) return null;
  if (stroke.text) return stroke.text.kind === "stamp" ? null : "review";
  return stroke.shape || stroke.measure ? "shape" : "draw";
}

export const canPickMark = (tool: string, mark: Mark) => canToolPickMark(surveyTool(tool), markGroup(mark));

/** A Shapes or Text tool: it draws, and a click picks a mark of its own group. */
export const picksOwnGroup = (tool: string) =>
  !["select", "pan", "place-node"].includes(tool) && canToolPickAnyGroup(surveyTool(tool));

/** May a press under `tool` move or resize what is picked? */
export const canGrabPick = (tool: string, picked: readonly Mark[]) =>
  canToolGrabSelection(surveyTool(tool), picked.map(markGroup));

export function toolPress(
  tool: string,
  mark: Mark | null,
  options: { hasSelection: boolean; shiftKey: boolean; measuresFromEnd?: boolean },
): PressAnswer {
  return resolveToolPress({
    tool: surveyTool(tool),
    target: !mark ? "empty" : mark.stroke.text ? "text" : "mark",
    markGroup: mark ? markGroup(mark) : null,
    ...options,
  });
}

/** A new shape comes up picked, so its grabbers are there at once. Ink does not. */
export const picksWhenDrawn = (tool: string) => shouldAutoSelectAfterCommit(surveyTool(tool));

/**
 * The tool on after marks are pasted or placed, and so picked: one that may
 * not hold them goes down to Select, as Survey's resolveToolAfterPaste.
 */
export const toolAfterPlacing = (tool: string, placed: readonly Mark[]) =>
  tool === "pan" || tool === "select" || placed.length === 0 || (picksOwnGroup(tool) && placed.every((mark) => canPickMark(tool, mark)))
    ? tool
    : "select";

/** Pan, Select and Text Select keep the pick; every other tool drops it. */
export const toolSwitchDropsPick = (from: string, to: string) =>
  getToolSwitchSelectionClearReason(surveyTool(from), surveyTool(to)) !== null;

/** A mouse double-click on text that was not picked only picks it. */
export const doubleClickEditsText = (tool: string, wasPicked: boolean, pointerType: string) =>
  resolveTextDoubleClick({ tool: surveyTool(tool), wasSelected: wasPicked, pointerType }) === "edit";
