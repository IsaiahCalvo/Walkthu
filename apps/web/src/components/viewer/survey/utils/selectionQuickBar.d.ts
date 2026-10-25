type Rect={left:number;top:number;right:number;bottom:number};
export function computeSelectionQuickBarPosition(args:{selectionRect:Rect;keepOut?:Rect[];preferBelow?:boolean;bounds:Rect;barWidth:number;barHeight:number}):{left:number;top:number;side:string}|null;
export const QUICK_BAR_WIDTHS:readonly number[];

export function selectionKeepOut(args:{handles:{rect:Rect;centre:{x:number;y:number}|null;pill?:boolean}[]}):{preferBelow:boolean;keepOut:Rect[]};
