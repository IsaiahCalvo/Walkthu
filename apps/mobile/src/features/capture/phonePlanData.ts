// Native's records as the phone plan page on Survey's engine reads them
// (KAL-953 step 2; packages/shared phone-plan-bridge). Pure maps.
import type {
  BridgeMark,
  BridgeNode,
  BridgeNodeType,
  BridgeStyleTool,
  BridgeStyles,
  BridgeTool,
  BridgeToolStyle,
} from "@walkthrough/shared";
import type { LocalNode, LocalNodeType } from "@/storage/localDatabase";
import type { DrawTool, EraserMode, PlanMark } from "./marks";
import type { MeasureKind } from "./pageMeasure";
import type { PaperGuide } from "./PlanPaper";
import { DEFAULT_ARROW_HEAD, paintFor, textFrameWidthPx, type PaintTool, type ToolPaint, type ToolPaints } from "./toolPaint";

/** A Node as the page draws it. Native keeps Node places in percent; the bridge in fractions. */
export function bridgeNodeOf(node: LocalNode, floorId: string): BridgeNode {
  return {
    id: node.id,
    floorId: node.floor_id ?? floorId,
    pageIndex: node.page_index,
    xPct: Math.min(1, Math.max(0, node.x / 100)),
    yPct: Math.min(1, Math.max(0, node.y / 100)),
    title: node.title,
    nodeTypeId: node.node_type_id,
    updatedAt: node.base_updated_at ?? "",
  };
}

export function bridgeNodeTypeOf(type: LocalNodeType, iconUrls: Readonly<Record<string, string>>): BridgeNodeType {
  const path = type.icon_storage_path ?? null;
  return {
    id: type.id,
    name: type.name,
    templateId: type.template_id,
    color: type.color,
    fillColor: type.fill_color ?? null,
    textColor: type.text_color ?? null,
    glyph: type.glyph ?? null,
    iconUrl: path ? (iconUrls[path] ?? null) : null,
    iconMode: type.icon_mode ?? null,
    iconOffsetX: type.icon_offset_x ?? null,
    iconOffsetY: type.icon_offset_y ?? null,
    iconScale: type.icon_scale ?? null,
  };
}

export function bridgeMarkOf(mark: PlanMark): BridgeMark {
  return {
    id: mark.id,
    floorId: mark.floor_id,
    pageIndex: mark.page_index,
    kind: mark.kind ?? "pen",
    stroke: mark.stroke,
    revision: mark.version,
    updatedAt: mark.updated_at ?? "",
  };
}

/** The floor's live marks for the page: none while marks are hidden. */
export function floorMarks(marks: readonly PlanMark[], walkthroughId: string, floorId: string, hidden: boolean): BridgeMark[] {
  if (hidden) return [];
  return marks
    .filter((mark) => !mark.deleted_at && mark.walkthrough_id === walkthroughId && mark.floor_id === floorId)
    .map(bridgeMarkOf);
}

/** A mark the page saved through native this visit: its newest copy, or its delete, at the revision saved. */
export type SavedMark = { mark: BridgeMark | null; revision: number };

/**
 * Marks the page saved through native this visit, kept over the list native
 * last read: native's own mark list catches up only on its next read, and an
 * older copy must never take a newer mark back off the page. A delete saved
 * here loses to a later revision in the list (the mark was brought back
 * since, here or elsewhere), as a saved copy does.
 */
export function mergeSavedMarks(listed: readonly BridgeMark[], saved: ReadonlyMap<string, SavedMark>): BridgeMark[] {
  const byId = new Map(listed.map((mark) => [mark.id, mark]));
  for (const [id, { mark, revision }] of saved) {
    const current = byId.get(id);
    if (current && current.revision > revision) continue;
    if (mark === null) byId.delete(id);
    else byId.set(id, mark);
  }
  return [...byId.values()];
}

/** What saving the engine plan's mark changes needs from the capture screen. */
export type EngineMarkSaveDeps<Result extends { ok: boolean }> = {
  walkthroughId: string;
  apply: (mutation: { walkthroughId: string; mutationId: string; operations: readonly unknown[] }) => Promise<Result>;
  /** Native's own mark list reads the phone again, so a later open sends what was saved. */
  reload: () => Promise<unknown>;
  sync: () => Promise<unknown>;
};

/**
 * Saves one mark change from the engine plan on the phone, then has native's
 * mark list read it back (a crash reload or floor switch re-opens the page
 * from that list, which only catches up on its own otherwise) and starts a
 * sync. Neither follow-up holds up the page's answer.
 */
export async function saveEngineMarks<Result extends { ok: boolean }>(
  mutation: { walkthroughId: string; mutationId: string; operations: readonly unknown[] },
  deps: EngineMarkSaveDeps<Result>,
): Promise<Result | { ok: false; reason: string }> {
  if (mutation.walkthroughId !== deps.walkthroughId) return { ok: false, reason: "This walkthrough isn't open." };
  const result = await deps.apply(mutation);
  if (result.ok) {
    void deps.reload().catch(() => undefined);
    void deps.sync().catch(() => undefined);
  }
  return result;
}

const DRAW_TOOLS: Partial<Record<DrawTool, BridgeTool>> = {
  pen: "pen",
  highlighter: "highlighter",
  eraser: "eraser",
  rectangle: "shape-rect",
  ellipse: "shape-ellipse",
  cloud: "shape-cloud",
  polygon: "shape-polygon",
  polyline: "shape-polyline",
  line: "shape-line",
  arrow: "shape-arrow",
  text: "text",
  callout: "callout",
};

const MEASURE_TOOLS: Record<MeasureKind, BridgeTool> = {
  // Page scale asks for the known distance on the page (measure.setScale);
  // its "Draw a line" measures with Length.
  "Page scale": "measure-length",
  Length: "measure-length",
  // The web's Length takes as many corners as you tap.
  Polylength: "measure-length",
  Perimeter: "measure-perimeter",
  Area: "measure-area",
  Angle: "measure-angle",
};

/** Native's tool as the page's (the web viewer's own tool names; Counter stays native's). */
export function bridgeToolOf(tool: string, measureKind: MeasureKind = "Length"): BridgeTool {
  if (tool === "node") return "place-node";
  if (tool === "select") return "select";
  if (tool === "pan") return "pan";
  if (tool === "measure") return MEASURE_TOOLS[measureKind] ?? "measure-length";
  if (tool === "counter") return "counter";
  return DRAW_TOOLS[tool as DrawTool] ?? "pan";
}

const MEASURE_STYLE_TOOLS: readonly BridgeStyleTool[] = ["measure-length", "measure-area", "measure-perimeter", "measure-angle"];

const STYLE_TOOLS: ReadonlyArray<readonly [PaintTool, BridgeStyleTool]> = [
  ["pen", "pen"],
  ["highlighter", "highlighter"],
  ["text", "text"],
  ["callout", "callout"],
  ["rectangle", "shape-rect"],
  ["ellipse", "shape-ellipse"],
  ["line", "shape-line"],
  ["arrow", "shape-arrow"],
  ["polyline", "shape-polyline"],
  ["polygon", "shape-polygon"],
  ["cloud", "shape-cloud"],
];

/**
 * Native's palette (each tool's paint, as its strip and settings sheet set
 * it, defaults filled in) in the web's stroke style terms, and its eraser:
 * whole marks unless the strip's Full | Partial is on Partial.
 */
export function bridgeStylesOf(
  paints: ToolPaints,
  eraserRadius: number,
  eraserMode: EraserMode = "entire",
  measurePaint?: ToolPaint,
): BridgeStyles {
  const tools: Partial<Record<BridgeStyleTool, BridgeToolStyle>> = {};
  for (const [tool, webTool] of STYLE_TOOLS) {
    const paint = paintFor(tool, paints);
    const style: BridgeToolStyle = { color: paint.color, widthPx: paint.widthPx };
    if (paint.opacity !== undefined) style.opacity = paint.opacity;
    if (tool === "text" || tool === "callout") {
      style.fontSizePx = paint.fontSizePx;
      const format: Record<string, unknown> = { ...paint.textStyle };
      if (tool === "callout") {
        // The callout's frame lives in its words' format on the web (paintStroke does the same).
        format.borderWidth = paint.widthPx;
        if (paint.borderColor && paint.borderColor !== paint.color) format.borderColor = paint.borderColor;
        if (paint.fillColor) format.fillColor = paint.fillColor;
        if (paint.lineStyle && paint.lineStyle !== "solid") format.lineStyle = paint.lineStyle;
        // The callout's opacity is its frame's; its words stay solid.
        delete style.opacity;
      } else {
        // A text box's frame (the strip's swatch, width and line style), when it has one.
        if (paint.borderColor) {
          format.borderColor = paint.borderColor;
          format.borderWidth = textFrameWidthPx(paint);
          if (paint.lineStyle && paint.lineStyle !== "solid") format.lineStyle = paint.lineStyle;
        }
        if (paint.fillColor) format.fillColor = paint.fillColor;
      }
      if (Object.keys(format).length) style.textFormat = format;
    } else {
      if (paint.lineStyle && paint.lineStyle !== "solid") style.lineStyle = paint.lineStyle;
      if (paint.fillColor) {
        style.fillColor = paint.fillColor;
        style.fillOpacity = paint.fillOpacity ?? 1;
      }
      const head = tool === "arrow" ? (paint.head ?? DEFAULT_ARROW_HEAD) : paint.head;
      if (head && head !== "none") style.endArrowhead = head;
      if (paint.startHead && paint.startHead !== "none") style.startArrowhead = paint.startHead;
    }
    tools[webTool] = style;
  }
  // The Measure strip's line, for every measure kind (Survey's Measure strip).
  if (measurePaint) {
    const style: BridgeToolStyle = { color: measurePaint.color, widthPx: measurePaint.widthPx };
    if (measurePaint.opacity !== undefined) style.opacity = measurePaint.opacity;
    if (measurePaint.lineStyle && measurePaint.lineStyle !== "solid") style.lineStyle = measurePaint.lineStyle;
    for (const webTool of MEASURE_STYLE_TOOLS) tools[webTool] = style;
  }
  return { tools, eraser: { radiusPx: eraserRadius, mode: eraserMode } };
}

/** Native's Paper as the web's (paper-overlays.ts): ruled is notebook paper, graph is 1/4" graph paper. */
export function bridgePaperOf(paper: PaperGuide): string {
  if (paper === "Graph") return "graph-quarter-in";
  if (paper === "Ruled") return "notebook";
  return "none";
}

/**
 * Where a mark's Comment from the engine page opens native's comments sheet:
 * on the mark native has read (its own floor and page), else on the floor and
 * page the page named (a mark saved there that native hasn't read back yet),
 * else nowhere.
 */
export function engineCommentTarget(
  marks: readonly PlanMark[],
  target: { annotationId: string; floorId?: string; pageIndex?: number },
  who: { userId: string; walkthroughId: string },
): { userId: string; walkthroughId: string; floorId: string; pageIndex: number; annotationId: string } | null {
  const mark = marks.find((entry) => entry.id === target.annotationId && !entry.deleted_at);
  if (mark) {
    return { userId: who.userId, walkthroughId: mark.walkthrough_id, floorId: mark.floor_id, pageIndex: mark.page_index, annotationId: mark.id };
  }
  if (!target.floorId || target.pageIndex === undefined) return null;
  return { userId: who.userId, walkthroughId: who.walkthroughId, floorId: target.floorId, pageIndex: target.pageIndex, annotationId: target.annotationId };
}

/**
 * A Counter tap on the engine page: number it on the page in use ("here"),
 * make its page the one in use first ("switch"), or drop it (not counting,
 * or a page native doesn't show).
 */
export function engineCountStep(
  tap: { pageIndex: number },
  state: { counting: boolean; pageIndex: number; shown: ReadonlySet<number> | ReadonlyMap<number, unknown> },
): "here" | "switch" | null {
  if (!state.counting || !state.shown.has(tap.pageIndex)) return null;
  return tap.pageIndex === state.pageIndex ? "here" : "switch";
}
