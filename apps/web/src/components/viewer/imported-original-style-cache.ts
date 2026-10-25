import type {ImportedPdfAnnotationStyle} from '@/lib/imported-pdf-annotation-edit-contract';
import type {SurveyPdfCacheDocument} from './survey-pdf-page-adapter';
const cache=new WeakMap<SurveyPdfCacheDocument,Promise<ReadonlyMap<string,ImportedPdfAnnotationStyle>>>();
/** PDF.js omits IC/CA from Square data. Read the already-loaded source once. */
export function originalImportedStyles(document:SurveyPdfCacheDocument):Promise<ReadonlyMap<string,ImportedPdfAnnotationStyle>>{
 if(!document.getData)return Promise.resolve(new Map());
 const existing=cache.get(document);if(existing)return existing;
 const pending=(async()=>{
  const bytes=await document.getData!();
  const [{PDFDocument,PDFName,PDFArray,PDFRef,PDFDict},{importedOriginalStyle}]=await Promise.all([import('pdf-lib'),import('@/lib/pdf-export/imported-original-style')]);
  const pdf=await PDFDocument.load(bytes,{updateMetadata:false});const styles=new Map<string,ImportedPdfAnnotationStyle>();
  pdf.getPages().forEach((page,index)=>{const annots=page.node.lookup(PDFName.of('Annots'));if(!(annots instanceof PDFArray))return;for(const ref of annots.asArray()){if(!(ref instanceof PDFRef))continue;const annotation=pdf.context.lookup(ref);if(annotation instanceof PDFDict)styles.set(`${index}:${ref.objectNumber}R${ref.generationNumber||''}`,importedOriginalStyle(annotation));}});
  return styles;
 })().catch(error=>{
  // Keep successful reads shared, but let the existing loader retry transient failures.
  if(cache.get(document)===pending)cache.delete(document);
  throw error;
 });cache.set(document,pending);return pending;
}


/** Resolve the immutable source default even when a pasted page has no original. */
export async function withImportedCopyDefaults(annotations:import('./pdf-imported-annotations').PdfImportedAnnotation[],documentForOrigin:(origin:import('@/lib/imported-annotation-copy-origin').ImportedAnnotationCopyOrigin)=>Promise<SurveyPdfCacheDocument>){
 const documents=new Map<string,Promise<ReadonlyMap<string,ImportedPdfAnnotationStyle>>>();
 return Promise.all(annotations.map(async annotation=>{
  const origin=annotation.copyOrigin;if(!origin||annotation.sourceOpacity!==undefined)return annotation;
  try{
   let styles=documents.get(origin.assetId);if(!styles){styles=documentForOrigin(origin).then(originalImportedStyles);documents.set(origin.assetId,styles);}
   const original=(await styles).get(`${origin.sourcePageIndex}:${origin.annotation.id}`);
   return original?{...annotation,sourceOpacity:original.opacity,metadata:{...annotation.metadata,...(annotation.metadata.fillColor===undefined?{fillColor:original.fillColor}:{})}}:annotation;
  }catch{
   // Missing source defaults must not discard this copy or unrelated page marks.
   return annotation;
  }
 }));
}
