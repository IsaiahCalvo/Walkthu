import {importedOriginalStyle} from "./imported-original-style";
import {importedEditAppearance} from "./imported-edit-appearance";
import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFString,
  PDFObjectCopier,
} from "pdf-lib";
import type { PDFDocument } from "pdf-lib";
import {
  displayedPageBox,
  normalizePageRotation,
  pctRectToPdfRect,
} from "./coordinate-space";
import { PdfExportError } from "./errors";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";

const PDFJS_REF_PATTERN = /^([1-9]\d*)R(\d*)$/;

function matchesPdfJsRef(value: unknown, sourceId: string): boolean {
  if (!(value instanceof PDFRef)) return false;
  const match = PDFJS_REF_PATTERN.exec(sourceId);
  if (!match) return false;
  return (
    value.objectNumber === Number(match[1]) &&
    value.generationNumber === Number(match[2] || 0)
  );
}

function isValidNormalFormAppearance(
  value: unknown,
): value is PDFRawStream {
  if (!(value instanceof PDFRawStream)) return false;
  const type = value.dict.lookup(PDFName.of("Type"));
  const subtype = value.dict.lookup(PDFName.of("Subtype"));
  const bbox = value.dict.lookup(PDFName.of("BBox"));
  if (
    !(type instanceof PDFName) ||
    type.decodeText() !== "XObject" ||
    !(subtype instanceof PDFName) ||
    subtype.decodeText() !== "Form" ||
    !(bbox instanceof PDFArray) ||
    bbox.size() !== 4
  ) {
    return false;
  }
  const coordinates = bbox.asArray();
  if (
    coordinates.some(
      (coordinate) =>
        !(coordinate instanceof PDFNumber) ||
        !Number.isFinite(coordinate.asNumber()),
    )
  ) {
    return false;
  }
  const [x1, y1, x2, y2] = coordinates.map((coordinate) =>
    (coordinate as PDFNumber).asNumber(),
  );
  return x2! > x1! && y2! > y1!;
}

export function applyImportedPdfAnnotationEdits(
  pdfDoc: PDFDocument,
  edits: readonly ConfirmedImportedPdfAnnotationEdit[],
  copySources:ReadonlyMap<string,PDFDocument>=new Map(),
): { removed: number; updated: number } {
  let removed = 0;
  let updated = 0;
  const ranks=new Map<string,number>();
  for (let edit of [...edits].sort((a,b)=>Number(Boolean(b.copySourceId))-Number(Boolean(a.copySourceId)))) {
    if (
      !Number.isInteger(edit.pageIndex) ||
      edit.pageIndex < 0 ||
      edit.pageIndex >= pdfDoc.getPageCount() ||
      !PDFJS_REF_PATTERN.test(edit.copySourceId??edit.sourceId)
    ) {
      throw new PdfExportError("An imported PDF edit has invalid source identity.");
    }
    const page = pdfDoc.getPage(edit.pageIndex);
    let annots = page.node.lookup(PDFName.of("Annots"));
    if(edit.copySourceId&&!edit.hidden&&!(annots instanceof PDFArray)){annots=pdfDoc.context.obj([]);page.node.set(PDFName.of("Annots"),annots);}
    if(edit.copySourceId){
      if(edit.hidden)continue;
      const match=PDFJS_REF_PATTERN.exec(edit.copySourceId)!;
      const sourceDoc=edit.copyOrigin&&edit.copyOrigin.assetId!==edit.assetId?copySources.get(edit.copyOrigin.assetId):pdfDoc;
      if(!sourceDoc)throw new PdfExportError("An imported copy source PDF is unavailable.");
      const originRef=PDFRef.of(Number(match[1]),Number(match[2]||0));
      if(edit.copyOrigin){const sourcePage=sourceDoc.getPages()[edit.copyOrigin.sourcePageIndex],sourceAnnots=sourcePage?.node.lookup(PDFName.of("Annots"));if(!(sourceAnnots instanceof PDFArray)||!sourceAnnots.asArray().some(ref=>ref instanceof PDFRef&&ref.toString()===originRef.toString()))throw new PdfExportError("An imported copy does not match its saved source page.");}
      const original=sourceDoc.context.lookup(originRef);
      if(!(original instanceof PDFDict)||!(annots instanceof PDFArray))throw new PdfExportError("An imported copy no longer matches its source.");
      const clean=original.clone(sourceDoc.context);clean.delete(PDFName.of("P"));clean.delete(PDFName.of("Popup"));clean.delete(PDFName.of("IRT"));
      const copy=sourceDoc===pdfDoc?clean:PDFObjectCopier.for(sourceDoc.context,pdfDoc.context).copy(clean) as PDFDict;
      copy.set(PDFName.of("NM"),PDFString.of(edit.sourceId));
      const ref=pdfDoc.context.register(copy);
      annots.push(ref);
      // The copy has a new PDF ref; all later geometry and paint uses that ref.
      edit={...edit,sourceId:`${ref.objectNumber}R${ref.generationNumber||""}`,copySourceId:undefined};
    }
    if (!(annots instanceof PDFArray)) {
      if (edit.hidden) continue;
      throw new PdfExportError(
        "An imported PDF edit no longer matches the source PDF.",
      );
    }
    const matches = annots
      .asArray()
      .map((value, index) => ({ value, index }))
      .filter(({ value }) => matchesPdfJsRef(value, edit.sourceId));
    if (matches.length === 0 && edit.hidden) continue;
    if (matches.length !== 1) {
      throw new PdfExportError(
        "An imported PDF edit no longer matches the source PDF.",
      );
    }
    if (edit.hidden) {
      annots.remove(matches[0]!.index);
      removed += 1;
      continue;
    }

    const annotation = pdfDoc.context.lookup(matches[0]!.value);
    const subtype =
      annotation instanceof PDFDict
        ? annotation.lookup(PDFName.of("Subtype"))
        : null;
    if (
      !(annotation instanceof PDFDict) ||
      !(subtype instanceof PDFName) ||
      (!["Square","Circle"].includes(subtype.decodeText()) && !edit.style && !edit.copySourceId)
    ) {
      throw new PdfExportError(
        "A transformed imported PDF annotation is not supported by this export.",
      );
    }
    const appearance = annotation.lookup(PDFName.of("AP"));
    const normalAppearance =
      appearance instanceof PDFDict
        ? appearance.lookup(PDFName.of("N"))
        : null;
    if (!isValidNormalFormAppearance(normalAppearance)) {
      throw new PdfExportError(
        "A transformed imported PDF annotation has no supported normal appearance.",
      );
    }
    if(edit.style||edit.rotationDeg){
      const styled=importedEditAppearance(pdfDoc,normalAppearance,edit.style??{},subtype.decodeText(),edit.rotationDeg,importedOriginalStyle(annotation));
      annotation.set(PDFName.of("AP"),pdfDoc.context.obj({N:pdfDoc.context.register(styled)}));
    }
    const media = displayedPageBox(page.getMediaBox(), page.getCropBox());
    const rotation = normalizePageRotation(page.getRotation()?.angle ?? 0);
    const rect = pctRectToPdfRect(edit.box, media, rotation);
    const radians=edit.rotationDeg*Math.PI/180,w=rect.x2-rect.x1,h=rect.y2-rect.y1,cx=(rect.x1+rect.x2)/2,cy=(rect.y1+rect.y2)/2,ew=Math.abs(Math.cos(radians))*w+Math.abs(Math.sin(radians))*h,eh=Math.abs(Math.sin(radians))*w+Math.abs(Math.cos(radians))*h;
    annotation.set(PDFName.of("Rect"),pdfDoc.context.obj([cx-ew/2,cy-eh/2,cx+ew/2,cy+eh/2]));
    if(edit.style?.color){const raw=edit.style.color.slice(1),hex=raw.length<=4?raw.slice(0,3).split("").map(c=>c+c).join(""):raw.slice(0,6);annotation.set(PDFName.of("C"),pdfDoc.context.obj([0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255)));}
    if(edit.style?.widthPx!==undefined)annotation.set(PDFName.of("BS"),pdfDoc.context.obj({W:edit.style.widthPx*.75,S:edit.style.lineStyle==="dashed"||edit.style.lineStyle==="dotted"?"D":"S"}));
    annotation.delete(PDFName.of("RD"));
    const sourceFlags = annotation.lookup(PDFName.of("F"));
    const flags = sourceFlags instanceof PDFNumber ? sourceFlags.asNumber() : 0;
    annotation.set(PDFName.of("F"), PDFNumber.of(((edit.style?.locked===true?flags|128|512:edit.style?.locked===false?flags&~128&~512:flags)|4)>>>0));
    if(edit.style?.order!==undefined)ranks.set(`${edit.pageIndex}:${edit.sourceId}`,edit.style.order);
    updated += 1;
  }
  pdfDoc.getPages().forEach((page,index)=>{const annots=page.node.lookup(PDFName.of("Annots"));if(!(annots instanceof PDFArray))return;const ordered=annots.asArray().map((ref,i)=>({ref,rank:ref instanceof PDFRef?ranks.get(`${index}:${ref.objectNumber}R${ref.generationNumber||""}`)??i*1024:i*1024})).sort((a,b)=>a.rank-b.rank);page.node.set(PDFName.of("Annots"),pdfDoc.context.obj(ordered.map(row=>row.ref)));});
  return { removed, updated };
}
