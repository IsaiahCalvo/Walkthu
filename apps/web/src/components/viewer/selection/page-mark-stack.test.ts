import {describe,it,expect} from "vitest";
import {planPageMarkReorder} from "./page-mark-stack";
describe("common saved mark stack",()=>{
 it("moves a mixed selection as one block and preserves internal order",()=>{
  const rows=[{key:"imported:a"},{key:"native:b"},{key:"imported:c"},{key:"native:d"}];
  expect(planPageMarkReorder(rows,new Set(["imported:a","native:b"]),"front").map(row=>row.key)).toEqual(["imported:c","native:d","imported:a","native:b"]);
 });
 it("steps each selected run past one unselected neighbour",()=>{
  const rows=[{key:"a"},{key:"b"},{key:"c"},{key:"d"}];
  expect(planPageMarkReorder(rows,new Set(["a","b"]),"forward").map(row=>row.key)).toEqual(["c","a","b","d"]);
 });
});
