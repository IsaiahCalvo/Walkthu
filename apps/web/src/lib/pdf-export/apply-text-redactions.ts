import type {PdfEngine,PdfDocumentObject} from '@embedpdf/models';
import {PdfAnnotationSubtype} from '@embedpdf/models';
import {PDF_EXPORT_LIMITS} from './limits';
import {PdfExportError,throwIfPdfExportAborted} from './errors';
/** Full content removal, never a visual-only black rectangle. Uses only the bundled local WASM. */
export async function applyTextRedactions(bytes:Uint8Array,ids:ReadonlySet<string>,signal?:AbortSignal,providedEngine?:Pick<PdfEngine,"openDocumentBuffer"|"closeDocument"|"getPageAnnotations"|"applyRedaction"|"saveAsCopy"|"destroy">):Promise<Uint8Array>{
 if(!ids.size)return bytes;
 const engine=providedEngine??await (await import('@embedpdf/engines/pdfium-direct-engine')).createPdfiumEngine(new URL('/embedpdf/pdfium.wasm',globalThis.location.origin).href,{fontFallback:null});
 let doc:PdfDocumentObject|undefined;
 try {
  throwIfPdfExportAborted(signal);
  doc=await engine.openDocumentBuffer({id:'walkthru-redaction',content:bytes.slice().buffer}).toPromise();
  const remaining=new Set(ids);
  for(const page of doc.pages){
   const annotations=await engine.getPageAnnotations(doc,page).toPromise();
   for(const annotation of annotations){
    if(!remaining.has(annotation.id))continue;
    throwIfPdfExportAborted(signal);
    if(annotation.type!==PdfAnnotationSubtype.REDACT||!await engine.applyRedaction(doc,page,annotation).toPromise())throw new PdfExportError('PDF content could not be removed. Export stopped.');
    remaining.delete(annotation.id);
   }
  }
  if(remaining.size)throw new PdfExportError('A redaction was not found. Export stopped.');
  throwIfPdfExportAborted(signal);
  const result=new Uint8Array(await engine.saveAsCopy(doc).toPromise());
  if(result.length>PDF_EXPORT_LIMITS.maxOutputBytes)throw new PdfExportError('The exported PDF is too large.');
  return result;
 }finally{if(doc)await engine.closeDocument(doc).toPromise();if(!providedEngine)await engine.destroy?.().toPromise();}
}
