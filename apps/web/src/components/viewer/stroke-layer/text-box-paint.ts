import type {AnnotationTextFormat} from '@/lib/annotation-text';
import {calloutLineDashArray} from '../survey/components/Callout/types';

// Survey's text renderer paints a background independently and draws a border
// only for a positive width. Old Walkthru Text records have no border settings.
export function textBoxPaint(format:AnnotationTextFormat,color:string,callout:boolean,lineStyle?:string){
 const explicitBorder=format.borderWidth!==undefined||format.borderColor!==undefined||format.borderOpacity!==undefined;
 const borderColor=format.borderColor??color;
 const width=callout?Math.max(1,(format.borderWidth??2)*.7):explicitBorder?(format.borderWidth??2):0;
 return {
  borderColor,
  borderWidth:borderColor==='transparent'?0:width,
  fill:format.fillColor&&format.fillColor!=='transparent'?format.fillColor:null,
  dash:calloutLineDashArray(lineStyle),
 };
}
