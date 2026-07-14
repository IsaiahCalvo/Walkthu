"use client";

import type { RailSearchResult } from "./floor-rail-model";
import type { ToolId } from "./viewer-toolbar";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import { PdfImportedAnnotationOverlay } from "./pdf-imported-annotation-overlay";
import { PdfRasterCanvasHost } from "./pdf-raster-canvas";
import { SearchHighlightOverlay } from "./pdf-search-highlight-overlay";
import type { SharpPageBitmap } from "./use-pdf-sharp-page-bitmap";
import type { PdfHighFidelityTile } from "./use-pdf-high-fidelity-tiles";

export function PdfBaseScaleOverlays({
  walkthroughId,
  outerWidth,
  outerHeight,
  userScale,
  pageKey,
  activeTool,
  searchResults,
  activeSearchResultId,
  isPageNearViewport,
  importedAnnotationOverlayEnabled,
  pdfAnnotations,
  selectedPdfAnnotationIds,
  setSelectedPdfAnnotationIds,
  setPdfAnnotations,
  sharpPageBitmap,
  highFidelityTiles,
  fullPageRasterScale,
  onCommitImportedAnnotationEdit,
  importedAnnotationSaveStatus,
  importedAnnotationSaveMessage,
  onRetryImportedAnnotationEdit,
  canRetryImportedAnnotationEdit,
}: {
  walkthroughId: string;
  outerWidth: number;
  outerHeight: number;
  userScale: number;
  pageKey: string;
  activeTool: ToolId;
  searchResults: RailSearchResult[];
  activeSearchResultId: string | null;
  isPageNearViewport: boolean;
  importedAnnotationOverlayEnabled: boolean;
  pdfAnnotations: PdfImportedAnnotation[];
  selectedPdfAnnotationIds: ReadonlySet<string>;
  setSelectedPdfAnnotationIds: (annotationIds: string[]) => void;
  setPdfAnnotations: (
    annotations:
      | PdfImportedAnnotation[]
      | ((
          previousAnnotations: PdfImportedAnnotation[],
        ) => PdfImportedAnnotation[]),
  ) => void;
  sharpPageBitmap: SharpPageBitmap | null;
  highFidelityTiles: PdfHighFidelityTile[];
  fullPageRasterScale: number;
  onCommitImportedAnnotationEdit?: (edit: {
    before: PdfImportedAnnotation;
    after: PdfImportedAnnotation;
  }) => void | Promise<boolean>;
  importedAnnotationSaveStatus?: "idle" | "saving" | "saved" | "error";
  importedAnnotationSaveMessage?: string | null;
  onRetryImportedAnnotationEdit?: () => void | Promise<boolean>;
  canRetryImportedAnnotationEdit?: boolean;
}) {
  return (
    <>
      {sharpPageBitmap ? (
        <PdfRasterCanvasHost
          data-pdf-sharp-page-bitmap
          data-raster-scale={sharpPageBitmap.rasterScale}
          data-dpr={sharpPageBitmap.dpr}
          data-bitmap-width={sharpPageBitmap.bitmapWidth}
          data-bitmap-height={sharpPageBitmap.bitmapHeight}
          canvas={sharpPageBitmap.canvas}
          style={{
            position: "absolute",
            inset: 0,
            width: outerWidth,
            height: outerHeight,
            zIndex: 2,
            pointerEvents: "none",
          }}
        />
      ) : null}
      {highFidelityTiles.map((highFidelityTile) => (
        <PdfRasterCanvasHost
          key={highFidelityTile.key}
          data-pdf-high-fidelity-tile
          data-displayed-scale={highFidelityTile.displayedScale}
          data-raster-scale={highFidelityTile.rasterScale}
          data-full-page-raster-scale={fullPageRasterScale}
          data-bitmap-width={highFidelityTile.bitmapWidth}
          data-bitmap-height={highFidelityTile.bitmapHeight}
          canvas={highFidelityTile.canvas}
          style={{
            position: "absolute",
            left: highFidelityTile.left,
            top: highFidelityTile.top,
            width: highFidelityTile.width,
            height: highFidelityTile.height,
            zIndex: 3,
            pointerEvents: "none",
          }}
        />
      ))}
      {isPageNearViewport ? (
        <>
          {importedAnnotationOverlayEnabled ? (
            <PdfImportedAnnotationOverlay
              walkthroughId={walkthroughId}
              width={outerWidth}
              height={outerHeight}
              userScale={userScale}
              pageKey={pageKey}
              activeTool={activeTool}
              annotations={pdfAnnotations}
              selectedAnnotationIds={selectedPdfAnnotationIds}
              onSelectionChange={setSelectedPdfAnnotationIds}
              onAnnotationsChange={setPdfAnnotations}
              onCommitEdit={onCommitImportedAnnotationEdit}
              saveStatus={importedAnnotationSaveStatus}
              saveMessage={importedAnnotationSaveMessage}
              onRetry={onRetryImportedAnnotationEdit}
              canRetry={canRetryImportedAnnotationEdit}
            />
          ) : null}
          <SearchHighlightOverlay
            width={outerWidth}
            height={outerHeight}
            userScale={userScale}
            highlights={searchResults}
            activeSearchResultId={activeSearchResultId}
          />
        </>
      ) : null}
    </>
  );
}
