import {describe,it,expect} from "vitest";
import {strokeHitPaths} from "./stroke-hit-paths";
import type {AnnotationStroke} from "@/app/actions/annotation-actions";
const points=[{xPct:.1,yPct:.1},{xPct:.2,yPct:.2}];
const stroke:AnnotationStroke={points,widthPx:2,color:"#111111",opacity:1};
describe("retained SVG selection paths",()=>{
 it("keeps long ink and disjoint erased pieces in one hit path without connecting the gap",()=>{
  const first=Array.from({length:1000},(_,i)=>({xPct:i/2000,yPct:.1}));
  const second=[{xPct:.7,yPct:.7},{xPct:.8,yPct:.8}];
  const regions=strokeHitPaths({...stroke,points:first,geometry:{type:"centerline",segments:[first,second]}},100,100);
  expect(regions).toHaveLength(1);
  expect(regions[0]?.path.match(/M/g)).toHaveLength(2);
  expect(regions[0]?.fill).toBe(false);
 });
 it("preserves erased holes and separates callout box hit testing from its leader",()=>{
  const ring=[{xPct:0,yPct:0},{xPct:1,yPct:0},{xPct:1,yPct:1},{xPct:0,yPct:1}];
  const outline=strokeHitPaths({...stroke,points:ring,geometry:{type:"outline",polygons:[[ring,[{xPct:.2,yPct:.2},{xPct:.4,yPct:.2},{xPct:.4,yPct:.4},{xPct:.2,yPct:.4}]]]}},100,100);
  expect(outline).toHaveLength(1);expect(outline[0]?.fill).toBe(true);expect(outline[0]?.path.match(/M/g)).toHaveLength(2);
  const callout=strokeHitPaths({...stroke,points:ring,text:{kind:"callout",value:"Wall",fontSizePx:14},geometry:{type:"centerline",segments:[ring,points]}},100,100);
  expect(callout.map(region=>region.fill)).toEqual([true,false]);
 });
});
