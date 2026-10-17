export const DESKTOP_RIGHT_RAIL_WIDTH:number;
export type Bounds={left:number;top:number;right:number;bottom:number;width:number;height:number};
export function getPageViewportBounds(page:Pick<DOMRect,"left"|"top"|"right"|"bottom">|null,width:number,height:number,rightInset?:number):Bounds;
export function clampFloatingMenuPosition(input:{x:number;y:number;width:number;height:number;bounds:Bounds;margin?:number}):{left:number;top:number};
