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

/** Native's tool as the page's (the web viewer's own tool names). */
export function bridgeToolOf(tool: string): BridgeTool {
  if (tool === "node") return "place-node";
  if (tool === "select") return "select";
  if (tool === "pan") return "pan";
  return DRAW_TOOLS[tool as DrawTool] ?? "pan";
}
