import type {AnnotationStroke} from '@/app/actions/annotation-actions';
import type {AnnotationTextFormat} from '@/lib/annotation-text';
import type {StrokePoint} from './stroke-path';
import {calloutBoxCloudStandIn,textboxCloudStandIn} from '../survey/utils/textCloudBorder';
// Survey renders text clouds through a rectangle stand-in; the host retains its normalized frame.
export function textCloudStroke(corners:StrokePoint[],format:AnnotationTextFormat,color:string,opacity:number,callout:boolean):AnnotationStroke {
 const borderWidth=callout?Math.max(1,(format.borderWidth??2)*.7):format.borderWidth??2;
 const intensity=format.cloudIntensity??2;
 const standIn=callout?calloutBoxCloudStandIn({style:{lineStyle:'cloud',cloudIntensity:intensity}},{x:0,y:0,width:1,height:1},{strokeWidth:borderWidth}):textboxCloudStandIn({type:'textbox',width:1,height:1,strokeWidth:borderWidth,stroke:format.borderColor??color,data:{pdfCloudIntensity:intensity}});
 const points=[...corners,corners[0]!];
 return {points,geometry:{type:'centerline',segments:[points]},color:format.borderColor??color,opacity:format.borderOpacity??opacity,widthPx:borderWidth,lineStyle:'cloud',shape:{kind:'rect',cloudIntensity:standIn?.data.pdfCloudIntensity??intensity,fillColor:format.fillColor&&format.fillColor!=='transparent'?format.fillColor:'none',fillOpacity:format.fillOpacity??1}};
}
