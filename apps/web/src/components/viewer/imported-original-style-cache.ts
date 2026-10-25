import {recoverImportedTextFrame} from './pdf-imported-annotations';
import type {ImportedPdfAnnotationStyle} from '@/lib/imported-pdf-annotation-edit-contract';
import type {SurveyPdfCacheDocument} from './survey-pdf-page-adapter';
type ParsedSource={pdf:import('pdf-lib').PDFDocument;styles:ReadonlyMap<string,ImportedPdfAnnotationStyle>;textFrames:ReadonlyMap<string,NonNullable<ReturnType<typeof import('@/lib/pdf-export/imported-appearance-frame').readImportedTextFrame>>>};
const cache=new WeakMap<SurveyPdfCacheDocument,Promise<ParsedSource>>();
/** One immutable parse supplies dictionary defaults and copied AP resources. */
export function originalImportedDocument(document:SurveyPdfCacheDocument):Promise<ParsedSource>{
 const existing=cache.get(document);if(existing)return existing;
 const pending=(async()=>{
  if(!document.getData)throw new Error('The source PDF is unavailable.');
  const bytes=await document.getData();
  const [{PDFDocument,PDFName,PDFArray,PDFRef,PDFDict},{importedOriginalStyle},{readImportedTextFrame}]=await Promise.all([import('pdf-lib'),import('@/lib/pdf-export/imported-original-style'),import('@/lib/pdf-export/imported-appearance-frame')]);
  const pdf=await PDFDocument.load(bytes,{updateMetadata:false});const styles=new Map<string,ImportedPdfAnnotationStyle>(),textFrames=new Map<string,NonNullable<ReturnType<typeof readImportedTextFrame>>>();
  pdf.getPages().forEach((page,index)=>{const annots=page.node.lookup(PDFName.of('Annots'));if(!(annots instanceof PDFArray))return;for(const ref of annots.asArray()){if(!(ref instanceof PDFRef))continue;const annotation=pdf.context.lookup(ref);if(annotation instanceof PDFDict){const key=`${index}:${ref.objectNumber}R${ref.generationNumber||''}`;styles.set(key,importedOriginalStyle(annotation));const frame=readImportedTextFrame(annotation);if(frame)textFrames.set(key,frame);}}});
  return {pdf,styles,textFrames};
 })().catch(error=>{
  if(cache.get(document)===pending)cache.delete(document);
  throw error;
 });cache.set(document,pending);return pending;
}
export async function originalImportedStyles(document:SurveyPdfCacheDocument):Promise<ReadonlyMap<string,ImportedPdfAnnotationStyle>>{
 if(!document.getData)return new Map();
 return (await originalImportedDocument(document)).styles;
}


/** Resolve the immutable source default even when a pasted page has no original. */
export async function withImportedCopyDefaults(annotations:import('./pdf-imported-annotations').PdfImportedAnnotation[],documentForOrigin:(origin:import('@/lib/imported-annotation-copy-origin').ImportedAnnotationCopyOrigin)=>Promise<SurveyPdfCacheDocument>){
 const documents=new Map<string,Promise<ParsedSource>>();
 return Promise.all(annotations.map(async annotation=>{
  const origin=annotation.copyOrigin;if(!origin||annotation.sourceOpacity!==undefined)return annotation;
  try{
   let styles=documents.get(origin.assetId);if(!styles){styles=documentForOrigin(origin).then(originalImportedDocument);documents.set(origin.assetId,styles);}
   const parsed=await styles,key=`${origin.sourcePageIndex}:${origin.annotation.id}`,original=parsed.styles.get(key),frame=parsed.textFrames.get(key);
   const pageRotation=parsed.pdf.getPage(origin.sourcePageIndex).getRotation().angle,rect=origin.annotation.originalRect,sourceBox=origin.annotation.sourceBox;
   const extent=pageRotation%180?Math.abs(rect[3]!-rect[1]!):Math.abs(rect[2]!-rect[0]!);
   const scale=sourceBox&&extent?sourceBox.width/extent:4/3;
   const sourceTextFrame=annotation.sourceTextFrame??recoverImportedTextFrame(frame,scale,pageRotation);
   return original?{...annotation,sourceOpacity:original.opacity,sourceText:original.text,sourceTextStyle:annotation.subtype==='FreeText'?original:undefined,...(sourceTextFrame?{sourceTextFrame,rotation:annotation.rotation+(annotation.sourceTextFrame?0:sourceTextFrame.rotation)}:{}),metadata:{...annotation.metadata,...(annotation.metadata.fillColor===undefined?{fillColor:original.fillColor}:{})}}:annotation;
  }catch{
   // Missing source defaults must not discard this copy or unrelated page marks.
   return annotation;
  }
 }));
}
