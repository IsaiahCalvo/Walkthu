import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source=await readFile(new URL("../src/table-navigation.ts",import.meta.url),"utf8");
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {tableTabTarget}=await import(`data:text/javascript;base64,${Buffer.from(output).toString("base64")}`);

test("Tab moves horizontally through native model coordinates",()=>{
  assert.deepEqual(tableTabTarget(3,3,0,0,false),{kind:"cell",row:0,column:1});
  assert.deepEqual(tableTabTarget(3,3,0,2,false),{kind:"cell",row:1,column:0});
});
test("ShiftTab moves backward across row boundaries",()=>{
  assert.deepEqual(tableTabTarget(3,3,1,0,true),{kind:"cell",row:0,column:2});
  assert.deepEqual(tableTabTarget(3,3,2,2,true),{kind:"cell",row:2,column:1});
});
test("first-cell ShiftTab releases backward focus navigation",()=>assert.deepEqual(tableTabTarget(3,3,0,0,true),{kind:"leave"}));
test("last-cell Tab appends a native row including one-cell tables",()=>{
  assert.deepEqual(tableTabTarget(3,3,2,2,false),{kind:"append-row",row:3,column:0});
  assert.deepEqual(tableTabTarget(1,1,0,0,false),{kind:"append-row",row:1,column:0});
});
test("row append respects both native size limits",()=>{
  assert.deepEqual(tableTabTarget(1000,1,999,0,false),{kind:"leave"});
  assert.deepEqual(tableTabTarget(100,1000,99,999,false),{kind:"leave"});
});
test("stale or malformed coordinates never choose a cell",()=>{
  for(const args of [[0,3,0,0,false],[3,0,0,0,false],[3,3,-1,0,false],[3,3,0,3,false],[3,3,.5,0,false],[1001,1,0,0,false],[3,NaN,0,0,false]])assert.deepEqual(tableTabTarget(...args),{kind:"invalid"});
});
