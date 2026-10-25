export type CloudCommand=['M'|'L'|'C'|'Z',...number[]];
export function buildCloudRenderPaths(points:{x:number;y:number}[],intensity?:number,strokeWidth?:number,unitScale?:number,kind?:string,options?:{fill?:boolean}):{outline:CloudCommand[];outlineRuns:CloudCommand[][];fill:CloudCommand[]|null}|null;
export function cloudCommandsToPathData(commands:CloudCommand[]):string;

export function ellipseCloudPoints(left:number,top:number,width:number,height:number):{x:number;y:number}[];
