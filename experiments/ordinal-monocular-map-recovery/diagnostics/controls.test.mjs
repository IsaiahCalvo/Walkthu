import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {matchBinaryDescriptors as oldMatch} from '../public-replay/backend/visual-descriptor-recovery/matcher.mjs';
import {matchBinaryDescriptors as match,setDescriptorIntervention,getLastDescriptorDiagnostics} from './backend/visual-descriptor-recovery/matcher.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const records=(count,offset=0)=>Array.from({length:count},(_,i)=>({id:i+offset,bytes:Array.from({length:32},(_,j)=>((i+1)*73+j*29+(i*j*13))&255)}));
test('telemetry namespace has an exact inverse to actual905 source bodies',()=>{
 const dir=new URL('./',import.meta.url),manifest=JSON.parse(readFileSync(new URL('derivation.json',dir)));
 for(const e of manifest.entries){let b=readFileSync(new URL(e.path,dir));assert.equal(hash(b),e.derived_sha256);
  let text=b.toString();if(e.append_bytes)text=text.slice(0,-e.append_bytes);
  for(const edit of [...e.edits].reverse())text=text.replaceAll(edit.after,edit.before);
  assert.equal(hash(Buffer.from(text)),e.original_sha256);
  assert.deepEqual(Buffer.from(text),readFileSync(new URL('../public-replay/'+e.path,dir)));
 }
});
test('ordinary match candidates remain identical with telemetry enabled',()=>{
 setDescriptorIntervention('none');
 for(const n of [0,1,2,24,38,80]){
  const a=records(n),b=records(n,1000);assert.deepEqual(match(a,b),oldMatch(a,b));
  const d=getLastDescriptorDiagnostics();assert.equal(d.leftCount,n);assert.equal(d.rightCount,n);
  assert.equal(d.qualifiedCandidates,oldMatch(a,b).candidates.length);
 }
});
test('distance, zero-second, strict ratio and mutual qualification counters describe actual gates',()=>{
 setDescriptorIntervention('none');const a=records(24),b=records(24,1000);match(a,b);
 let d=getLastDescriptorDiagnostics();assert.equal(d.qualifiedCandidates,24);assert.equal(d.forwardQualified,24);
 assert.equal(d.forward.firstDistances[0],24);assert.equal(d.enoughCandidatesForUnchangedPnP,true);
 const tied=[{id:0,bytes:Array(32).fill(0)},{id:1,bytes:Array(32).fill(0)}];
 match(tied,tied);d=getLastDescriptorDiagnostics();assert.equal(d.qualifiedCandidates,0);assert.equal(d.forward.reasons['second-distance-zero'],2);
 const far=[{id:0,bytes:Array(32).fill(255)},{id:1,bytes:Array(32).fill(127)}];
 match(tied,far);d=getLastDescriptorDiagnostics();assert.equal(d.forward.reasons['distance-above64'],2);
});
test('shuffle is an explicit descriptor-byte intervention and does not change IDs or points',()=>{
 const a=records(24),b=records(24,1000),before=structuredClone(b);setDescriptorIntervention('shuffle');
 const actual=match(a,b),expected=oldMatch(a,b.map((r,i)=>({id:r.id,bytes:b[(i+1)%b.length].bytes})));
 assert.deepEqual(actual,expected);assert.deepEqual(b,before);assert.equal(getLastDescriptorDiagnostics().intervention,'shuffle');
 setDescriptorIntervention('none');assert.deepEqual(match(a,b),oldMatch(a,b));
});
test('invalid arrays and forbidden intervention remain failed/unknown, never guessed counters',()=>{
 setDescriptorIntervention('none');assert.equal(match(null,[]).state,'invalid-input');assert.equal(getLastDescriptorDiagnostics().state,'invalid-input');
 assert.throws(()=>setDescriptorIntervention('permissive'));setDescriptorIntervention('none');
});
