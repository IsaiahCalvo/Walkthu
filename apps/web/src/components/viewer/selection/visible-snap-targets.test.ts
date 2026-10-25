// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from 'vitest';
import {visiblePageArea,visibleSnapTargets} from './visible-snap-targets';
import {snappedSelectionMove} from './selection-move-snapping';
const target={left:100,top:700,width:20,height:20};
afterEach(()=>vi.restoreAllMocks());
describe('Survey visible group snap targets',()=>{
 it('ignores an offscreen mark even when its x edge is within snap range',()=>{
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  Object.defineProperty(svg,'clientWidth',{value:1000});Object.defineProperty(svg,'clientHeight',{value:1000});
  vi.spyOn(svg,'getBoundingClientRect').mockReturnValue({left:0,top:0,right:2000,bottom:2000,width:2000,height:2000,x:0,y:0,toJSON:()=>({})});
  const visible=visiblePageArea(svg)!;expect(visible.height).toBeLessThan(700);
  const options={boxes:[{left:10,top:20,width:50,height:20}],dx:35,dy:0,width:1000,height:1000,inverseScale:.5,event:{}};
  const offscreen={...target,left:97};
  expect(snappedSelectionMove({...options,targets:[offscreen]}).dx).toBe(37);
  expect(snappedSelectionMove({...options,targets:visibleSnapTargets(svg,[offscreen])}).dx).toBe(35);
  const onscreen={...offscreen,top:100};
  expect(snappedSelectionMove({...options,targets:visibleSnapTargets(svg,[offscreen,onscreen])}).dx).toBe(37);
 });
 it('keeps a partly visible target and does not invent a filter for a detached page',()=>{
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  expect(visibleSnapTargets(svg,[target])).toEqual([target]);
  Object.defineProperty(svg,'clientWidth',{value:1000});Object.defineProperty(svg,'clientHeight',{value:1000});
  vi.spyOn(svg,'getBoundingClientRect').mockReturnValue({left:-500,top:0,right:1500,bottom:2000,width:2000,height:2000,x:-500,y:0,toJSON:()=>({})});
  const touching={left:245,top:20,width:20,height:20};
  expect(visibleSnapTargets(svg,[target,touching])).toEqual([touching]);
 });
});
