// Which saved pictures make up a drawing's pages. No phone APIs here, so it can be tested.
import { naturalIndices } from "./planLayout";

export type RasterRow = {
  id: string;
  storage_path: string;
  source_asset_id: string | null;
  updated_at?: string;
  original_filename?: string | null;
};

// The web app also saves "page-<n>.jpg" for the later pages of a PDF. This
// picks the plan's first page, so those must never win.
function isLaterPage(row: RasterRow) {
  return /^page-\d+\.jpg$/.test(row.original_filename ?? "");
}

export function pickRaster(rows: readonly RasterRow[], activeAssetId: string | null): RasterRow | null {
  const firstPages = rows.filter((row) => !isLaterPage(row));
  if (firstPages.length === 0) return null;
  return (
    firstPages.find((row) => activeAssetId && row.source_asset_id === activeAssetId) ?? firstPages[0]
  );
}

export type PlanPage = {
  id: string; storage_path: string; page: number; updated_at?: string;
  /** The floor's plan is a picture (png, jpg, webp), not a PDF: shown as it is. */
  photo?: true;
};

const PICTURE_ENDINGS = /\.(png|jpe?g|webp|heic)$/i;

/**
 * Whether a page's picture is the floor's own picture plan (png, jpg, webp),
 * not a PDF's page preview. A list saved before the phone noted `photo` still
 * tells: Storage keeps a file under owner/walkthrough/<kind>/<id>/v<n>/<name>,
 * and a PDF's previews are kind "raster", a picture plan its own "source".
 */
export function pageIsPhoto(entry: Pick<PlanPage, "storage_path" | "photo">): boolean {
  if (entry.photo === true) return true;
  const parts = entry.storage_path.split("/");
  if (parts.length < 6) return false;
  const kind = decodeURIComponent(parts[parts.length - 4] ?? "");
  return kind !== "raster" && /^v\d+$/.test(parts[parts.length - 2] ?? "") && PICTURE_ENDINGS.test(parts[parts.length - 1] ?? "");
}

export function planCacheFilename(entry: PlanPage): string {
  const id = entry.id.replace(/[^a-zA-Z0-9_-]/g, "_");
  if (!entry.updated_at) return `${id}.jpg`;
  let pathHash = 0;
  for (const character of entry.storage_path) {
    pathHash = (Math.imul(pathHash, 31) + character.codePointAt(0)!) >>> 0;
  }
  const revision = entry.updated_at.replace(/[^a-zA-Z0-9]/g, "");
  return `${id}-${revision}-${pathHash.toString(36)}.jpg`;
}

/** The pictures of one drawing's pages, in page order. `page` counts from 0. */
export function pagesFor(rows: readonly RasterRow[], activeAssetId: string | null): PlanPage[] {
  const first = pickRaster(rows, activeAssetId);
  if (!first) return [];
  const pages: PlanPage[] = [{ id: first.id, storage_path: first.storage_path, page: 0, ...(first.updated_at && { updated_at: first.updated_at }) }];
  const seen = new Set([0]);
  for (const row of rows) {
    const match = /^page-(\d+)\.jpg$/.exec(row.original_filename ?? "");
    if (!match || !first.source_asset_id || row.source_asset_id !== first.source_asset_id) continue;
    const page = Number(match[1]) - 1;
    // Rows come newest first, so the newest picture of a page wins.
    // Match web's four-digit page filename guard before allocating a grid.
    if (match[1].length > 4 || page < 1 || seen.has(page)) continue;
    seen.add(page);
    pages.push({ id: row.id, storage_path: row.storage_path, page, ...(row.updated_at && { updated_at: row.updated_at }) });
  }
  return pages.sort((a, b) => a.page - b.page);
}

/** Pages to offer: every page with a picture, and every page a node sits on. */
export function pageCountFor(pictureCount: number, nodes: readonly { page_index: number }[]) {
  return naturalIndices(pictureCount, nodes).length;
}
