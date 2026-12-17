// Native's records as the phone plan page on Survey's engine reads them
// (KAL-953 step 2; packages/shared phone-plan-bridge). Pure maps.
import type { BridgeMark, BridgeNode, BridgeNodeType, BridgeTool } from "@walkthrough/shared";
import type { LocalNode, LocalNodeType } from "@/storage/localDatabase";
import type { DrawTool, PlanMark } from "./marks";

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

/**
 * Marks the page saved through native this visit, kept over the list native
 * last read: native's own mark list catches up only on its next read, and an
 * older copy must never take a newer mark back off the page.
 */
export function mergeSavedMarks(listed: readonly BridgeMark[], saved: ReadonlyMap<string, BridgeMark | null>): BridgeMark[] {
  const byId = new Map(listed.map((mark) => [mark.id, mark]));
  for (const [id, mark] of saved) {
    const current = byId.get(id);
    if (mark === null) {
      byId.delete(id);
      continue;
    }
    if (!current || current.revision <= mark.revision) byId.set(id, mark);
  }
  return [...byId.values()];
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

/** Native's tool as the page's (the web viewer's own tool names). */
export function bridgeToolOf(tool: string): BridgeTool {
  if (tool === "node") return "place-node";
  if (tool === "select") return "select";
  if (tool === "pan") return "pan";
  return DRAW_TOOLS[tool as DrawTool] ?? "pan";
}
