import type {ComponentType,PointerEvent} from "react";
declare const SVGSelectionOverlay:ComponentType<{bbox:{left:number;top:number;width:number;height:number;angle?:number};inverseScale:number;hostHandleAttributes?:(handle:string)=>Record<string,unknown>;locked?:boolean;moveOnly?:boolean;isGroupSelection?:boolean;onHandleDrag?:(event:PointerEvent<SVGElement>,handle:string)=>void;padding?:number;hideBoundingBox?:boolean;hideRotationHandle?:boolean;hideResizeHandles?:boolean}>;
export default SVGSelectionOverlay;
