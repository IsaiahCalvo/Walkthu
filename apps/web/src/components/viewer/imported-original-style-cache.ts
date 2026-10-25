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
 })();cache.set(document,pending);return pending;
}
