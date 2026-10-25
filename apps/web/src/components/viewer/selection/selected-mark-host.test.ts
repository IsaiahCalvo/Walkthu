import {describe,it,expect} from "vitest";
import {selectionUnion, selectionCapabilities} from "./selected-mark-host";
describe("selected mark host",()=>{
 it("uses native and imported members in one union frame",()=>{
  expect(selectionUnion([{left:10,top:20,width:30,height:40},{left:80,top:5,width:20,height:10}])).toEqual({left:10,top:5,width:90,height:55});
 });
 it("does not partially edit locked or pending groups",()=>{
  expect(selectionCapabilities([{locked:false,pending:false},{locked:true,pending:false}]).mutate).toBe(false);
  expect(selectionCapabilities([{locked:false,pending:true}]).mutate).toBe(false);
 });
});
