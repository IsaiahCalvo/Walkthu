import type {CloudCommand} from './pdfAnnotationAppearance';
export function cloudStrokeBandRings(geometry:{outline:CloudCommand[];outlineRuns:CloudCommand[][];fill:CloudCommand[]|null;strokeWidth:number},options?:{budgetMs?:number;maxPieces?:number}):{rings:{x:number;y:number}[][];mode:'union'|'pieces'}|null;
