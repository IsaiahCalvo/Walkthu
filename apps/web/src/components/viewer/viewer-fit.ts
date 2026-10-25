import {VIEWER_PAGE_GAP} from "./viewer-zoom-units";
import {computeFitScale} from "./survey/utils/pageNavigationMath";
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

export function fitPageTransform(mode: FitMode, page: ViewerPageBox, width: number, height: number, insets: {left:number;right:number;top?:number} = {left:0,right:0}, current?:ViewerTransform): ViewerTransform {
  const bandWidth = Math.max(80,width-insets.left-insets.right);
  const top=insets.top??0;
  const scale=clamp(computeFitScale({mode:mode==="fit-width"?"fitWidth":mode==="fit-height"?"fitHeight":"fitPage",pageW:page.width,pageH:page.height,viewportW:bandWidth,viewportH:Math.max(1,height-top),padX:20,gap:VIEWER_PAGE_GAP}),MIN_SCALE,MAX_SCALE);
  return {
    scale,
    tx: insets.left + (bandWidth - page.width * scale) / 2 - page.left * scale,
    ty: mode==="fit-width" && current ? top+(height-top)/2-(top+(height-top)/2-current.ty)*scale/current.scale : top + VIEWER_PAGE_GAP * scale - page.top * scale,
  };
}
