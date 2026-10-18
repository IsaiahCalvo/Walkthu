import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
const base=new URL("../apps/web/src/components/viewer/survey/",import.meta.url);

test("shared Survey kernels match their recorded source snapshots without requiring the sibling repository",async()=>{
  const manifest=JSON.parse(await readFile(new URL("source-manifest.json",base),"utf8"));
  assert.ok(manifest.entries.length>=19);
  assert.equal(new Set(manifest.entries.map(entry=>entry.target)).size,manifest.entries.length);
  for(const entry of manifest.entries){
    const content=await readFile(new URL(entry.target,base));
    assert.equal(createHash("sha256").update(content).digest("hex"),entry.targetSha256,`Survey snapshot drift: ${entry.target}; refresh and review the source manifest`);
  }
});
