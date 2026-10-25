import {importedTextNeedsLayout} from "../imported-pdf-text-style";
import {importedOriginalStyle} from "./imported-original-style";
import {flattenUniformTextHighlights,isUniformTextHighlight} from "./uniform-text-highlights";
import {applyTextRedactions} from "./apply-text-redactions";
import {TEXT_MARKUP_SUBTYPE} from "./text-markup-appearance";
import {prepareExportPageLayout,type ExportPageLayout} from "./page-layout";
export type {ExportPageLayout} from "./page-layout";
// Source PDF bytes + normalized annotations → new bytes with native annotation
// objects. Exact deterministic /NM matches are replaced; unrelated source
// annotations remain untouched.
//
// Server- or browser-runnable: pdf-lib is isomorphic and this module imports
// nothing Node-specific.

import { PDFArray, PDFName, PDFNumber, PDFWriter,PDFDict,PDFString,PDFRef } from "pdf-lib";
import type { PDFDocument, PDFPage } from "pdf-lib";
import {annotationName} from "./pdf-export-shared";
import { writeAndAttach, type AdapterContext } from "./adapters";
import { embedFlattenFonts } from "./survey/textLayout";
import {
  displayedPageBox,
  normalizePageRotation,
  type MediaBoxSize,
  type PageRotation,
} from "./coordinate-space";
import type {
  ExportAnnotation,
  ExportAnnotationsByPage,
} from "./export-annotation";
import { removeNativePdfAnnotationsByExactNames } from "./native-annotation-dedupe";
import { PdfExportError, UnsupportedPdfExportError, throwIfPdfExportAborted } from "./errors";
import {
  PDF_EXPORT_GENERATED_OBJECTS_PER_ANNOTATION,
  PDF_EXPORT_LIMITS,
} from "./limits";
import { enforcePdfSourceStructureLimits } from "./source-structure-preflight";
import { applyImportedPdfAnnotationEdits } from "./imported-edit-bake";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";

export type BakeAudit = {
  totalConsidered: number;
  written: number;
  removed: number;
  updated: number;
  bySubtype: Record<string, number>;
};

export type BakeOptions = {
  copySources?:Readonly<Record<string,Uint8Array|ArrayBuffer>>;
  documentIdentity?: {floorId:string;assetId:string};
  pageLayout?: readonly ExportPageLayout[];
  pageOrder?: readonly number[];
  importedEdits?: readonly ConfirmedImportedPdfAnnotationEdit[];
  /** Return { bytes, audit } instead of just bytes. */
  returnAudit?: boolean;
  signal?: AbortSignal;
};

export type BakeResult = { bytes: Uint8Array; audit: BakeAudit };

const PDF_WRITER_OBJECTS_PER_TICK = 50;
const PDF_SAVE_OPTIONS = {
  useObjectStreams: false,
  addDefaultPage: false,
  objectsPerTick: PDF_WRITER_OBJECTS_PER_TICK,
  updateFieldAppearances: false,
} as const satisfies NonNullable<Parameters<PDFDocument["save"]>[0]>;

// Loaded lazily so the ~500KB pdf-lib bundle stays out of the initial viewer
// chunk; export is a user-initiated, rare action.
async function loadPdfDocument(
  pdfBytes: Uint8Array | ArrayBuffer,
): Promise<PDFDocument> {
  const { PDFDocument, EncryptedPDFError } = await import("pdf-lib");
  try {
    return await PDFDocument.load(pdfBytes, { updateMetadata: false });
  } catch (error) {
    // pdf-lib 1.17.1's ES5 Error subclass can lose instanceof identity in its
    // CommonJS build, so compare its exact exported error message as fallback.
    const encryptedErrorMessage = new EncryptedPDFError().message;
    if (
      error instanceof EncryptedPDFError ||
      (error instanceof Error && error.message === encryptedErrorMessage)
    ) {
      throw new UnsupportedPdfExportError(
        "Encrypted PDFs cannot be exported. Open an unencrypted copy and try again.",
      );
    }
    throw new PdfExportError("The source PDF is malformed or unsupported.");
  }
}

function pointCount(annotation: ExportAnnotation): number {
  if(annotation.type==="shape")return annotation.stroke.geometry.type==="centerline"?annotation.stroke.geometry.segments.reduce((n,s)=>n+s.length,0):0;
  if (annotation.type === "text-markup") return annotation.quads.length * 4;
  if (annotation.type === "ink") return annotation.paths.reduce((sum, path) => sum + path.length, 0);
  if (annotation.type === "polygon") return annotation.rings.reduce((sum, ring) => sum + ring.length, 0);
  if (annotation.type === "line") return 2;
  if (annotation.type === "text") return (annotation.corners?.length ?? 4) + (annotation.leader?.length ?? 0);
  return 4;
}

function pageBoxSize(page: PDFPage): MediaBoxSize {
  // pdf-lib exposes the raw boxes separately. pdf.js renders their positive
  // intersection and falls back to MediaBox for an empty intersection.
  return displayedPageBox(page.getMediaBox(), page.getCropBox());
}

function pageRotation(page: PDFPage): PageRotation {
  // pdf-lib's getRotation() returns a { angle } degrees object.
  const angle = page.getRotation()?.angle ?? 0;
  return normalizePageRotation(angle);
}

function pageUserUnit(page: PDFPage): number {
  const value = page.node.context.lookupMaybe(
    page.node.getInheritableAttribute(PDFName.of("UserUnit")),
    PDFNumber,
  );
  const userUnit = value?.asNumber() ?? 1;
  return Number.isFinite(userUnit) && userUnit > 0 ? userUnit : 1;
}

function ensureAnnotsArray(pdfDoc: PDFDocument, page: PDFPage): PDFArray {
  let annots = page.node.lookup(PDFName.of("Annots"));
  if (!annots) {
    annots = pdfDoc.context.obj([]);
    page.node.set(PDFName.of("Annots"), annots);
  }
  return annots as PDFArray;
}

function enforceSourceNativeAnnotationLimit(pdfDoc: PDFDocument): void {
  let total = 0;
  for (const page of pdfDoc.getPages()) {
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) continue;
    total += annots.size();
    if (total > PDF_EXPORT_LIMITS.maxSourceNativeAnnotations) {
      throw new PdfExportError(
        "The source PDF has too many native annotations to export safely.",
      );
    }
  }
}

function subtypeOf(annotation: ExportAnnotation): string {
  switch (annotation.type) {
    case "shape": return annotation.stroke.shape?.kind==="line"||annotation.stroke.shape?.kind==="arrow"?"Line":annotation.stroke.shape?.kind==="polyline"?"PolyLine":"Polygon";
    case "text-markup": return TEXT_MARKUP_SUBTYPE[annotation.kind];
    case "ink":
      return "Ink";
    case "polygon":
      return "Polygon";
    case "square":
      return "Square";
    case "circle":
      return "Circle";
    case "line":
      return "Line";
    case "text":
      return "FreeText";
    case "highlight":
      return "Highlight";
  }
}

async function enforceOutputAllocationLimit(pdfDoc: PDFDocument): Promise<number> {
  // pdf-lib's pinned uncompressed writer computes its exact output buffer size
  // before allocating. Run the same computation first so an oversized save is
  // rejected without allocating the buffer.
  const writer = PDFWriter.forContext(
    pdfDoc.context,
    PDF_SAVE_OPTIONS.objectsPerTick,
  ) as unknown as {
    computeBufferSize: () => Promise<{ size: number }>;
  };
  const { size } = await writer.computeBufferSize();
  if (size > PDF_EXPORT_LIMITS.maxOutputBytes) {
    throw new PdfExportError("The exported PDF is too large to download safely.");
  }
  return size;
}

/**
 * Bake normalized annotations into `pdfBytes`. `annotationsByPage` is keyed
 * by 1-indexed page number.
 */
export async function bakeAnnotationsIntoPdf(
  pdfBytes: Uint8Array | ArrayBuffer,
  annotationsByPage: ExportAnnotationsByPage,
  options: BakeOptions = {},
): Promise<Uint8Array | BakeResult> {
  if (!pdfBytes) throw new Error("bakeAnnotationsIntoPdf requires pdfBytes");
  if (!annotationsByPage || typeof annotationsByPage !== "object") {
    throw new Error("bakeAnnotationsIntoPdf requires annotationsByPage");
  }

  const sourceByteLength = pdfBytes.byteLength;
  if (sourceByteLength > PDF_EXPORT_LIMITS.maxSourceBytes) {
    throw new PdfExportError("The source PDF is too large to export safely.");
  }
  const layout=options.pageLayout??[];
  if(!Array.isArray(layout))throw new PdfExportError("Invalid saved page layout.");
  const virtualPages=new Set(layout.filter(page=>page?.sourcePageIndex!==undefined).map(page=>page.pageIndex));
  const hiddenPages=new Set(layout.filter(page=>page?.hidden).map(page=>page.pageIndex));
  // Rows for an undone copy stay available for redo. They have no page in the
  // current document and must not leak into the visible export.
  const retainedAnnotations=Object.fromEntries(Object.entries(annotationsByPage).filter(([key])=>{const index=Number(key)-1;return !hiddenPages.has(index)&&(index<=1_000_000||virtualPages.has(index));}));
  const allAnnotations = Object.values(retainedAnnotations).flat();
  const textAnnotations = allAnnotations.filter(annotation => annotation.type === "text");
  const importedEdits = options.importedEdits ?? [];
  if (!Array.isArray(importedEdits)) {
    throw new PdfExportError("The imported PDF edit snapshot is invalid.");
  }
  if (
    allAnnotations.length + importedEdits.length >
    PDF_EXPORT_LIMITS.maxAnnotations
  ) {
    throw new PdfExportError(
      `This PDF has more than ${PDF_EXPORT_LIMITS.maxAnnotations} annotation records and is too large to export safely.`,
    );
  }
  const totalPoints = allAnnotations.reduce((sum, annotation) => sum + pointCount(annotation), 0);
  if (
    (allAnnotations.length + importedEdits.filter(edit=>importedTextNeedsLayout(edit.style?.text)).length) * PDF_EXPORT_GENERATED_OBJECTS_PER_ANNOTATION + (textAnnotations.length || importedEdits.some(edit=>importedTextNeedsLayout(edit.style?.text)) ? 48 : 0) >
    PDF_EXPORT_LIMITS.maxGeneratedObjects
  ) {
    throw new PdfExportError("The export would create too many PDF objects.");
  }
  if (totalPoints > PDF_EXPORT_LIMITS.maxPoints) {
    throw new PdfExportError("The export contains too many annotation points.");
  }
  await enforcePdfSourceStructureLimits(
    pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes),
  );
  throwIfPdfExportAborted(options.signal);

  const pdfDoc = await loadPdfDocument(pdfBytes);
  throwIfPdfExportAborted(options.signal);
  const pageCount = pdfDoc.getPageCount();
  if (pageCount < 1) {
    throw new PdfExportError("The source PDF does not contain any pages.");
  }
  if (pageCount > PDF_EXPORT_LIMITS.maxPages) {
    throw new PdfExportError(
      `PDFs with more than ${PDF_EXPORT_LIMITS.maxPages} pages cannot be exported safely.`,
    );
  }
  // Scan every page before any mutation. PDFs with excessive native /Annots
  // are rejected even when the saved-annotation snapshot is empty or touches
  // only a different page.
  enforceSourceNativeAnnotationLimit(pdfDoc);
  const copySources=new Map<string,PDFDocument>();let sourceTotal=sourceByteLength;
  for(const [assetId,bytes] of Object.entries(options.copySources??{})){sourceTotal+=bytes.byteLength;if(sourceTotal>PDF_EXPORT_LIMITS.maxSourceBytes)throw new PdfExportError("Copied source PDFs are too large to export safely.");await enforcePdfSourceStructureLimits(bytes instanceof Uint8Array?bytes:new Uint8Array(bytes));copySources.set(assetId,await loadPdfDocument(bytes));}
  const pageLayout=await prepareExportPageLayout(pdfDoc,layout);
  const audit: BakeAudit = {
    totalConsidered: 0,
    written: 0,
    removed: 0,
    updated: 0,
    bySubtype: {},
  };
  const importedTexts=importedEdits.filter(edit=>importedTextNeedsLayout(edit.style?.text)).map(edit=>{
    const source=edit.copyOrigin&&edit.copyOrigin.assetId!==edit.assetId?copySources.get(edit.copyOrigin.assetId):pdfDoc;
    const id=edit.copySourceId??pageLayout.annotationRefs.get(`${edit.pageIndex}:${edit.sourceId}`)??edit.sourceId;
    const match=/^(\d+)R(\d*)$/.exec(id),dict=match&&source?.context.lookup(PDFRef.of(Number(match[1]),Number(match[2]||0)));
    const text={...(dict instanceof PDFDict?importedOriginalStyle(dict).text:{}),...edit.style?.text};
    return {text:text.value??'',fontSize:text.fontSizePx??16};
  });
  const fontTexts=[...textAnnotations.map(annotation=>({text:annotation.value,fontSize:annotation.fontSizePx})),...importedTexts];
  const textFonts=fontTexts.length?await embedFlattenFonts(pdfDoc,fontTexts):undefined;
  const importedAudit = applyImportedPdfAnnotationEdits(
    pdfDoc,
    importedEdits.filter(edit=>!hiddenPages.has(edit.pageIndex)&&(edit.pageIndex<=1_000_000||virtualPages.has(edit.pageIndex))).map(edit=>({...edit,pageIndex:pageLayout.indices.get(edit.pageIndex)??edit.pageIndex,sourceId:pageLayout.annotationRefs.get(`${edit.pageIndex}:${edit.sourceId}`)??edit.sourceId})),
    copySources,
    textFonts,
  );
  audit.removed += importedAudit.removed;
  audit.updated += importedAudit.updated;
  // Preserve ordinary source-native annotations. Only a saved annotation's
  // exact deterministic /NM is replaced immediately before its rewrite.

  throwIfPdfExportAborted(options.signal);
  for (const [pageKey, annotations] of Object.entries(retainedAnnotations)) {
    const pageIndex = Number(pageKey) - 1;
    const page=pageLayout.pages.get(pageIndex);
    if (!Number.isInteger(pageIndex) || pageIndex < 0 || !page) {
      throw new PdfExportError("An annotation points to a page missing from the source PDF.");
    }
    const media = pageBoxSize(page);
    const rotation = pageRotation(page);
    const annots = ensureAnnotsArray(pdfDoc, page);
    audit.removed += removeNativePdfAnnotationsByExactNames(
      pdfDoc,
      annots,
      new Set(annotations.map((annotation) => annotation.id)),
    );
    const context: AdapterContext = {
      pdfDoc,
      page,
      media,
      rotation,
      userUnit: pageUserUnit(page),
      textFonts,
      documentIdentity:options.documentIdentity,
      linkPages:new Map([...pageLayout.pages].filter(([index])=>!hiddenPages.has(index))),
    };

    flattenUniformTextHighlights(annotations, context);
    for (const annotation of annotations) {
      throwIfPdfExportAborted(options.signal);
      audit.totalConsidered += 1;
      try {
        if (!isUniformTextHighlight(annotation) && !writeAndAttach(annotation, context)) {
          throw new PdfExportError("An annotation has unsupported PDF geometry.");
        }
      } catch (err) {
        if (err instanceof PdfExportError) throw err;
        throw new PdfExportError("An annotation could not be written to the PDF.");
      }
      audit.written += 1;
      const subtype = subtypeOf(annotation);
      audit.bySubtype[subtype] = (audit.bySubtype[subtype] ?? 0) + 1;
    }
  }

  // PDF /Annots order is the same common stack used by the screen compositor.
  for(const [logicalIndex,page] of pageLayout.pages){
    const array=page.node.lookup(PDFName.of("Annots"));if(!(array instanceof PDFArray))continue;
    const names=new Map((retainedAnnotations[logicalIndex+1]??[]).map((annotation,index)=>[annotationName(annotation.id),annotation.stackOrder??1_000_000+index*1024]));
    const refs=new Map<string,number>();
    for(const edit of importedEdits.filter(edit=>edit.pageIndex===logicalIndex&&edit.style?.order!==undefined)){if(edit.copySourceId)names.set(edit.sourceId,edit.style!.order!);else refs.set(pageLayout.annotationRefs.get(`${edit.pageIndex}:${edit.sourceId}`)??edit.sourceId,edit.style!.order!);}
    const ordered=array.asArray().map((ref,index)=>{const dictionary=pdfDoc.context.lookup(ref),nm=dictionary instanceof PDFDict?dictionary.lookup(PDFName.of("NM")):null,name=nm instanceof PDFString?nm.decodeText():"",id=ref instanceof PDFRef?`${ref.objectNumber}R${ref.generationNumber||""}`:"";return {ref,rank:names.get(name)??refs.get(id)??index*1024};}).sort((a,b)=>a.rank-b.rank);
    page.node.set(PDFName.of("Annots"),pdfDoc.context.obj(ordered.map(entry=>entry.ref)));
  }
  pageLayout.finish(options.pageOrder);
  throwIfPdfExportAborted(options.signal);
  // Nothing in this export lane queues embeddable fonts/images, but flushing
  // keeps the size preflight exact if that changes. Default-page insertion and
  // field appearance updates stay disabled so save cannot add objects after it.
  await pdfDoc.flush();
  const expectedOutputSize = await enforceOutputAllocationLimit(pdfDoc);
  const expectedIndirectObjectCount = pdfDoc.context.enumerateIndirectObjects().length;
  throwIfPdfExportAborted(options.signal);
  const bytes = await pdfDoc.save(PDF_SAVE_OPTIONS);
  throwIfPdfExportAborted(options.signal);
  if (
    pdfDoc.context.enumerateIndirectObjects().length !== expectedIndirectObjectCount ||
    bytes.byteLength !== expectedOutputSize
  ) {
    throw new PdfExportError("The PDF changed after its output size was checked.");
  }
  if (bytes.byteLength > PDF_EXPORT_LIMITS.maxOutputBytes) {
    throw new PdfExportError("The exported PDF is too large to download safely.");
  }
  const redactions=new Set(allAnnotations.filter(a=>a.type==="text-markup"&&a.kind==="redact"&&a.applied===true).map(a=>a.id));
  const output=await applyTextRedactions(bytes,redactions,options.signal);
  if (options.returnAudit) return { bytes:output, audit };
  return output;
}
