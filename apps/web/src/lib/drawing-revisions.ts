/**
 * Drawing revisions (KAL-600), after Survey's document versions: each upload
 * of a new version keeps the old file. Nodes and annotations belong to the
 * drawing's pages, not to one file, so they show on whichever file is current.
 */
export type DrawingVersion = {
  assetId: string;
  version: number;
  fileName: string;
  format: string;
  uploadedAt: string;
  current: boolean;
};

type SourceAssetRow = {
  id: string;
  version: number;
  format: string;
  original_filename: string;
  created_at: string;
};

/**
 * The current file and the files it replaced, newest first. A file newer than
 * the current one is an upload still in progress, so it is left out.
 */
export function drawingVersionsFromAssets(
  rows: SourceAssetRow[],
  activeAssetId: string,
): DrawingVersion[] {
  const active = rows.find((row) => row.id === activeAssetId);
  if (!active) return [];
  return rows
    .filter((row) => row.id === activeAssetId || row.version < active.version)
    .sort((a, b) => b.version - a.version || b.created_at.localeCompare(a.created_at))
    .map((row) => ({
      assetId: row.id,
      version: row.version,
      fileName: row.original_filename,
      format: row.format,
      uploadedAt: row.created_at,
      current: row.id === activeAssetId,
    }));
}

/** Why a shorter new file was refused: marks sit on pages it doesn't have. */
export function pagesInUseMessage(pageCount: number, pages: number[]): string {
  const shown = pages.slice(0, 5).map((index) => index + 1);
  const list =
    shown.length <= 1
      ? `page ${shown[0] ?? pageCount + 1}`
      : `pages ${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
  const more = pages.length > shown.length ? " and more" : "";
  const fileSize = pageCount === 1 ? "1 page" : `${pageCount} pages`;
  return `The new file has ${fileSize}, but nodes, annotations or copied pages use ${list}${more} of this drawing. Move them first, or upload the full set.`;
}
