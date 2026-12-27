import type { FloorRecord } from "@/lib/walkthroughs";
import type { SheetEntry } from "./floor-rail-model";

/** One plan of the walk as the export reads it: its own file, and its name. */
export type ExportPlan = {
  floorId: string;
  assetId: string;
  sourceAssetId: string;
  storagePath: string;
  /** The plan's own name; the export adds "-annotated" (exportBaseName). */
  fileName: string;
};

/** A plan with a file: a PDF, or a picture that goes in as a page of its own. */
export function resolveExportPlan(
  floors: ReadonlyArray<FloorRecord>,
  floorId: string | null,
  title: string,
): (ExportPlan & { format: string }) | null {
  if (!floorId) return null;
  const floor = floors.find((candidate) => candidate.id === floorId);
  if (!floor?.active_asset_id) return null;
  const asset = floor.floor_assets.find(
    (candidate) => candidate.id === floor.active_asset_id,
  );
  if (!asset) return null;
  const cleanTitle = title.trim();
  const cleanFloor = floor.name.trim();
  const includeFloor =
    floors.length > 1 &&
    cleanFloor.length > 0 &&
    cleanFloor.toLowerCase() !== cleanTitle.toLowerCase();
  const descriptiveName = includeFloor
    ? [cleanTitle, cleanFloor].filter(Boolean).join(" - ")
    : cleanTitle || cleanFloor;
  const baseName =
    descriptiveName ||
    asset.original_filename?.replace(/\.pdf$/i, "") ||
    "document";
  return {
    floorId: floor.id,
    assetId: asset.id,
    sourceAssetId: asset.source_asset_id ?? asset.id,
    storagePath: asset.storage_path,
    fileName: baseName,
    format: asset.format,
  };
}

/** The same for one plan's own PDF, such as saving back over it: a picture has none. */
export function resolveActivePdfFloor(
  floors: ReadonlyArray<FloorRecord>,
  activeFloorId: string | null,
  title: string,
): ExportPlan | null {
  const plan = resolveExportPlan(floors, activeFloorId, title);
  if (plan?.format !== "pdf") return null;
  const { floorId, assetId, sourceAssetId, storagePath, fileName } = plan;
  return { floorId, assetId, sourceAssetId, storagePath, fileName };
}

/** The walk's plans that have a file, in the walk's own order. */
export function exportPlans(floors: ReadonlyArray<FloorRecord>, title: string) {
  return floors.flatMap((floor) => resolveExportPlan(floors, floor.id, title) ?? []);
}

/** What the walk's one file is called: the walk's name, or its only plan's. */
export function walkExportName(floors: ReadonlyArray<FloorRecord>, title: string): string {
  const plans = exportPlans(floors, title);
  return title.trim() || plans[0]?.fileName || "document";
}

/** One plan's share of the walk's file. */
export type ExportPart = {
  floorId: string;
  /** Its own pages to write (1-based, in shown order); null is every page. */
  pages: number[] | null;
  /** Each written page's number in the walk's file. */
  numbers: number[];
};

/**
 * Splits the picked pages (1-based, as the walk shows them; null is every
 * page) over the plans that hold them, first page first.
 */
export function exportParts(entries: readonly SheetEntry[], picked: readonly number[] | null): {
  parts: ExportPart[];
  walkPages: Record<string, number>;
} {
  const wanted = picked ? new Set(picked) : null;
  const parts = new Map<string, ExportPart>();
  const seen = new Map<string, number>();
  const walkPages: Record<string, number> = {};
  let written = 0;
  entries.forEach((entry, index) => {
    const own = (seen.get(entry.floorId) ?? 0) + 1;
    seen.set(entry.floorId, own);
    if (wanted && !wanted.has(index + 1)) return;
    written += 1;
    walkPages[entry.key] = written;
    const part = parts.get(entry.floorId) ?? { floorId: entry.floorId, pages: wanted ? [] : null, numbers: [] };
    part.pages?.push(own);
    part.numbers.push(written);
    parts.set(entry.floorId, part);
  });
  return { parts: [...parts.values()], walkPages };
}
