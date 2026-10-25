import {importedMarkupKind} from '../imported-text-markup';
import {importedTextModel,importedTextFormat} from "./imported-text-model";
import type {WalkthroughStrokeSelectionStyle} from "@/lib/walkthrough-events";
import type {SelectedMarkHost} from "./selected-mark-host";

function normalizedColor(value:string){
 const hex=value.toLowerCase();
 if(/^#[0-9a-f]{3}$/.test(hex))return `#${hex.slice(1).split('').map(c=>c+c).join('')}`;
 const rgb=/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(hex);
 return rgb?`#${rgb.slice(1).map(c=>Number(c).toString(16).padStart(2,'0')).join('')}`:hex;
}
export function selectedMarksUsePaintSwatch(hosts:SelectedMarkHost[]){
 return hosts.some(host=>(host.data?.native??[]).some(a=>Boolean(a.stroke.text||a.stroke.shape&&["rect","ellipse","polygon"].includes(a.stroke.shape.kind)))||(host.data?.imported?.annotations??[]).some(a=>["square","circle","polygon","freetext"].includes(a.subtype.toLowerCase())));
}
export function selectedMarkStyle(hosts:SelectedMarkHost[],paintRole?:"box"):WalkthroughStrokeSelectionStyle|null{
 const styles:WalkthroughStrokeSelectionStyle[]=hosts.flatMap(host=>[
  ...(host.data?.native??[]).map(annotation=>{const s=annotation.stroke;return {kind:annotation.kind,tool:s.textMarkup?"text-markup":s.text?.kind??(s.shape?`shape-${s.shape.kind}`:annotation.kind),color:normalizedColor(s.color),widthPx:s.text?.fontSizePx??s.widthPx,opacity:s.opacity,lineStyle:s.lineStyle??"solid",shapeStyle:s.shape,textFormat:s.text?.format} as WalkthroughStrokeSelectionStyle;}),
  ...(host.data?.imported?.annotations??[]).map(annotation=>{
   const subtype=annotation.subtype.toLowerCase(),shape=({square:"rect",circle:"ellipse",polygon:"polygon",line:"line",polyline:"polyline"} as const)[subtype as "square"],s=annotation.style??{};
   if(subtype==='freetext'){const text=importedTextModel(annotation);return {kind:'pen',tool:'text',color:normalizedColor(text.color!),widthPx:text.fontSizePx!,opacity:s.opacity??annotation.sourceOpacity??1,lineStyle:s.lineStyle??annotation.sourceTextStyle?.lineStyle??'solid',textFormat:importedTextFormat(annotation),shapeStyle:{cloudIntensity:s.cloudIntensity??2,fillColor:s.fillColor??annotation.metadata.fillColor??'none',fillOpacity:s.fillOpacity??1}} as WalkthroughStrokeSelectionStyle;}
   return {kind:"pen",tool:importedMarkupKind(annotation.subtype)?"text-markup":shape?`shape-${shape}`:subtype==="freetext"?"text":"pen",color:normalizedColor(s.color??annotation.metadata.color??"#111827"),widthPx:s.widthPx??(annotation.metadata.borderWidth??2)*4/3,opacity:s.opacity??annotation.sourceOpacity??1,lineStyle:s.lineStyle??"solid",...(shape?{shapeStyle:{cloudIntensity:s.cloudIntensity??2,fillColor:s.fillColor??annotation.metadata.fillColor??"none",fillOpacity:s.fillOpacity??1}}:{})} as WalkthroughStrokeSelectionStyle;
  }),
 ]);
 if(paintRole==='box')for(let i=0;i<styles.length;i++){
  const style=styles[i]!;if(style.tool!=='text'&&style.tool!=='callout')continue;
  const format=style.textFormat??{};
  styles[i]={...style,color:normalizedColor(format.borderColor??style.color),widthPx:format.borderWidth??2,opacity:format.borderOpacity??style.opacity,
   shapeStyle:{cloudIntensity:format.cloudIntensity??2,fillColor:format.fillColor==='transparent'?'none':format.fillColor??'none',fillOpacity:format.fillOpacity??1}};
 }
 const first=styles.find(style=>style.tool!=="text-markup")??styles[0];if(!first)return null;
 const differs=(value:(style:WalkthroughStrokeSelectionStyle)=>unknown)=>styles.some(style=>value(style)!==value(first));
 const group=(style:WalkthroughStrokeSelectionStyle)=>style.tool==="text-markup"?"selection":style.tool?.startsWith("shape-")||style.tool?.startsWith("measure-")?"shapes":style.tool==="text"||style.tool==="callout"?"text":"draw";
 const toolbarGroup=styles.filter(style=>style.tool!=="text-markup").every(style=>group(style)===group(first))?group(first):"selection";
 return {...first,toolbarGroup,paintSwatch:selectedMarksUsePaintSwatch(hosts),mixed:{color:differs(s=>s.color),width:differs(s=>s.widthPx),opacity:differs(s=>s.opacity),lineStyle:differs(s=>s.lineStyle),fillColor:differs(s=>s.shapeStyle?.fillColor??"none"),fillOpacity:differs(s=>s.shapeStyle?.fillOpacity??1)}};
}
