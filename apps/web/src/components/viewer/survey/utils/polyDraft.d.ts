export type PolyDraft={tool:'polygon'|'polyline';points:{x:number;y:number}[];preview:{x:number;y:number};snapToFirst:boolean};
export function createPolyDraft(tool:string,point:{x:number;y:number}):PolyDraft|null;
export function addPolyDraftPoint(draft:PolyDraft,point:{x:number;y:number},options?:{shiftKey?:boolean}):PolyDraft;
export function updatePolyDraftPreview(draft:PolyDraft,point:{x:number;y:number},options?:{shiftKey?:boolean;snapRadius?:number}):PolyDraft;
export function isPointNearPolyDraftFirstPoint(point:{x:number;y:number},draft:PolyDraft,radius:number):boolean;
export function resolvePolyDraftFinish(draft:PolyDraft,action?:'finish'|'close'):{ok:false;reason:string}|{ok:true;finalType:'polygon'|'polyline';points:{x:number;y:number}[];closed:boolean};
export function canFinishPolyDraft(draft:PolyDraft):boolean;
export function movePolyVertexPoints(points:{x:number;y:number}[],index:number,target:{x:number;y:number}):{x:number;y:number}[];
