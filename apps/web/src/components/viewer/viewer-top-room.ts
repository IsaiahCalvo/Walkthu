// Source: viewerTopOverlay.js resolveTopRoom / compensateScrollTopForRoom /
// resolveVerticalPlacement. The host stores padTop - scrollTop in camera.ty.
const finite = (value:number) => Number.isFinite(Number(value)) ? Number(value) : 0;
export function resolveTopRoom({room=0,inset=0,scrollTop=0}={}) {
 const current=Math.max(0,finite(room)),target=Math.max(0,finite(inset));
 if(target>=current)return target;
 return current-Math.min(current-target,Math.max(0,finite(scrollTop)));
}
export function compensateScrollTopForRoom(scrollTop:number,previousRoom:number,nextRoom:number) {
 return Math.max(0,finite(scrollTop)+finite(nextRoom)-finite(previousRoom));
}
export function resolveVerticalPlacement({containerHeight=0,rawTotalHeight=0,topRoom=0}={}) {
 const raw=Math.max(0,finite(rawTotalHeight)),centerPad=Math.max(0,(finite(containerHeight)-raw)/2),room=Math.max(0,finite(topRoom));
 return {centerPad,padTop:centerPad+room,contentHeight:room>0?raw+centerPad:raw};
}
const rooms=new WeakMap<HTMLElement,number>();
export function initializeViewerTopRoom(viewport:HTMLElement,inset:number,contentHeight:number,ty:number) {
 const {centerPad}=resolveVerticalPlacement({containerHeight:viewport.clientHeight,rawTotalHeight:contentHeight});
 // A saved camera can still occupy retained room after its strip has closed.
 rooms.set(viewport,Math.max(rooms.get(viewport)??0,inset,ty-centerPad));
}
export function viewerTopRoom(viewport:HTMLElement,inset:number,contentHeight:number,ty:number,commit=true) {
 const previous=rooms.get(viewport)??inset;
 const before=resolveVerticalPlacement({containerHeight:viewport.clientHeight,rawTotalHeight:contentHeight,topRoom:previous});
 const scrollTop=Math.max(0,before.padTop-ty);
 const room=resolveTopRoom({room:previous,inset,scrollTop});
 // Bounds checks may inspect a proposed camera before it is applied.
 if(commit)rooms.set(viewport,room);
 const placement=resolveVerticalPlacement({containerHeight:viewport.clientHeight,rawTotalHeight:contentHeight,topRoom:room});
 return {...placement,room,scrollTop:compensateScrollTopForRoom(scrollTop,previous,room),scrollHeight:placement.padTop+placement.contentHeight};
}
