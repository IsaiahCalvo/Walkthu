// @vitest-environment jsdom
import {describe,it,expect} from "vitest";
import {clampPublicNavigation} from "./viewer-navigation-frame";

function viewportFixture(width:number, left=260) {
 const root=document.createElement('div');root.dataset.testid='walkthrough-viewer';
 const viewport=document.createElement('div');root.append(viewport);
 Object.defineProperties(viewport,{clientWidth:{value:width},clientHeight:{value:730}});
 viewport.getBoundingClientRect=()=>({left:48,right:48+width,top:70,bottom:800,width,height:730}) as DOMRect;
 const rail=document.createElement('div');rail.dataset.testid='floor-rail';root.append(rail);
 rail.getBoundingClientRect=()=>({left:0,right:48+left,top:70,bottom:800}) as DOMRect;
 for(const [key,x,y,w,h] of [[0,16,24,816,1056],[1,-392,1101.333,1632,816]]){
  const p=document.createElement('div');p.dataset.pageKey=String(key);viewport.append(p);
  p.getBoundingClientRect=()=>({left:48+x,top:70+y,width:w,height:h}) as DOMRect;
 }
 return viewport;
}

describe('Source public navigation bounds',()=>{
 it('retains the intended cross-line center in a mixed-size column with negative world coordinates',()=>{
  const viewport=viewportFixture(1184);
  const raw={tx:468,ty:150,scale:18/13/(4/3)};
  const next=clampPublicNavigation(raw,viewport,{tx:0,ty:0,scale:1});
  expect(next.tx).toBe(raw.tx);
  expect(next.ty+24*raw.scale).toBeCloseTo(16*4/3*raw.scale);
 });
 it('centers a fitted portrait beside the rail, with both wider-page ends available to scroll',()=>{
  const viewport=viewportFixture(504);
  const next=clampPublicNavigation({tx:382-424*.25,ty:100,scale:.25},viewport,{tx:0,ty:0,scale:1});
  expect(next.tx+424*.25).toBeCloseTo(382);
  expect(clampPublicNavigation({tx:10000,ty:0,scale:1},viewport,{tx:0,ty:0,scale:1}).tx).toBe(672);
  expect(clampPublicNavigation({tx:-10000,ty:0,scale:1},viewport,{tx:0,ty:0,scale:1}).tx).toBe(-756);
 });
});
