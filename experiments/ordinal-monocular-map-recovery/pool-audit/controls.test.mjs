import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {summarizeDistinctLandmarkSupport as pool} from './pool-support.mjs';
const pairs=(start,n)=>Array.from({length:n},(_,i)=>({leftId:start+i,rightId:1000+start+i}));
test('duplicate views do not inflate distinct landmark support',()=>{
 const a=pairs(0,16),d=pool([a,a]);assert.equal(d.deduplicatedNonconflictingLandmarks,16);
 assert.equal(d.complementarySupport,false);assert.equal(d.reachesUnchanged24Gate,false);
});
test('genuinely complementary distinct identities are measured without attempting a pose',()=>{
 const d=pool([pairs(0,16),pairs(8,16)]);assert.equal(d.deduplicatedNonconflictingLandmarks,24);
 assert.equal(d.complementarySupportAtUnchanged24Gate,true);assert.equal(d.pooledPoseAttempted,false);assert.equal(d.geometryQualified,false);
});
test('conflicting old/current identities exclude all ambiguous correspondences',()=>{
 const d=pool([[{leftId:1,rightId:101},{leftId:2,rightId:102}],[{leftId:1,rightId:102}]]);
 assert.equal(d.conflictingOldLandmarks,1);assert.equal(d.conflictingCurrentIds,1);assert.equal(d.deduplicatedNonconflictingLandmarks,0);
});
test('view and candidate ordering cannot change measured support',()=>{
 const a=pairs(0,16),b=pairs(8,16),x=pool([a,b]),y=pool([b.toReversed(),a.toReversed()]);assert.deepEqual(x,y);
});
test('all copied bodies exactly reverse to actual diagnostic source; helper contains no geometry',()=>{
 const dir=new URL('./',import.meta.url),d=JSON.parse(readFileSync(new URL('derivation.json',dir)));const h=b=>createHash('sha256').update(b).digest('hex');
 for(const e of d.entries){let t=readFileSync(new URL(e.path,dir),'utf8');assert.equal(h(t),e.derived_sha256);
  for(const x of [...e.edits].reverse())t=t.replaceAll(x.after,x.before);assert.equal(h(t),e.original_sha256);
  assert.equal(t,readFileSync(new URL('../diagnostics/'+e.path,dir),'utf8'));}
 assert.equal(d.pooledPoseImplemented,false);assert.equal(d.thresholdChanges,false);
});
