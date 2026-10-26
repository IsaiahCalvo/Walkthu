export function buildSearchSnippet(text:string,start:number,end:number,radius?:number):{snippet:string;matchIndex:number;matchLength:number};

export const SEARCH_READABLE_TEXT_PX: number;
export const SEARCH_READABLE_TEXT_PX_PHONE: number;
export function resolveReadableSearchScale(input: {currentScale: number;lineHeight: number;matchWidth: number;visibleWidth: number;targetTextPx?: number;maxScale?: number}): number;
export function resolveViewerOcclusionInsets(containerRect: Pick<DOMRect, "left"|"top"|"right"|"bottom">, occluderRects?: Array<Pick<DOMRect, "left"|"top"|"right"|"bottom">>): {left:number;right:number;top:number;bottom:number};
