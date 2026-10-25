import type {AnnotationStroke} from '@/app/actions/annotation-actions';
import {safeTextMarkupUrl,validTextMarkup,type AnnotationTextMarkup,type TextMarkupQuad} from '@/lib/annotation-text-markup';
import {inversePageViewPoint,type PageViewTransform} from '@/lib/page-view-transform';
export const TEXT_MARKUP_PAINT={highlight:{color:'#f5c229',opacity:40},underline:{color:'#ef3029',opacity:100},squiggly:{color:'#15803d',opacity:100},strikeout:{color:'#3d63dc',opacity:100},redact:{color:'#000000',opacity:100},link:{color:'#2563eb',opacity:100}};
export function clientRectToNormalizedQuad(rect:{left:number;top:number;right:number;bottom:number},page:{left:number;top:number;width:number;height:number},view:PageViewTransform={}):TextMarkupQuad|null {
 if(!(page.width>0&&page.height>0))return null;
 const corners=[[rect.left,rect.top],[rect.right,rect.top],[rect.left,rect.bottom],[rect.right,rect.bottom]].map(([x,y])=>inversePageViewPoint({x:Math.max(0,Math.min(1,(x-page.left)/page.width)),y:Math.max(0,Math.min(1,(y-page.top)/page.height))},view));
 const left=Math.min(...corners.map(p=>p.x)),right=Math.max(...corners.map(p=>p.x)),top=Math.min(...corners.map(p=>p.y)),bottom=Math.max(...corners.map(p=>p.y));
 if(right-left<.00001||bottom-top<.00001)return null;
 const point=(xPct:number,yPct:number)=>({xPct:Math.round(xPct*1e6)/1e6,yPct:Math.round(yPct*1e6)/1e6});
 return [point(left,top),point(right,top),point(left,bottom),point(right,bottom)];
}
export function buildTextMarkupStroke(input:AnnotationTextMarkup,paint?:{color:string;opacity:number}):AnnotationStroke {
 const markup={overlapMode:"layered" as const,...input,...(input.url?{url:safeTextMarkupUrl(input.url)??input.url}:{}),...(input.kind==='redact'?{applied:input.applied??true}:{})};
 if(!validTextMarkup(markup))throw new Error('Invalid text markup. Select fewer lines or enter a safe link.');
 const chosen=paint??TEXT_MARKUP_PAINT[input.kind];
 const filled=['highlight','redact'].includes(input.kind);
 const segments=input.quads.map(q=>{
  const [tl,tr,bl,br]=q;
  if(filled)return [tl,tr,br,bl];
  const height=bl.yPct-tl.yPct,y=input.kind==='strikeout'?(tl.yPct+bl.yPct)/2:bl.yPct-height/4;
  if(input.kind!=='squiggly')return [{xPct:tl.xPct,yPct:y},{xPct:tr.xPct,yPct:y}];
  const count=Math.min(200,Math.max(4,Math.ceil((tr.xPct-tl.xPct)/(height*.25))));
  return Array.from({length:count+1},(_,i)=>({xPct:tl.xPct+(tr.xPct-tl.xPct)*i/count,yPct:y+(i%2?height*.08:-height*.08)}));
 });
 return {points:segments[0],geometry:filled?{type:'outline',polygons:segments.map(s=>[s])}:{type:'centerline',segments},color:input.kind==='redact'?'#000000':chosen.color,opacity:chosen.opacity/100,widthPx:1.2,textMarkup:markup,locked:true};
}
