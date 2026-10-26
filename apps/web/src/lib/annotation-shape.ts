export const LINE_ENDINGS = ['none','solidTriangle','openTriangle','openCircle','vShape','horizontalLine','diamond','square','slash'] as const;
export type LineEnding = typeof LINE_ENDINGS[number];
export type ShapeKind = 'rect'|'ellipse'|'line'|'arrow'|'polygon'|'polyline';
export type ShapeStyle = {cloudIntensity?:number;fillColor?:string;fillOpacity?:number;startArrowheadStyle?:LineEnding;arrowheadStyle?:LineEnding};
export type AnnotationShape = ShapeStyle & {kind:ShapeKind;midpoint?:{xPct:number;yPct:number}};
export type MeasureScale = {ptPerUnit:number;unit:'in'|'ft'|'yd'|'mm'|'cm'|'m';label:string};
export type AnnotationMeasure = {kind:'length'|'area';scale?:MeasureScale};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function validMeasureScale(v:unknown):v is MeasureScale {
 return record(v)&&Object.keys(v).every(k=>['ptPerUnit','unit','label'].includes(k))&&typeof v.ptPerUnit==='number'&&Number.isFinite(v.ptPerUnit)&&v.ptPerUnit>0&&v.ptPerUnit<=1e12&&['in','ft','yd','mm','cm','m'].includes(String(v.unit))&&typeof v.label==='string'&&v.label.length<=160;
}
export function validShapeStyle(v:unknown):v is ShapeStyle & Record<string,unknown> {
 if(!record(v))return false;
 if(v.cloudIntensity!==undefined&&!(typeof v.cloudIntensity==='number'&&Number.isFinite(v.cloudIntensity)&&v.cloudIntensity>=1&&v.cloudIntensity<=20))return false;
 if(v.fillColor!==undefined&&!(typeof v.fillColor==='string'&&(/^(#[0-9a-f]{3}|#[0-9a-f]{6})$/i.test(v.fillColor)||v.fillColor==='none')))return false;
 if(v.fillOpacity!==undefined&&!(typeof v.fillOpacity==='number'&&Number.isFinite(v.fillOpacity)&&v.fillOpacity>=0&&v.fillOpacity<=1))return false;
 return [v.startArrowheadStyle,v.arrowheadStyle].every(x=>x===undefined||LINE_ENDINGS.includes(x as LineEnding));
}
export function validMeasure(v:unknown,shape:AnnotationShape|undefined):v is AnnotationMeasure {
 return record(v)&&Object.keys(v).every(k=>['kind','scale'].includes(k))&&((v.kind==='length'&&(shape?.kind==='line'||shape?.kind==='polyline'))||(v.kind==='area'&&shape?.kind==='polygon'))&&(v.scale===undefined||validMeasureScale(v.scale));
}
