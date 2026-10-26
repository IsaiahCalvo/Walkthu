export type PolyPoint={x:number;y:number};
export type EditablePoly={type:'polygon'|'polyline';points:PolyPoint[];left?:number;top?:number;angle?:number;scaleX?:number;scaleY?:number};
export function canRemovePolyVertex(obj:EditablePoly):boolean;
export function removePolyVertex<T extends EditablePoly>(obj:T,index:number):T|null;
export function insertPolyVertex<T extends EditablePoly>(obj:T,index:number,t:number):T|null;
export function insertVertexOnNearestEdge(points:PolyPoint[],point:PolyPoint,tolerance?:number,options?:{closed?:boolean}):{points:PolyPoint[];index:number;segmentIndex:number;t:number}|null;
export function polyVertexMenuLayout(args:{x:number;y:number;touch?:boolean;viewportWidth?:number;viewportHeight?:number;margin?:number}):{left:number;top:number;width:number;rowHeight:number};
export function createPolyEdgePressGate(): {arm(x:number,y:number,now?:number):object|null;fire(token:object):boolean;end():void;pressLive(now?:number):boolean;consume(menu:object):boolean};
