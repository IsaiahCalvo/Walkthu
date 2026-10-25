import type {MeasureScale} from '@/lib/annotation-shape';
export function formatMeasureLength(length:number,scale?:MeasureScale|null):string;
export function formatMeasureArea(area:number,scale?:MeasureScale|null):string;
export function polygonAreaPt(points:{x:number;y:number}[]):number;
export function scaleFromPreset(id:string):MeasureScale|null;
export function scaleFromCalibration(length:number,real:number|string,unit:string):MeasureScale|null;
export function layoutMeasureLabel(label:{kind:string;x:number;y:number;angle:number;text:string}|null,unitsPerPx?:number):{cx:number;cy:number;fontSize:number;width:number;height:number;radius:number;angle:number}|null;
