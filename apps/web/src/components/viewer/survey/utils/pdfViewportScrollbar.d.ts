export type ViewportScrollbarAxis = { start: number; size: number; travel: number; maxScroll: number };
export function getViewportScrollbarAxis(options?: { viewportSize?: number; contentSize?: number; scrollOffset?: number; trackSize?: number; edgeInset?: number; minimumThumbSize?: number }): ViewportScrollbarAxis;
