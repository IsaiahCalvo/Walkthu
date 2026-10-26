type Frame={handleId:string;pointerX:number;pointerY:number;anchorX:number;anchorY:number;centerX:number;centerY:number;angleDeg?:number;width?:number;height?:number;scaleX?:number;scaleY?:number};
export function resizeGrabOffset(frame:Frame):{dx:number;dy:number};
export function signedLocalGrabDelta(frame:Frame):{dx:number;dy:number};
