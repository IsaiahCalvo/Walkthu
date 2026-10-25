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

import {plannedSelectedRanks,type PageMark} from './page-mark-stack';
it.each(['front','back','forward','backward'] as const)('persists a strict %s permutation after tied duplicate ranks reload',direction=>{
 const rows=[{key:'a',rank:0},{key:'b',rank:0},{key:'c',rank:1024}] as PageMark[];const selected=new Set([direction==='back'||direction==='backward'?'c':'a']);
 const ranks=plannedSelectedRanks(rows,selected,direction);const saved=rows.map(row=>({...row,rank:ranks.get(row.key)??row.rank})).sort((a,b)=>a.rank-b.rank||a.key.localeCompare(b.key));
 expect(saved.map(row=>row.key)).toEqual(planPageMarkReorder(rows,selected,direction).map(row=>row.key));expect(new Set(saved.map(row=>row.rank)).size).toBe(3);
});
it('expands a rebalance window when adjacent fractional ranks have no representable space',()=>{
 const unit=2**-33,rows=[{key:'a',rank:1e6-unit},...['b','c','d','e','f'].map(key=>({key,rank:1e6})),{key:'g',rank:1e6+unit},{key:'h',rank:2e6},{key:'i',rank:3e6}] as PageMark[];const ranks=plannedSelectedRanks(rows,new Set(['i']),'front');const saved=rows.map(row=>ranks.get(row.key)??row.rank);expect(new Set(saved).size).toBe(rows.length);expect(saved.every((rank,index)=>!index||rank>saved[index-1]!)).toBe(true);
});
