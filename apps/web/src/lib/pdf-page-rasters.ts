import { pdfjsFontOptions, pdfWorkerUrl } from "@/lib/pdfjs-assets";
import { askAgainForPdfReader } from "@/lib/pdf-reader";
import { walkthroughStoragePath } from "@walkthrough/shared";
import { createClient } from "@/utils/supabase/client";
import { encodePdfPreviewCanvas } from "./pdf-first-page-preview";
import { MAX_PAGE_RASTERS } from "./pdf-page-raster-limit";

// The phone app has no PDF view, so it shows pictures of the pages. Page 1 is
// the "first-page.jpg" preview saved with the upload. This saves one picture
// for each later page as its own floor_assets row:
//   kind "raster", format "jpeg", source_asset_id = the PDF's asset,
//   original_filename "page-<n>.jpg" (n counts from 1, so the first is 2).
// It runs in the browser after the upload is done and never blocks it: a page
// that fails is left out and the phone falls back to what it has.

const BUCKET = "walkthrough-assets";
const MAX_PAGE_EDGE_PX = 1_280;
export { MAX_PAGE_RASTERS };

export function pageRasterFilename(pageNumber: number): string {
  return `page-${pageNumber}.jpg`;
}

/** The 1-based page number in a page picture's filename, or null. */
export function pageNumberFromRasterFilename(name: string | null | undefined): number | null {
  if (name === "first-page.jpg") return 1;
  const match = /^page-(\d{1,4})\.jpg$/.exec(name ?? "");
  if (!match) return null;
  const page = Number(match[1]);
  return page >= 2 ? page : null;
}

/** Pages 2..pageCount that still need a picture, capped at MAX_PAGE_RASTERS. */
export function pagesNeedingRasters(
  pageCount: number,
  existingFilenames: readonly (string | null)[],
): number[] {
  const have = new Set(existingFilenames.map(pageNumberFromRasterFilename));
  const pages: number[] = [];
  const last = Math.min(Math.floor(pageCount), MAX_PAGE_RASTERS);
  for (let page = 2; page <= last; page += 1) {
    if (!have.has(page)) pages.push(page);
  }
  return pages;
}

export type PdfPageRasterTarget = {
  walkthroughId: string;
  floorId: string;
  /** The PDF's own floor_assets row (kind "source"). */
  sourceAssetId: string;
};

/** The PDF's bytes, or a way to get them only once they are needed. */
export type PdfSource = Blob | (() => Promise<Blob | null>);

/**
 * Saves a picture for every page after the first. Safe to call again: pages
 * that already have one are skipped. With `pageCountHint`, a PDF whose pages
 * all have pictures is never downloaded or opened. Returns how many it saved.
 */
export async function savePdfPageRasters(
  source: PdfSource,
  target: PdfPageRasterTarget,
  { pageCountHint }: { pageCountHint?: number } = {},
): Promise<number> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) return 0;

  const { data: existing, error } = await supabase
    .from("floor_assets")
    .select("original_filename")
    .eq("source_asset_id", target.sourceAssetId)
    .eq("kind", "raster")
    .is("deleted_at", null);
  if (error) return 0;
  const have = (existing ?? []).map((row) => row.original_filename as string | null);
  if (pageCountHint !== undefined && pagesNeedingRasters(pageCountHint, have).length === 0) return 0;

  const file = typeof source === "function" ? await source() : source;
  if (!file) return 0;
  const { pdfjs } = await import("react-pdf");
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  askAgainForPdfReader(pdfjs);
  const document = await pdfjs.getDocument({
    ...pdfjsFontOptions,
    data: new Uint8Array(await file.arrayBuffer()),
  }).promise;
  let saved = 0;
  try {
    const pages = pagesNeedingRasters(document.numPages, have);

    for (const pageNumber of pages) {
      try {
        const page = await document.getPage(pageNumber);
        const natural = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: Math.min(2, MAX_PAGE_EDGE_PX / Math.max(natural.width, natural.height)),
        });
        const canvas = window.document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) return saved;
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const picture = await encodePdfPreviewCanvas(canvas);
        page.cleanup();
        canvas.width = 0;
        canvas.height = 0;

        const id = crypto.randomUUID();
        const filename = pageRasterFilename(pageNumber);
        const storagePath = walkthroughStoragePath({
          ownerId: userId,
          walkthroughId: target.walkthroughId,
          kind: "raster",
          fileId: id,
          version: 1,
          filename,
        });
        // The row goes first: Storage lets a member write only a path that a
        // row of a walkthrough they can edit points at.
        const { error: rowError } = await supabase.from("floor_assets").insert({
          id,
          owner_id: userId,
          walkthrough_id: target.walkthroughId,
          floor_id: target.floorId,
          client_id: crypto.randomUUID(),
          kind: "raster",
          format: "jpeg",
          storage_path: storagePath,
          original_filename: filename,
          width: picture.width,
          height: picture.height,
          source_asset_id: target.sourceAssetId,
        });
        if (rowError) return saved;
        const { error: uploadError } = await supabase.storage
          .from(BUCKET)
          .upload(storagePath, picture.blob, { contentType: "image/jpeg", upsert: false });
        if (uploadError) {
          // No picture behind the row: take the row back so the phone never
          // asks for a file that is not there.
          await supabase.from("floor_assets").delete().eq("id", id);
          return saved;
        }
        saved += 1;
      } catch {
        // One bad page must not stop the others.
      }
    }
    return saved;
  } finally {
    await document.destroy();
  }
}
