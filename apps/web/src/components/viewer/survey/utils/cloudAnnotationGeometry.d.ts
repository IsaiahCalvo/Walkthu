import type {CloudCommand} from './pdfAnnotationAppearance';
export const CLOUD_FRAME_PAD_STROKE_RATIO:number;
export function cloudOutlineBounds(geometry:{outline:CloudCommand[]}):{left:number;top:number;width:number;height:number}|null;
export function cloudStrokeBandRings(geometry:{outline:CloudCommand[];outlineRuns:CloudCommand[][];fill:CloudCommand[]|null;strokeWidth:number},options?:{budgetMs?:number;maxPieces?:number}):{rings:{x:number;y:number}[][];mode:'union'|'pieces'}|null;

export function cloudSelectionChrome(obj:object,geometry:{points:{x:number;y:number}[];outline:CloudCommand[];outlineRuns:CloudCommand[][];fill:CloudCommand[]|null;origin:{x:number;y:number};pivot:{x:number;y:number};angle:number;strokeWidth:number}):{frame:{left:number;top:number;width:number;height:number};anchors:Record<string,{x:number;y:number}>;rotationCenter:{x:number;y:number};angle:number}|null;
