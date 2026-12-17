// What the phone plan page shows, from what native sends (KAL-953 step 2).
// Native speaks the bridge's own shapes (packages/shared phone-plan-bridge);
// Walkthru's Node and mark layers read the web viewer's records. Pure maps,
// no DOM, so they are tested on their own.

import type {
  BridgeMark,
  BridgeNode,
  BridgeNodeType,
  BridgePage,
  WalkOpenPayload,
} from "@walkthrough/shared";
import type {
  AnnotationRecord,
  AnnotationStrokeShape,
  FloorRecord,
  NodeRecord,
  NodeTypeRecord,
} from "@/lib/walkthroughs";
import type { SheetPageSpec } from "@/components/viewer/survey-engine/sheet-document";
import type { SheetPageInfo } from "@/components/viewer/survey-engine/engine-viewer";
import type { AddedPage } from "@/components/viewer/page-order-display";
import { isAddedPageIndex } from "@/lib/page-order";

export function nodeRecord(node: BridgeNode): NodeRecord {
  return {
    id: node.id,
    floor_id: node.floorId,
    nodeTypeId: node.nodeTypeId,
    title: node.title,
    pageIndex: node.pageIndex,
    xPct: node.xPct,
    yPct: node.yPct,
    updated_at: node.updatedAt,
    created_during_recording_id: null,
  };
}

/** A Node as native stores it, from the web's record (a confirmed placement). */
export function bridgeNode(node: {
  id: string;
  floorId: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  title: string;
  nodeTypeId: string | null;
  updatedAt: string;
}): BridgeNode {
  return { ...node };
}

export function nodeTypeRecord(type: BridgeNodeType): NodeTypeRecord {
  return {
    id: type.id,
    template_id: type.templateId,
    walkthrough_id: null,
    name: type.name,
    color: type.color,
    fill_color: type.fillColor,
    text_color: type.textColor,
    glyph: type.glyph,
    icon_storage_path: type.iconUrl ? "phone" : null,
    icon_mode: type.iconMode,
    icon_offset_x: type.iconOffsetX,
    icon_offset_y: type.iconOffsetY,
    icon_scale: type.iconScale,
    iconSignedUrl: type.iconUrl,
  };
}

export function annotationRecord(walkthroughId: string, mark: BridgeMark): AnnotationRecord {
  return {
    id: mark.id,
    walkthrough_id: walkthroughId,
    floor_id: mark.floorId,
    pageIndex: mark.pageIndex,
    kind: mark.kind,
    stroke: mark.stroke as AnnotationStrokeShape,
    revision: mark.revision,
    updated_at: mark.updatedAt,
  };
}

/** Marks by page key, as StrokeLayer reads them; a mark without a stroke is left out. */
export function annotationsByPage(walkthroughId: string, marks: readonly BridgeMark[]): Record<string, AnnotationRecord[]> {
  const byPage: Record<string, AnnotationRecord[]> = {};
  for (const mark of marks) {
    if (!mark.stroke || typeof mark.stroke !== "object") continue;
    const key = `${mark.floorId}:${mark.pageIndex}`;
    (byPage[key] ??= []).push(annotationRecord(walkthroughId, mark));
  }
  return byPage;
}

/**
 * The engine's pages for the open floor. A PDF page past the file's own last
 * page has nothing to draw and is left out; a photo floor shows one page.
 */
export function phoneSheetSpecs(pages: readonly BridgePage[], pdfPageCount: number | null): SheetPageSpec[] {
  const specs: SheetPageSpec[] = [];
  const seen = new Set<string>();
  for (const page of pages) {
    if (seen.has(page.key)) continue;
    seen.add(page.key);
    const turn = page.turn ?? 0;
    if (page.kind === "image") {
      specs.push({ key: page.key, kind: "image", floorId: page.floorId, turn });
      continue;
    }
    if (page.kind === "blank") {
      specs.push({
        key: page.key,
        kind: "blank",
        floorId: page.floorId,
        widthPt: page.widthPt,
        heightPt: page.heightPt,
        sourcePageIndex: page.sourcePageIndex,
        turn,
      });
      continue;
    }
    if (pdfPageCount !== null && page.sourcePageIndex >= pdfPageCount) continue;
    specs.push({ key: page.key, kind: "pdf", floorId: page.floorId, sourcePageIndex: page.sourcePageIndex, turn });
  }
  return specs;
}

/** The open floor as the web viewer's layers know a floor. */
export function phoneFloorRecord(open: Pick<WalkOpenPayload, "floorId" | "source" | "pages">): FloorRecord {
  const assetId = open.source.assetId ?? `${open.floorId}-phone`;
  const photo = open.pages.some((page) => page.kind === "image");
  return {
    id: open.floorId,
    name: "",
    level_index: 0,
    active_asset_id: assetId,
    floor_assets: [
      {
        id: assetId,
        kind: "plan",
        format: photo ? "jpg" : "pdf",
        storage_path: "",
        original_filename: "",
        width: null,
        height: null,
        signedUrl: (photo ? open.source.imageUrl : open.source.pdfUrl) ?? null,
      },
    ],
  };
}

export function phonePageInfos(
  specs: readonly SheetPageSpec[],
  pages: readonly BridgePage[],
  assetId: string | null,
): Map<string, SheetPageInfo> {
  const byKey = new Map(pages.map((page) => [page.key, page]));
  const infos = new Map<string, SheetPageInfo>();
  for (const spec of specs) {
    const page = byKey.get(spec.key);
    if (!page) continue;
    const copyOf =
      page.kind === "pdf" && isAddedPageIndex(page.pageIndex) ? page.sourcePageIndex : null;
    infos.set(spec.key, {
      spec,
      pageIndex: page.pageIndex,
      assetId: spec.kind === "image" ? null : assetId,
      copyOf,
      blank: spec.kind === "blank",
    });
  }
  return infos;
}

/** Natural page counts by floor, as the layers read them (the highest file page index + 1). */
export function phonePageCounts(pages: readonly BridgePage[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const page of pages) {
    if (isAddedPageIndex(page.pageIndex)) continue;
    counts[page.floorId] = Math.max(counts[page.floorId] ?? 0, page.pageIndex + 1);
  }
  return counts;
}

/** Copies and blank pages (page indexes past the file's own), as the layers read them. */
export function phoneAddedPages(pages: readonly BridgePage[], assetId: string | null): AddedPage[] {
  const added: AddedPage[] = [];
  for (const page of pages) {
    if (!isAddedPageIndex(page.pageIndex) || page.kind === "image") continue;
    added.push({
      floorId: page.floorId,
      assetId: assetId ?? "",
      pageIndex: page.pageIndex,
      sourcePageIndex: page.sourcePageIndex ?? 0,
      blank: page.kind === "blank",
      ...(page.kind === "blank" && page.widthPt && page.heightPt
        ? { widthPt: page.widthPt, heightPt: page.heightPt }
        : {}),
    });
  }
  return added;
}
