import {describe,it,expect} from "vitest";
import {resolveLassoSelection} from "./lasso-selection";
import type {MarqueeSelectable} from "./marquee-selection";
const box=(left:number,top:number,right:number,bottom:number)=>[{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}];
const node:MarqueeSelectable={id:"node",bounds:{left:20,top:20,right:40,bottom:40}};
describe("Survey lasso host geometry",()=>{
 it("distinguishes enclosing, crossing and fence selection",()=>{
  expect(resolveLassoSelection([node],box(10,10,50,50),"window")).toEqual(["node"]);
  expect(resolveLassoSelection([node],box(30,30,50,50),"window")).toEqual([]);
  expect(resolveLassoSelection([node],box(30,30,50,50),"crossing")).toEqual(["node"]);
  expect(resolveLassoSelection([node],[{x:10,y:30},{x:50,y:30}],"fence")).toEqual(["node"]);
  expect(resolveLassoSelection([node],box(25,25,30,30),"fence")).toEqual([]);
  expect(resolveLassoSelection([node],box(25,25,30,30),"crossing")).toEqual(["node"]);
 });
 it("tests painted bent ink instead of the empty area inside its bounding box",()=>{
  const ink:MarqueeSelectable={id:"ink",bounds:{left:9,top:9,right:91,bottom:91},geometry:{kind:"polyline",points:[{x:10,y:10},{x:10,y:90},{x:90,y:90}],strokeWidth:2}};
  expect(resolveLassoSelection([ink],box(40,40,50,50),"crossing")).toEqual([]);
  expect(resolveLassoSelection([ink],box(9.5,40,12,50),"crossing")).toEqual(["ink"]);
  expect(resolveLassoSelection([ink],box(9.5,9.5,90.5,90.5),"window")).toEqual([]);
  expect(resolveLassoSelection([ink],box(8,8,92,92),"window")).toEqual(["ink"]);
 });
 it("extracts the enclosed loop when a freehand lasso crosses back over its starting tail",()=>{
  const selfCrossingLoop=[{x:5,y:15},{x:60,y:15},{x:60,y:60},{x:15,y:60},{x:15,y:5}];
  expect(resolveLassoSelection([node],selfCrossingLoop,"window")).toEqual(["node"]);
  expect(resolveLassoSelection([node],selfCrossingLoop,"crossing")).toEqual(["node"]);
 });
});
