// @vitest-environment jsdom
import {afterEach,expect,it} from 'vitest';
import {clampViewerTransform,viewerTopInset} from './viewer-side-room';
afterEach(()=>document.body.replaceChildren());
function viewport(){
 const root=document.createElement('div');root.dataset.testid='walkthrough-viewer';
 root.innerHTML='<div class="survey-toolbar-main" style="height:36px;border-bottom:1px solid"></div><div data-testid="viewer-tool-subrow-slot"></div><div data-testid="viewer-viewport"></div>';
 document.body.append(root);const view=root.lastElementChild as HTMLElement,row=root.children[1] as HTMLElement;let inset=0;
 Object.defineProperties(view,{clientWidth:{value:600},clientHeight:{value:800}});
 view.getBoundingClientRect=()=>({top:70,bottom:870,left:0,right:600,width:600,height:800}) as DOMRect;
 row.getBoundingClientRect=()=>({top:70,bottom:70+inset,left:0,right:600,width:600,height:inset}) as DOMRect;
 return {view,setInset:(value:number)=>{inset=value;}};
}
it('reserves the Source format-row height plus border before any row opens',()=>{
 const {view}=viewport();expect(viewerTopInset(view)).toBe(37);
 expect(clampViewerTransform({tx:0,ty:100,scale:1},view,{w:600,h:1200}).ty).toBe(37);
});
it('keeps displayed camera while strips grow/shrink and permits panning clear of all rows',()=>{
 const {view,setInset}=viewport(),natural={w:600,h:1200},camera={tx:0,ty:37,scale:1};
 expect(clampViewerTransform(camera,view,natural)).toEqual(camera);
 setInset(84);viewerTopRoom(view,84,1200,37);expect(clampViewerTransform(camera,view,natural)).toEqual(camera);
 expect(clampViewerTransform({...camera,ty:100},view,natural).ty).toBe(84);
 setInset(0);expect(clampViewerTransform({...camera,ty:84},view,natural).ty).toBe(84);
 expect(clampViewerTransform({...camera,ty:37},view,natural).ty).toBe(37);viewerTopRoom(view,37,1200,37);
 expect(clampViewerTransform({...camera,ty:100},view,natural).ty).toBe(37);
});
it('centres a short document in the full viewer then adds reserve and bounded scroll room',()=>{
 const {view}=viewport();expect(clampViewerTransform({tx:0,ty:999,scale:1},view,{w:600,h:600}).ty).toBe(137);
 expect(clampViewerTransform({tx:0,ty:-999,scale:1},view,{w:600,h:600}).ty).toBe(100);
});

import {createViewerScrollSurface} from './use-viewer-scroll-surface';
it('maps the shuttle to Source scroll coordinates without changing the displayed camera as strips close',()=>{
 const {view,setInset}=viewport(),transformRef={current:{tx:0,ty:37,scale:1}};
 const surface=createViewerScrollSurface({viewportRef:{current:view},transformRef,layerNaturalRef:{current:{w:600,h:1200}},applyLiveTransform:next=>{transformRef.current=next;},notifyViewerInteraction:()=>{}});
 expect(surface.scrollTop).toBe(0);setInset(84);expect(surface.scrollTop).toBe(47);expect(transformRef.current.ty).toBe(37);
 surface.scrollTop=0;expect(transformRef.current.ty).toBe(84);setInset(0);expect(surface.scrollTop).toBe(0);expect(transformRef.current.ty).toBe(84);
 surface.scrollTop=47;expect(transformRef.current.ty).toBe(37);expect(surface.scrollTop).toBe(0);expect(surface.scrollHeight).toBe(1237);
});

import {initializeViewerTopRoom,viewerTopRoom} from './viewer-top-room';
it('recovers retained room from a saved camera without moving it on the first pan',()=>{
 const {view}=viewport(),camera={tx:0,ty:84,scale:1};initializeViewerTopRoom(view,viewerTopInset(view),1200,camera.ty);
 expect(clampViewerTransform(camera,view,{w:600,h:1200})).toEqual(camera);
 expect(clampViewerTransform({...camera,ty:74},view,{w:600,h:1200}).ty).toBe(74);
});

it('does not consume reserved room when checking a proposed pan before the live camera moves',()=>{
 const {view,setInset}=viewport();setInset(84);viewerTopRoom(view,84,1200,84);setInset(0);
 expect(clampViewerTransform({tx:0,ty:82,scale:1},view,{w:600,h:1200}).ty).toBe(82);
 expect(viewerTopRoom(view,37,1200,84).padTop).toBe(84);
});

it('leaves the camera alone before page height is available',()=>{
 const {view}=viewport(),camera={tx:20,ty:84,scale:.75};expect(clampViewerTransform(camera,view,{w:600,h:0})).toEqual(camera);
});
