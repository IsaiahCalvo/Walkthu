import {readImportedTextMarkup,importedMarkupKind,resolveImportedMarkupLink} from './imported-text-markup';
import type {RawPdfAnnotation} from './pdf-imported-annotations';
import {recoverImportedTextFrame} from './pdf-imported-annotations';
import type {ImportedPdfAnnotationStyle} from '@/lib/imported-pdf-annotation-edit-contract';
import type {SurveyPdfCacheDocument} from './survey-pdf-page-adapter';
type ParsedSource={markups:ReadonlyMap<string,RawPdfAnnotation>;pdf:import('pdf-lib').PDFDocument;styles:ReadonlyMap<string,ImportedPdfAnnotationStyle>;textFrames:ReadonlyMap<string,NonNullable<ReturnType<typeof import('@/lib/pdf-export/imported-appearance-frame').readImportedTextFrame>>>};
const cache=new WeakMap<SurveyPdfCacheDocument,Promise<ParsedSource>>();
/** One immutable parse supplies dictionary defaults and copied AP resources. */
export function originalImportedDocument(document:SurveyPdfCacheDocument):Promise<ParsedSource>{
 const existing=cache.get(document);if(existing)return existing;
 const pending=(async()=>{
  if(!document.getData)throw new Error('The source PDF is unavailable.');
  const bytes=await document.getData();
  const [{PDFDocument,PDFName,PDFArray,PDFRef,PDFDict,PDFString,PDFHexString},{importedOriginalStyle},{readImportedTextFrame}]=await Promise.all([import('pdf-lib'),import('@/lib/pdf-export/imported-original-style'),import('@/lib/pdf-export/imported-appearance-frame')]);
  const pdf=await PDFDocument.load(bytes,{updateMetadata:false});const styles=new Map<string,ImportedPdfAnnotationStyle>(),markups=new Map<string,RawPdfAnnotation>(),textFrames=new Map<string,NonNullable<ReturnType<typeof readImportedTextFrame>>>();
  pdf.getPages().forEach((page,index)=>{const annots=page.node.lookup(PDFName.of('Annots'));if(!(annots instanceof PDFArray))return;for(const ref of annots.asArray()){if(!(ref instanceof PDFRef))continue;const annotation=pdf.context.lookup(ref);if(annotation instanceof PDFDict){const key=`${index}:${ref.objectNumber}R${ref.generationNumber||''}`;styles.set(key,importedOriginalStyle(annotation));
    const subtype=annotation.lookup(PDFName.of('Subtype'));
    if(subtype instanceof PDFName&&importedMarkupKind(subtype.decodeText())){const array=(key:string)=>{const value=annotation.lookup(PDFName.of(key));return value instanceof PDFArray?value.asArray().map(entry=>Number(String(entry))):undefined;};const action=annotation.lookup(PDFName.of('A')),uri=action instanceof PDFDict?action.lookup(PDFName.of('URI')):undefined;
     markups.set(key,{id:`${ref.objectNumber}R${ref.generationNumber||''}`,subtype:subtype.decodeText(),rect:array('Rect'),quadPoints:array('QuadPoints'),...(uri instanceof PDFString||uri instanceof PDFHexString?{url:uri.decodeText()}:{} )});}
    const frame=readImportedTextFrame(annotation);if(frame)textFrames.set(key,frame);}}});
  return {pdf,styles,textFrames,markups};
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
  const origin=annotation.copyOrigin;if(!origin||annotation.sourceOpacity!==undefined&&(!importedMarkupKind(annotation.subtype)||annotation.sourceMarkup!==undefined))return annotation;
  try{
   let styles=documents.get(origin.assetId);if(!styles){styles=documentForOrigin(origin).then(originalImportedDocument);documents.set(origin.assetId,styles);}
   const parsed=await styles,key=`${origin.sourcePageIndex}:${origin.annotation.id}`,original=parsed.styles.get(key),frame=parsed.textFrames.get(key);
   const pageRotation=parsed.pdf.getPage(origin.sourcePageIndex).getRotation().angle,rect=origin.annotation.originalRect,sourceBox=origin.annotation.sourceBox;
   const extent=pageRotation%180?Math.abs(rect[3]!-rect[1]!):Math.abs(rect[2]!-rect[0]!);
   const scale=sourceBox&&extent?sourceBox.width/extent:4/3;
   const sourceMarkup=!importedMarkupKind(annotation.subtype)?undefined:annotation.sourceMarkup&&annotation.sourceMarkupSize?{markup:annotation.sourceMarkup,size:annotation.sourceMarkupSize}:(await originalImportedMarkups(await documentForOrigin(origin),origin.sourcePageIndex,scale)).get(origin.annotation.id);
   const sourceTextFrame=annotation.sourceTextFrame??recoverImportedTextFrame(frame,scale,pageRotation);
   return original?{...annotation,...(sourceMarkup?{sourceMarkup:sourceMarkup.markup,sourceMarkupSize:sourceMarkup.size}:importedMarkupKind(annotation.subtype)?{sourceMarkup:null}:{}),sourceOpacity:original.opacity,sourceText:original.text,sourceTextStyle:annotation.subtype==='FreeText'?original:undefined,...(sourceTextFrame?{sourceTextFrame,rotation:annotation.rotation+(annotation.sourceTextFrame?0:sourceTextFrame.rotation)}:{}),metadata:{...annotation.metadata,...(annotation.metadata.fillColor===undefined?{fillColor:original.fillColor}:{})}}:annotation;
  }catch{
   // Missing source defaults must not discard this copy or unrelated page marks.
   return annotation;
  }
 }));
}
const markupCache=new WeakMap<SurveyPdfCacheDocument,Map<string,Promise<Map<string,{markup:NonNullable<ReturnType<typeof readImportedTextMarkup>>;size:{width:number;height:number}}>>>>();
// The saved sourceBox scale already includes UserUnit; PDF.js applies it again.
export function originalImportedMarkups(document:SurveyPdfCacheDocument,pageIndex:number,scale:number){
 let pages=markupCache.get(document);if(!pages){pages=new Map();markupCache.set(document,pages);}const key=`${pageIndex}:${scale}`,cached=pages.get(key);if(cached)return cached;
 const pending=(async()=>{const parsed=await originalImportedDocument(document),page=await document.getPage(pageIndex+1),viewport=page.getViewport?.({scale:scale/(page.userUnit??1)}),result=new Map<string,{markup:NonNullable<ReturnType<typeof readImportedTextMarkup>>;size:{width:number;height:number}}>();if(!viewport?.width||!viewport.height)return result;const text=await page.getTextContent?.(),rawAnnotations=await page.getAnnotations?.({intent:"display"});for(const [key,raw] of parsed.markups){if(!key.startsWith(`${pageIndex}:`))continue;const markup=readImportedTextMarkup(await resolveImportedMarkupLink(rawAnnotations?.find(a=>a.id===raw.id)??raw,document),viewport,text);if(markup)result.set(raw.id!,{markup,size:{width:viewport.width,height:viewport.height}});}return result;})().catch(error=>{pages!.delete(key);throw error;});pages.set(key,pending);return pending;
}
