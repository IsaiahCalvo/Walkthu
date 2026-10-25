// @vitest-environment jsdom
import {act,cleanup,renderHook} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {useViewerZoomControls} from './use-viewer-zoom-controls';
afterEach(()=>{cleanup();document.body.replaceChildren();vi.unstubAllGlobals();});
it('keeps fit camera steady as rows change and yields all zoom/fit writes to a held restore or hidden viewer',()=>{
 const observers:Array<()=>void>=[];
 vi.stubGlobal('ResizeObserver',class{constructor(callback:()=>void){observers.push(callback);}observe(){}disconnect(){}});
 const root=document.createElement('div');root.dataset.testid='walkthrough-viewer';root.innerHTML='<div class="survey-toolbar-main" style="height:36px;border-bottom:1px solid"></div><div data-testid="viewer-tool-subrow-slot"></div><div data-testid="viewer-viewport"><div data-page-key="p"></div></div>';document.body.append(root);
 const viewport=root.lastElementChild as HTMLDivElement,row=root.children[1] as HTMLElement,page=viewport.firstElementChild as HTMLElement;
 let width=600,inset=0;Object.defineProperties(viewport,{clientWidth:{get:()=>width},clientHeight:{value:800}});
 viewport.getBoundingClientRect=()=>({left:0,right:width,top:70,bottom:870,width,height:800}) as DOMRect;
 row.getBoundingClientRect=()=>({left:0,right:width,top:70,bottom:70+inset,width,height:inset}) as DOMRect;
 page.getBoundingClientRect=()=>({left:0,top:107,right:600,bottom:907,width:600,height:800}) as DOMRect;
 const transformRef={current:{tx:0,ty:37,scale:1}},held={current:false},apply=vi.fn();
 const {result,rerender}=renderHook(({active})=>useViewerZoomControls({viewportRef:{current:viewport},transformRef,layerNaturalRef:{current:{w:600,h:1600}},zoomPerfRef:{current:{lastAt:0,lastScale:1}},applyLiveTransform:apply,setZoomMode:vi.fn(),notifyViewerInteraction:vi.fn(),activePageKey:'p',zoomMode:'fit-page',isActive:active,cameraHeldRef:held}),{initialProps:{active:true}});
 act(()=>{inset=84;observers.forEach(callback=>callback());});expect(apply).not.toHaveBeenCalled();
 act(()=>{inset=0;observers.forEach(callback=>callback());});expect(apply).not.toHaveBeenCalled();
 held.current=true;act(()=>{width=700;observers.forEach(callback=>callback());result.current.onZoomIn();result.current.onFitPage();});expect(apply).not.toHaveBeenCalled();
 held.current=false;rerender({active:false});act(()=>{observers.forEach(callback=>callback());result.current.onZoomIn();});expect(apply).not.toHaveBeenCalled();
 rerender({active:true});act(()=>result.current.onFitPage());expect(apply).toHaveBeenCalledOnce();expect(apply.mock.calls[0]![0].ty).toBeGreaterThanOrEqual(37);
});
