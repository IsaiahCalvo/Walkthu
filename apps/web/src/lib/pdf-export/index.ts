// Public surface for the PDF-native export pipeline. Callers bake stored
// Walkthrough annotations into a downloadable PDF whose annotations are real,
// editable native PDF objects (Ink / Square / Circle / Line / Polygon /
// Highlight) with correct Y-flip and /Rotate compensation.

export {
  bakeAnnotationsIntoPdf,
  type BakeAudit,
  type BakeOptions,
  type BakeResult,
  type RemovalsByPage,
} from "./bake-annotations";
export {
  mapSourceAnnotation,
  mapSourceAnnotations,
  type ExportSourceAnnotation,
} from "./annotation-mapping";
export type {
  ExportAnnotation,
  ExportAnnotationsByPage,
} from "./export-annotation";
export {
  normalizePageRotation,
  pctPointToPdfPoint,
  pctRectToPdfRect,
  type MediaBoxSize,
  type PageRotation,
} from "./coordinate-space";
export { removeMatchingNativePdfAnnotation } from "./native-annotation-dedupe";
export {
  buildAnnotatedPdfBlob,
  exportAndDownloadPdf,
  exportFileName,
  triggerBrowserDownload,
  type ExportPdfRequest,
  type ExportPdfResult,
  type FetchLike,
} from "./download-export";
