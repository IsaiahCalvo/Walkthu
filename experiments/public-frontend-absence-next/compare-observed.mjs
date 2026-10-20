// SPDX-License-Identifier: MIT
// No estimator: complete old/new journal parity plus count-only diagnostic joins.
import {readFileSync,writeFileSync,createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const plan=JSON.parse(readFileSync(process.env.WALKTHU_FRONTEND_PLAN,'utf8')),out=process.env.WALKTHU_FRONTEND_OUTPUT;
const runtime=JSON.parse(readFileSync(plan.runtimeInputPlan,'utf8'));
async function* lines(path){const reader=createInterface({input:createReadStream(path),crlfDelay:Infinity});try{for await(const line of reader)yield line;}finally{reader.close();}}
const diagnostic=lines(out+'/frontend-observer.jsonl')[Symbol.asyncIterator]();
const frontendReasons={},adapterReasons={},resetReasons={};let parity=0,joined=0,inferred216=null,seeded217=null;
for(const c of runtime.cases){
 const baseline=lines(plan.baselineDirectory+'/'+c.name+'.jsonl')[Symbol.asyncIterator]();let count=0;
 for await(const line of lines(out+'/'+c.name+'.jsonl')){
  const old=await baseline.next();assert.equal(old.done,false);assert.equal(line,old.value,'full original journal row must remain byte-exact');
  assert.deepEqual(JSON.parse(line),JSON.parse(old.value));parity++;
  const next=await diagnostic.next();assert.equal(next.done,false);const d=JSON.parse(next.value);
  assert.equal(d.case,c.name);assert.equal(d.readIndex,count);joined++;
  frontendReasons[d.frontend.reason]=(frontendReasons[d.frontend.reason]??0)+1;
  adapterReasons[d.adapter.reason]=(adapterReasons[d.adapter.reason]??0)+1;
  for(const r of d.adapter.continuityResetReasons)resetReasons[r]=(resetReasons[r]??0)+1;
  if(c.name==='nominal'&&count===216)inferred216=d.frontend.reason==='insufficient-consistent-tracks';
  if(c.name==='nominal'&&count===217)seeded217=d.frontend.state==='seeded'&&d.adapter.state==='seeded';
  count++;
 }
 assert.equal(count,c.count);assert.equal((await baseline.next()).done,true);
}
assert.equal((await diagnostic.next()).done,true);assert.equal(parity,905);assert.equal(joined,905);
const summary=JSON.parse(readFileSync(out+'/summary.json','utf8'));
assert.equal(summary.causalPrefix,true);assert.equal(summary.transactions,905);
const prefix=summary.cases.find(c=>c.name==='prefix'),nominal=summary.cases.find(c=>c.name==='nominal');
assert.equal(prefix.transactions,301);assert.deepEqual(nominal.normalizedRowsSha256.slice(0,301),prefix.normalizedRowsSha256);
for(const c of summary.cases.filter(c=>['empty','frozen'].includes(c.name)))assert.equal(c.poses,0);
const result={schema:'walkthu-public-frontend-observer-parity-and-aggregate/v1',parityTransactions:parity,diagnosticsJoined:joined,
 freshPrefix:301,frontendReasonCounts:frontendReasons,adapterReasonCounts:adapterReasons,resetReasonCounts:resetReasons,
 sourceInference216DirectlyConfirmed:inferred216,following217DirectlySeeded:seeded217,
 diagnosticSha256:createHash('sha256').update(readFileSync(out+'/frontend-observer.jsonl')).digest('hex'),
 rawQualityTimesIdsCoordinatesPixelsPosesExported:false,numericalChanges:false,physicalCause:'unknown'};
writeFileSync(out+'/safe-aggregate.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({fullOriginalRowsExact:parity,freshPrefix:301,diagnosticsJoined:joined,inference216Confirmed:inferred216}));
