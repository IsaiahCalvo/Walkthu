import type {AnnotationTextMarkup,TextMarkupKind,TextMarkupQuad} from '@/lib/annotation-text-markup';
import {safeTextMarkupUrl} from '@/lib/annotation-text-markup';
import type {PdfImportedAnnotation,PdfViewportWithRect,RawPdfAnnotation} from './pdf-imported-annotations';
export type ImportedTextMarkup=Omit<AnnotationTextMarkup,'text'>&{text?:string};
export type PdfMarkupTextContent={items:unknown[]};
export function importedMarkupKind(subtype?:string):TextMarkupKind|null{
 return ({Highlight:'highlight',Underline:'underline',StrikeOut:'strikeout',Squiggly:'squiggly',Redact:'redact',Link:'link'} as Record<string,TextMarkupKind>)[subtype??'']??null;
}
/** Survey pdfAnnotationImporter 4138–4265: PDF.js quads and item geometry, without retaining a page text duplicate. */
export function readImportedTextMarkup(raw:RawPdfAnnotation,viewport:Partial<PdfViewportWithRect>,content?:PdfMarkupTextContent):ImportedTextMarkup|undefined{
 const kind=importedMarkupKind(raw.subtype),width=viewport.width,height=viewport.height;
 if(!kind||!width||!height||!viewport.convertToViewportPoint)return;
 const input=ArrayBuffer.isView(raw.quadPoints)?Array.from(raw.quadPoints as unknown as ArrayLike<number>):raw.quadPoints;
 let values=Array.isArray(input)?input.flatMap(quad=>Array.isArray(quad)?quad.flatMap(point=>point&&typeof point==='object'?[point.x,point.y]:[point]):quad&&typeof quad==='object'?[quad.x,quad.y]:[quad]).map(Number):[];
 if(!values.length)values=raw.rect??[];
 if(values.length===4){const [x1,y1,x2,y2]=values;values=[x1!,y2!,x2!,y2!,x1!,y1!,x2!,y1!];}
 if(!values.length||values.length%8||values.some(value=>!Number.isFinite(value)))return;
 const boxes:Array<{left:number;right:number;top:number;bottom:number}>=[];
 for(let i=0;i<values.length;i+=8){const points=Array.from({length:4},(_,j)=>viewport.convertToViewportPoint!(values[i+j*2]!,values[i+j*2+1]!));const left=Math.min(...points.map(p=>p[0]!)),right=Math.max(...points.map(p=>p[0]!)),top=Math.min(...points.map(p=>p[1]!)),bottom=Math.max(...points.map(p=>p[1]!));if(right-left>.01&&bottom-top>.01)boxes.push({left,right,top,bottom});}
 if(!boxes.length||boxes.length>32)return;
 let text='',start=Infinity,end=-Infinity;
 for(const value of content?.items??[]){
  const item=value as {str?:string;transform?:number[];width?:number;height?:number;dir?:string;hasEOL?:boolean};
  if(!item.str||!item.transform||item.transform.length<6||item.transform.some(v=>!Number.isFinite(v)))continue;
  const [a,b,c,d,e,f]=item.transform as [number,number,number,number,number,number],baseline=Math.hypot(a,b)||1,normal=Math.hypot(c,d)||baseline,w=Number.isFinite(item.width)?item.width!:baseline,h=Number.isFinite(item.height)&&item.height!>0?item.height!:normal,ux=a/baseline,uy=b/baseline,nx=-uy,ny=ux;
  const points=[[e,f],[e+ux*w,f+uy*w],[e+nx*h,f+ny*h],[e+ux*w+nx*h,f+uy*w+ny*h]].map(p=>viewport.convertToViewportPoint!(p[0]!,p[1]!));
  const left=Math.min(...points.map(p=>p[0]!)),right=Math.max(...points.map(p=>p[0]!)),top=Math.min(...points.map(p=>p[1]!)),bottom=Math.max(...points.map(p=>p[1]!)),length=item.str.length,offset=text.length;
  text+=item.str;
  if(right>left&&bottom>top)for(const box of boxes){const l=Math.max(left,box.left),r=Math.min(right,box.right),t=Math.max(top,box.top),b=Math.min(bottom,box.bottom);if(r-l<=.01||b-t<=.01)continue;let first=Math.max(0,Math.min(length,Math.floor((l-left)/(right-left)*length))),last=Math.max(first+1,Math.min(length,Math.ceil((r-left)/(right-left)*length)));if(item.dir?.toLowerCase()==='rtl')[first,last]=[length-last,length-first];start=Math.min(start,offset+first);end=Math.max(end,offset+last);}
  if(item.hasEOL)text+='\n';
 }
 const point=(x:number,y:number)=>({xPct:Math.round(Math.max(0,Math.min(1,x/width))*1e6)/1e6,yPct:Math.round(Math.max(0,Math.min(1,y/height))*1e6)/1e6});
 const quads=boxes.map(b=>[point(b.left,b.top),point(b.right,b.top),point(b.left,b.bottom),point(b.right,b.bottom)] as TextMarkupQuad).filter(q=>q[0].xPct<q[1].xPct&&q[0].yPct<q[2].yPct);
 if(!quads.length)return;
 const url=kind==='link'?safeTextMarkupUrl(raw.url??raw.unsafeUrl??''):null;
 return {kind,quads,...(Number.isFinite(start)&&end>start?{text:text.slice(start,end).slice(0,16000)}:{}),overlapMode:'layered',...(url?{url}:{}),...(kind==='link'&&!url&&raw.linkPageNumber?{pageNumber:raw.linkPageNumber}:{}),...(kind==='redact'?{applied:false}:{})};
}
/** Copied/moved imported AP quads follow their original frame into the current page. */
export function importedMarkupTarget(annotation:PdfImportedAnnotation,width:number,height:number):ImportedTextMarkup|null{
 const source=annotation.sourceMarkup,frame=annotation.sourceBox;if(!source||!frame||annotation.hidden)return null;
 // Native markup uses axis-aligned page quads; do not silently flatten a rotated AP.
 if(annotation.rotation%360!==0)return null;
 const size=annotation.sourceMarkupSize??{width,height};
 const quads=source.quads.map(q=>q.map(p=>({xPct:Math.round((annotation.left+(p.xPct*size.width-frame.left)*annotation.width/frame.width)/width*1e6)/1e6,yPct:Math.round((annotation.top+(p.yPct*size.height-frame.top)*annotation.height/frame.height)/height*1e6)/1e6})) as TextMarkupQuad);
 if(quads.some(q=>q.some(p=>p.xPct<0||p.xPct>1||p.yPct<0||p.yPct>1)))return null;
 return {...source,quads};
}
export async function resolveImportedMarkupLink(raw:RawPdfAnnotation,document?:import('./survey-pdf-page-adapter').SurveyPdfCacheDocument|null):Promise<RawPdfAnnotation>{
 if(raw.subtype!=='Link'||!raw.dest||!document)return raw;
 try{const destination=typeof raw.dest==='string'?await document.getDestination?.(raw.dest):raw.dest;if(!Array.isArray(destination)||!destination.length)return raw;const index=typeof destination[0]==='number'?destination[0]:await document.getPageIndex?.(destination[0]);return typeof index==='number'&&Number.isInteger(index)&&index>=0&&index<(document.numPages??10000)?{...raw,linkPageNumber:index+1}:raw;}catch{return raw;}
}
