import {resolveViewerOcclusionInsets} from "./survey/utils/searchMatchNavigation";
import {viewerTopRoom} from "./viewer-top-room";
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
 const main=root?.querySelector<HTMLElement>('.survey-toolbar-main');
 // AppShell's always-present reserve: chrome-bar-h + its one-pixel rule.
 const style=main?getComputedStyle(main):null;
 const reserve=style?(parseFloat(style.height)||0)+(parseFloat(style.borderBottomWidth)||0):0;
 return Math.max(0,Math.min(viewport.clientHeight-80,Math.max(reserve,row?row.getBoundingClientRect().bottom-viewport.getBoundingClientRect().top:0)));
}
export function clampViewerTransform(transform:ViewerTransform,viewport:HTMLElement,natural:{w:number;h:number}) {
  const room=viewerSideInsets(viewport);
  const next=clampTransform({...transform,tx:transform.tx-room.left},Math.max(80,viewport.clientWidth-room.left-room.right),viewport.clientHeight,natural.w,natural.h);
  if(natural.h<=0||viewport.clientHeight<=0)return {...next,tx:next.tx+room.left};
 const top=viewerTopRoom(viewport,viewerTopInset(viewport),natural.h*transform.scale,transform.ty,false);
 const maxScroll=Math.max(0,top.scrollHeight-viewport.clientHeight);
 return {...next,tx:next.tx+room.left,ty:Math.min(top.padTop,Math.max(top.padTop-maxScroll,transform.ty))};
}

export function viewerSearchInsets(viewport: HTMLElement) {
  const root = viewport.closest('[data-testid="walkthrough-viewer"]');
  const rects = root ? Array.from(root.querySelectorAll<HTMLElement>('[data-testid="floor-rail"], [data-testid="global-workspace-panel"]')).map(node => node.getBoundingClientRect()) : [];
  return resolveViewerOcclusionInsets(viewport.getBoundingClientRect(), rects);
}
