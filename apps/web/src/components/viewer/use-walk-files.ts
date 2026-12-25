"use client";

import { floorAssetFileProxyUrl } from "@/lib/walkthrough-read-model/floor-asset-proxy-url";
import type { FloorRecord } from "@/lib/walkthroughs";
import { planDisplayName } from "@/lib/plan-display-name";
import type { ExportNodePhoto, NodePhotoClient } from "@/lib/node-photo-export";
import { PDF_CONTENT_TYPE, PPTX_FILE_TYPE, WALK_FILE_FORMATS, type WalkFileFormat } from "@/lib/walk-file-formats";
import { sendWorkFirst } from "@/lib/send-work-first";
import type { WalkNoteClient } from "@/lib/walk-note";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx-content-type";
import { fileNameFrom } from "./export-download";
import { officeFileName } from "./walk-file-names";
import { usePdfExport, type BuiltPdf } from "./use-pdf-export";

export type WalkFile = { bytes: Uint8Array; name: string; contentType: string };

/** Each Node's photos as slide pictures. Photos are a bonus: a failure leaves them out. */
async function loadSlidePhotos<T>(
  walkthroughId: string,
  nodeIds: string[],
  toSlide: (photo: ExportNodePhoto) => T,
): Promise<{ photos: Map<string, T[]>; leftOut: Map<string, number> }> {
  try {
    const [{ loadNodeExportPhotos }, { createClient }] = await Promise.all([
      import("@/lib/node-photo-export"),
      import("@/utils/supabase/client"),
    ]);
    const loaded = await loadNodeExportPhotos({
      client: createClient() as unknown as NodePhotoClient,
      walkthroughId,
      nodeIds,
    });
    return {
      photos: new Map([...loaded.photos].map(([id, list]) => [id, list.map(toSlide)])),
      leftOut: loaded.leftOut,
    };
  } catch (caught) {
    console.warn("[pptx-export] Node photos left out:", caught);
    return { photos: new Map(), leftOut: new Map() };
  }
}

/** The walk's own note. A note that can't be read is left out, as in the PDF. */
async function loadSlideWalkNote(walkthroughId: string) {
  try {
    const [{ loadWalkNote }, { createClient }] = await Promise.all([
      import("@/lib/walk-note"),
      import("@/utils/supabase/client"),
    ]);
    return await loadWalkNote(createClient() as unknown as WalkNoteClient, walkthroughId);
  } catch (caught) {
    console.warn("[pptx-export] Walk note left out:", caught);
    return "";
  }
}

async function makePowerPoint({ walkthroughId, title, floors, buildFloor }: {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  buildFloor: (floorId: string) => Promise<BuiltPdf | null>;
}): Promise<WalkFile> {
  const notSent = await sendWorkFirst(walkthroughId);
  const { buildPowerPoint, renderPowerPointPlan, renderPowerPointImage, photoSlideImage } = await import("@/lib/pptx-export");
  const response = await fetch(`/api/walkthroughs/${encodeURIComponent(walkthroughId)}/node-list?format=summary`, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load the node summary.");
  const nodes: Parameters<typeof buildPowerPoint>[2] = await response.json();
  const nodePhotos = await loadSlidePhotos(walkthroughId, nodes.flatMap((node) => (node.id ? [node.id] : [])), photoSlideImage);
  const walkNote = await loadSlideWalkNote(walkthroughId);
  const plans: Awaited<ReturnType<typeof renderPowerPointPlan>> = [];
  for (const floor of floors) {
    const asset = floor.floor_assets.find((candidate) => candidate.id === floor.active_asset_id);
    if (!asset) continue;
    const planName = planDisplayName(title, floors, floor);
    if (asset.format === "pdf") {
      const built = await buildFloor(floor.id);
      if (!built) throw new Error(`Could not export ${floor.name}.`);
      plans.push(...await renderPowerPointPlan(built.blob, planName));
    } else {
      const heic = asset.format === "heic" || asset.format === "heif";
      plans.push(await renderPowerPointImage(floorAssetFileProxyUrl(asset), planName, heic));
    }
  }
  const bytes = await buildPowerPoint(title, plans, nodes, nodePhotos.photos, nodePhotos.leftOut, walkNote);
  if (notSent) showToast(notSent, "warn");
  return { bytes, name: officeFileName(title, ".pptx"), contentType: PPTX_FILE_TYPE };
}

async function makeWorkbook(walkthroughId: string): Promise<WalkFile> {
  const notSent = await sendWorkFirst(walkthroughId);
  const response = await fetch(`/api/walkthroughs/${encodeURIComponent(walkthroughId)}/node-list?format=xlsx`);
  if (!response.ok || !response.headers.get("Content-Type")?.startsWith(XLSX_CONTENT_TYPE)) {
    throw new Error("Could not make the Excel file. Try again.");
  }
  if (notSent) showToast(notSent, "warn");
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    name: fileNameFrom(response.headers.get("Content-Disposition")) ?? "Node list.xlsx",
    contentType: XLSX_CONTENT_TYPE,
  };
}

/**
 * Makes the open walk's files, for Export and for the two cloud saves: the
 * marked-up PDF, the PowerPoint and the Excel node list.
 */
export function useWalkFiles({ walkthroughId, title, floors, activeFloorId, finishWhenClosed }: {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  /** The file still arrives after the menu that asked for it has closed. */
  finishWhenClosed?: boolean;
}) {
  const pdf = usePdfExport({ walkthroughId, title, floors, activeFloorId, finishWhenClosed });

  async function make(format: WalkFileFormat): Promise<WalkFile> {
    if (format === "xlsx") return makeWorkbook(walkthroughId);
    if (format === "pptx") {
      return makePowerPoint({ walkthroughId, title, floors, buildFloor: (floorId) => pdf.exportActiveFloor("slides", floorId) });
    }
    const built = await pdf.exportActiveFloor("save", undefined, { marks: "annotated", pages: null });
    if (!built) throw new Error(pdf.lastFailure() ?? "Could not make the PDF. Try again.");
    return { bytes: new Uint8Array(await built.blob.arrayBuffer()), name: built.fileName, contentType: PDF_CONTENT_TYPE };
  }

  return { make, formats: WALK_FILE_FORMATS.filter(({ value }) => value !== "pdf" || pdf.canExport) };
}
