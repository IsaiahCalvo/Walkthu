import type {WalkthroughStrokeSelectionStyle} from "@/lib/walkthrough-events";
import type {SelectedMarkHost} from "./selected-mark-host";
export function selectedMarkStyle(hosts:SelectedMarkHost[]):WalkthroughStrokeSelectionStyle|null{
 const native=hosts.flatMap(host=>host.data?.native??[])[0];
 if(native){const s=native.stroke;return {kind:native.kind,tool:s.text?.kind??(s.shape?`shape-${s.shape.kind}`:native.kind),color:s.color,widthPx:s.text?.fontSizePx??s.widthPx,opacity:s.opacity,lineStyle:s.lineStyle,shapeStyle:s.shape,textFormat:s.text?.format};}
 const imported=hosts.flatMap(host=>host.data?.imported?.annotations??[])[0];if(!imported)return null;
 const subtype=imported.subtype.toLowerCase(),shape=subtype==="square"?"rect":subtype==="circle"?"ellipse":subtype==="polygon"?"polygon":subtype==="line"?"line":subtype==="polyline"?"polyline":null,style=imported.style??{};
 return {kind:"pen",tool:shape?`shape-${shape}`:subtype==="freetext"?"text":"pen",color:style.color??imported.metadata.color??"#111827",widthPx:style.widthPx??(imported.metadata.borderWidth??2)*4/3,opacity:style.opacity??1,lineStyle:style.lineStyle??"solid",...(shape?{shapeStyle:{fillColor:style.fillColor??"none",fillOpacity:style.fillOpacity??1}}:{})};
}
export function selectedMarksUsePaintSwatch(hosts:SelectedMarkHost[]){return hosts.every(host=>(host.data?.native??[]).every(annotation=>Boolean(annotation.stroke.text||annotation.stroke.shape&&["rect","ellipse","polygon"].includes(annotation.stroke.shape.kind)))&&(host.data?.imported?.annotations??[]).every(annotation=>["square","circle","polygon","freetext"].includes(annotation.subtype.toLowerCase())));}
