import { clamp, MIN_SCALE, MAX_SCALE, type ViewerTransform } from "./viewer-transform";
import type { FitMode } from "./zoom-controls-model";

export type ViewerPageBox = { key: string; left: number; top: number; width: number; height: number };

export function measureViewerPages(viewport: HTMLElement, transform: ViewerTransform): ViewerPageBox[] {
  const view = viewport.getBoundingClientRect();
  return Array.from(viewport.querySelectorAll<HTMLElement>("[data-page-key]")).flatMap(page => {
    const rect = page.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return [];
    return [{
      key: page.dataset.pageKey!,
      left: (rect.left - view.left - transform.tx) / transform.scale,
      top: (rect.top - view.top - transform.ty) / transform.scale,
      width: rect.width / transform.scale,
      height: rect.height / transform.scale,
    }];
  });
}

export function fitPageTransform(mode: FitMode, page: ViewerPageBox, width: number, height: number, insets: {left:number;right:number} = {left:0,right:0}): ViewerTransform {
  const bandWidth = Math.max(80,width-insets.left-insets.right);
  const sx = Math.max(1, bandWidth - 40) / page.width;
  const sy = Math.max(1, height - 32) / page.height;
  const scale = clamp(mode === "fit-width" ? sx : mode === "fit-height" ? sy : Math.min(sx, sy), MIN_SCALE, MAX_SCALE);
  return {
    scale,
    tx: insets.left + (bandWidth - page.width * scale) / 2 - page.left * scale,
    ty: (height - page.height * scale) / 2 - page.top * scale,
  };
}
