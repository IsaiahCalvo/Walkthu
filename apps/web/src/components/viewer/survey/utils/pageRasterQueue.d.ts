export type RasterKind = "fill" | "sharpen" | "prefetch";
export type RasterTurn = {ready:Promise<void>;preempted:boolean;claim:()=>boolean;release:()=>void;continue:(resume:()=>void)=>void};
export function createPageRasterQueue(options?: {
  isVisible?:(index:number)=>boolean; focusIndex?:()=>number; isHeld?:(kind:RasterKind)=>boolean;
  schedule?:(callback:()=>void)=>unknown;
}): {request:(index:number,options?:{kind?:RasterKind;onPreempt?:()=>void})=>RasterTurn;pump:()=>void};
