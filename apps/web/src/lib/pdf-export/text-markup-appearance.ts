import {PdfExportError} from './errors';
import {PDFName} from 'pdf-lib';
import type {ExportTextMarkup} from './export-annotation';
import type {AdapterContext} from './adapters';
import {pctPointToPdfPoint} from './coordinate-space';
import {registerNormalAppearance,pdfNumberToken} from './appearance-stream';
import {cssColorToRgbTriplet,pdfString,registerAnnotationDict} from './pdf-export-shared';
import {safeTextMarkupUrl} from '../annotation-text-markup';
export const TEXT_MARKUP_SUBTYPE={highlight:'Highlight',underline:'Underline',squiggly:'Squiggly',strikeout:'StrikeOut',link:'Link',redact:'Redact'};
export function writeTextMarkup(annotation:ExportTextMarkup,ctx:AdapterContext){
 const quads=annotation.quads.map(q=>q.map(p=>pctPointToPdfPoint(p,ctx.media,ctx.rotation)));
 const all=quads.flat(),rect={x1:Math.min(...all.map(p=>p.x)),y1:Math.min(...all.map(p=>p.y)),x2:Math.max(...all.map(p=>p.x)),y2:Math.max(...all.map(p=>p.y))};
 if(!(rect.x2>rect.x1&&rect.y2>rect.y1))throw new Error('Invalid text quad.');
 const point=(p:{x:number;y:number})=>`${pdfNumberToken(p.x-rect.x1)} ${pdfNumberToken(p.y-rect.y1)}`;
 const color=cssColorToRgbTriplet(annotation.color),rgb=color.map(pdfNumberToken).join(' ');
 const commands=[`${rgb} rg`,`${rgb} RG`,'0.9 w'];
 for(const [tl,tr,bl,br] of quads){
  if(annotation.kind==='highlight'||annotation.kind==='redact')commands.push(`${point(tl)} m ${point(tr)} l ${point(br)} l ${point(bl)} l h f`);
  else {
   const fraction=annotation.kind==='strikeout'?.5:.75;
   const a={x:tl.x+(bl.x-tl.x)*fraction,y:tl.y+(bl.y-tl.y)*fraction},b={x:tr.x+(br.x-tr.x)*fraction,y:tr.y+(br.y-tr.y)*fraction};
   commands.push(`${point(a)} m`);
   if(annotation.kind==='squiggly'){
    const n=Math.max(4,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/2));
    for(let i=1;i<=n;i++){const wave=i%2?.6:-.6,length=Math.hypot(bl.x-tl.x,bl.y-tl.y)||1;commands.push(`${point({x:a.x+(b.x-a.x)*i/n+(bl.x-tl.x)*wave/length,y:a.y+(b.y-a.y)*i/n+(bl.y-tl.y)*wave/length})} l`);}
   }else commands.push(`${point(b)} l`);
   commands.push('S');
  }
 }
 const appearance=registerNormalAppearance({pdfDoc:ctx.pdfDoc,rect,opacity:annotation.opacity,multiply:annotation.kind==='highlight'&&annotation.overlapMode!=='uniform',commands:commands.join('\n')});
 const dict:Record<string,unknown>={Type:'Annot',Subtype:TEXT_MARKUP_SUBTYPE[annotation.kind],Rect:[rect.x1,rect.y1,rect.x2,rect.y2],QuadPoints:all.flatMap(p=>[p.x,p.y]),C:color,CA:annotation.opacity,NM:pdfString(annotation.id),P:ctx.page.ref,F:4,AP:{N:appearance},Contents:pdfString('')};
 if(annotation.kind==='redact'){dict.IC=[0,0,0];dict.RO=appearance;}
 if(annotation.kind==='link'){
  dict.Border=[0,0,0];
  if(annotation.pageTarget||annotation.pageNumber){
   if(annotation.pageTarget&&(!ctx.documentIdentity||annotation.pageTarget.floorId!==ctx.documentIdentity.floorId||annotation.pageTarget.assetId!==ctx.documentIdentity.assetId))throw new PdfExportError('Hyperlink points to another or replaced PDF. Remove or update the link.');
   const index=annotation.pageTarget?.pageIndex??Number(annotation.pageNumber)-1,target=ctx.linkPages?.get(index);
   if(!target)throw new PdfExportError('Hyperlink points to a missing or removed page. Remove or update the link.');
   dict.Dest=[target.ref,PDFName.of('Fit')];
  }
  else {const url=annotation.url&&safeTextMarkupUrl(annotation.url);if(!url)throw new Error('Unsafe hyperlink.');dict.A={S:'URI',URI:pdfString(url)};}
 }
 return registerAnnotationDict(ctx.pdfDoc,dict);
}
