import { computeSideOverlayInsets } from "./survey/utils/viewerSideOverlay";
import {clampTransform,type ViewerTransform} from "./viewer-transform";
export function viewerSideInsets(viewport:HTMLElement) {
  const root=viewport.closest('[data-testid="walkthrough-viewer"]');
  const rects=root ? Array.from(root.querySelectorAll<HTMLElement>('[data-testid="floor-rail"], [data-testid="global-workspace-panel"]')).map(node=>node.getBoundingClientRect()) : [];
  return computeSideOverlayInsets(viewport.getBoundingClientRect(),rects);
}
export function viewerTopInset(viewport:HTMLElement){
 const root=viewport.closest('[data-testid="walkthrough-viewer"]');
 const row=root?.querySelector<HTMLElement>('[data-testid="viewer-tool-subrow-slot"]');
 return row?Math.min(viewport.clientHeight-80,Math.max(0,row.getBoundingClientRect().bottom-viewport.getBoundingClientRect().top)):0;
}
export function clampViewerTransform(transform:ViewerTransform,viewport:HTMLElement,natural:{w:number;h:number}) {
  const room=viewerSideInsets(viewport);
  const next=clampTransform({...transform,tx:transform.tx-room.left},Math.max(80,viewport.clientWidth-room.left-room.right),viewport.clientHeight,natural.w,natural.h);
  return {...next,tx:next.tx+room.left};
}
