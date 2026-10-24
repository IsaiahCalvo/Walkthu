export type SnapPoint={x:number;y:number};
export type SnapEvent={altKey?:boolean;shiftKey?:boolean;pointerType?:string};
export function drawSnapEventOptions(event:SnapEvent,inverseScale:number): {shiftKey:boolean;tolPage:number;angleAssistDeg:number;coarse:boolean};
export function resolveDrawSnap(anchor:SnapPoint|null,point:SnapPoint,options:{shiftKey?:boolean;endpointSnap?:boolean;candidates?:SnapPoint[];tolPage?:number;stepDeg?:number;angleAssistDeg?:number;coarse?:boolean}): {point:SnapPoint;endpoint:(SnapPoint & {coarse?:boolean}) | null};
export function collectEndpointCandidates(objects:unknown[]): SnapPoint[];
