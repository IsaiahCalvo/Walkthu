export type BrushAdjustConfig = {enabled:boolean;container:Element|null;tool:string;width:number;opacity:number;color:string;minWidth?:number;maxWidth?:number;decimals?:number;pageUnitsPerPoint?:number;onCommit:(values:{width:number|null;opacity:number|null})=>void};
export function registerBrushAdjustSource(source:()=>BrushAdjustConfig):()=>void;
export function resolveBrushAdjust(options:{start:{width:number;opacity:number};dx?:number;dy?:number;axis?:'width'|'opacity'|null;limits?:{minWidth?:number;maxWidth?:number;decimals?:number;opacity?:boolean}}):{width:number;opacity:number;axis:'width'|'opacity'|null};
export function isBrushAdjustPress(event:{pointerType?:string;altKey?:boolean;button:number;ctrlKey?:boolean}):boolean;
