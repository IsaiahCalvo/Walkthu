import { createPageRasterQueue } from "./survey/utils/pageRasterQueue";
import { WALKTHROUGH_VIEWER_INTERACTION_EVENT } from "@/lib/walkthrough-events";

const pages = new Map<number, HTMLElement>();
let nextPage = 0;
let movingUntil = 0;
let wake: ReturnType<typeof setTimeout> | undefined;
let listening = false;
function visible(index:number) {
  const node=pages.get(index);
  if(!node || !node.isConnected || node.getClientRects().length===0)return false;
  const box=node.getBoundingClientRect();
  const root=node.closest('[data-testid="viewer-viewport"]')?.getBoundingClientRect();
  return root ? box.bottom>root.top && box.top<root.bottom && box.right>root.left && box.left<root.right : true;
}
const queue=createPageRasterQueue({
  isVisible:visible,
  focusIndex:()=>Array.from(pages.keys()).find(visible) ?? 0,
  isHeld:(kind:string)=>kind!=="fill" && performance.now()<movingUntil,
});
function moved() {
  movingUntil=performance.now()+140;
  if(wake)clearTimeout(wake);
  wake=setTimeout(()=>queue.pump(),150);
}
export function createSurveyPageRenderTurn() {
  const index=++nextPage;
  return {
    attachPage:(node:HTMLDivElement|null)=>{
      if(node)pages.set(index,node); else pages.delete(index);
      if(pages.size && !listening) {window.addEventListener(WALKTHROUGH_VIEWER_INTERACTION_EVENT,moved);listening=true;}
      if(!pages.size && listening) {window.removeEventListener(WALKTHROUGH_VIEWER_INTERACTION_EVENT,moved);listening=false;if(wake)clearTimeout(wake);}
      queue.pump();
    },
    queue:{request:(_page:number,options:Parameters<typeof queue.request>[1])=>queue.request(index,options)},
  };
}
