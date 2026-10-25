import type {PdfImportedAnnotation} from './pdf-imported-annotations';
import type {SurveyPdfCacheDocument} from './survey-pdf-page-adapter';
import {originalImportedDocument} from './imported-original-style-cache';
/** Each edit gets its own PDF graph. The cached source and original AP stay immutable. */
export async function renderEditedFreeText(document:SurveyPdfCacheDocument,annotation:PdfImportedAnnotation,signal:AbortSignal):Promise<{canvas:HTMLCanvasElement;rasterScale:number;paintBounds:{left:number;top:number;width:number;height:number}}>{
 const [{PDFDocument,PDFObjectCopier,PDFDict,PDFName,PDFRef},{importedEditAppearance},{importedTextNeedsLayout},{writeImportedTextAppearance},{embedFlattenFonts},{frameImportedAppearance,readImportedTextFrame,uprightImportedTextAppearance},{pdfjs}]=await Promise.all([import('pdf-lib'),import('@/lib/pdf-export/imported-edit-appearance'),import('@/lib/imported-pdf-text-style'),import('@/lib/pdf-export/imported-text-appearance'),import('@/lib/pdf-export/survey/textLayout'),import('@/lib/pdf-export/imported-appearance-frame'),import('react-pdf')]);
 const source=await originalImportedDocument(document),id=annotation.copyOrigin?.annotation.id??annotation.copySourceId??annotation.id,match=/^(\d+)R(\d*)$/.exec(id);
 if(!match)throw new Error('The source text appearance is unavailable.');
 const original=source.pdf.context.lookup(PDFRef.of(Number(match[1]),Number(match[2]||0)));
 if(!(original instanceof PDFDict))throw new Error('The source text appearance is unavailable.');
 signal.throwIfAborted();
 const doc=await PDFDocument.create(),width=annotation.width*.75,height=annotation.height*.75,page=doc.addPage([width,height]);
 const detached=original.clone(source.pdf.context);for(const key of ['P','Popup','IRT'])detached.delete(PDFName.of(key));
 const copy=PDFObjectCopier.for(source.pdf.context,doc.context).copy(detached) as import("pdf-lib").PDFDict;
 const style=annotation.style??{},defaults=source.styles.get(`${annotation.copyOrigin?.sourcePageIndex??annotation.sourcePageIndex??0}:${id}`)??{};
 const ap=copy.lookup(PDFName.of('AP')) as import('pdf-lib').PDFDict,normal=ap?.lookup(PDFName.of('N'));
 const {PDFRawStream}=await import('pdf-lib');if(!(normal instanceof PDFRawStream))throw new Error('The source text appearance is unavailable.');
 const sourceFrame=readImportedTextFrame(copy),base=uprightImportedTextAppearance(doc,normal,Boolean(sourceFrame));
 let reference:ReturnType<typeof writeImportedTextAppearance>|undefined=sourceFrame?.reference,edited=base;
 if(importedTextNeedsLayout(style.text)){
  const text={...defaults.text,...style.text},fonts=await embedFlattenFonts(doc,[{text:text.value??annotation.contents,fontSize:text.fontSizePx??16}]);
  reference=writeImportedTextAppearance(doc,page,copy,style,width,height,fonts);
  edited=(copy.lookup(PDFName.of('AP')) as import('pdf-lib').PDFDict).lookup(PDFName.of('N')) as import('pdf-lib').PDFRawStream;
 }else edited=importedEditAppearance(doc,base,style,'FreeText',0,defaults,0,sourceFrame?.reference);
 const frame=frameImportedAppearance(doc,base,edited,width,height,0,reference);
 copy.set(PDFName.of('AP'),doc.context.obj({N:doc.context.register(frame.appearance)}));
 page.setSize(frame.bounds.width,frame.bounds.height);
 copy.set(PDFName.of('Rect'),doc.context.obj([0,0,frame.bounds.width,frame.bounds.height]));copy.set(PDFName.of('F'),doc.context.obj(4));
 page.node.set(PDFName.of('Annots'),doc.context.obj([doc.context.register(copy)]));
 const bytes=await doc.save();signal.throwIfAborted();
 pdfjs.GlobalWorkerOptions.workerSrc="/pdf.worker.min.mjs";
 const loading=pdfjs.getDocument({data:bytes}),abort=()=>{void loading.destroy();};signal.addEventListener('abort',abort,{once:true});
 let canvas:HTMLCanvasElement|null=null;
 try{
  const pdf=await loading.promise,pdfPage=await pdf.getPage(1),rasterScale=Math.min(2,Math.sqrt(2_000_000/Math.max(1,frame.bounds.width*frame.bounds.height*(4/3)**2)),8192/(frame.bounds.width*4/3),8192/(frame.bounds.height*4/3));
  const viewport=pdfPage.getViewport({scale:4/3*rasterScale});canvas=window.document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);canvas.style.display='block';canvas.style.width='100%';canvas.style.height='100%';
  const context=canvas.getContext('2d',{alpha:true});if(!context)throw new Error('Could not draw the text appearance.');
  const task=pdfPage.render({canvas,canvasContext:context,viewport,annotationMode:1,background:'rgba(0,0,0,0)'});
  const cancel=()=>task.cancel();signal.addEventListener('abort',cancel,{once:true});const timeout=setTimeout(cancel,8000);
  try{await task.promise;signal.throwIfAborted();}finally{clearTimeout(timeout);signal.removeEventListener('abort',cancel);}
  return {canvas,rasterScale,paintBounds:frame.paintBounds};
 }catch(error){if(canvas){canvas.width=0;canvas.height=0;}throw error;}
 finally{signal.removeEventListener('abort',abort);await loading.destroy();}
}
