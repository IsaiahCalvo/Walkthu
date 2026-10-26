import type {CloudCommand} from './pdfAnnotationAppearance';
export const CLOUD_FRAME_PAD_STROKE_RATIO:number;
export function cloudOutlineBounds(geometry:{outline:CloudCommand[]}):{left:number;top:number;width:number;height:number}|null;
export function cloudStrokeBandRings(geometry:{outline:CloudCommand[];outlineRuns:CloudCommand[][];fill:CloudCommand[]|null;strokeWidth:number},options?:{budgetMs?:number;maxPieces?:number}):{rings:{x:number;y:number}[][];mode:'union'|'pieces'}|null;
