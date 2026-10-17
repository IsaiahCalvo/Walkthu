// SPDX-License-Identifier: MIT
// Prospective sealed-output bridge only; no estimator, GT or source policy change.
import fs from 'node:fs';import crypto from 'node:crypto';import assert from 'node:assert/strict';
import {decodeCase} from '../v2-post/snapshot/experiments/basalt-accepted-budget-policy/v2/config15-post/replay';
import {contextFromCreated} from '../v2-post/binding';
import {comparePrefix} from '../v2-post/raw-prefix.mjs';
import {carryFixed,carryReadiness} from './adapter';
import type {EventArm,CarryRecord} from './observer';
import type {Options} from './readiness';
type Pin={path:string;bytes:number;sha256:string};
const hash=(b:Buffer|string)=>crypto.createHash('sha256').update(b).digest('hex');
const read=(p:Pin)=>{const b=fs.readFileSync(p.path);assert.equal(b.length,p.bytes);assert.equal(hash(b),p.sha256);return b;};
async function main(){
 const [file,want,out]=process.argv.slice(2),body=fs.readFileSync(file);assert.equal(hash(body),want);const p=JSON.parse(body.toString());assert(!p.WasmExecution&&!p.GTRead&&!p.estimatorExecution);assert(!fs.existsSync(out));
 for(const x of [...p.pins,...p.dataPins])read(x);
 const old=JSON.parse(read(p.inheritedSourcePlan).toString()),witness=JSON.parse(read(old.witnesses).toString()),summary=JSON.parse(read(old.runtimeSummary).toString()),source=JSON.parse(read(old.originalSourcePlan).toString()),manifest=JSON.parse(read(old.manifest).toString());
 const results:Record<string,unknown>={},runs=new Map<string,CarryRecord[]>();let decodedRows=0,policySamples=0,carryQueries=0,engineRecordsPreserved=0,carryPrefixRecords=0,rawPrefixRecords=0;
 for(const spec of old.cases){
  const context=contextFromCreated(spec,witness,summary,source,manifest),profile=manifest.profiles.source20Hz,model={files:profile.files,processing:{id:profile.processingIdentity,implementationSha256:profile.processingSha256}},d=await decodeCase(read(spec.rows).toString(),spec,model,witness.cases[spec.name].actualGenericAdmission,context);
  decodedRows+=spec.expected;const methods:Record<string,unknown>={};
  for(const policy of p.policies as ('originalStrict'|'acceptedBudgetV2AndSurviving')[]){const samples=d.samples[policy];assert.equal(samples.length,spec.expected);policySamples+=samples.length;
   for(const arm of p.eventArms as EventArm[]){
    const add=(method:string,run:ReturnType<typeof carryFixed>|ReturnType<typeof carryReadiness>)=>{
     assert.equal(run.records.length,spec.expected);carryQueries+=spec.expected;engineRecordsPreserved+=spec.expected;
     for(const r of run.records){assert(r.walkingState==='unknown'&&r.walkingHeadingRad===null&&r.angularErrorRad===null&&r.covariance===null&&r.bodyCarry===null);if(!samples[r.index].candidate)assert(!r.displayed,'loss-withdraws-viewer-direction');}
     if(['empty','frozen'].includes(spec.kind))assert.equal(run.summary.displayedQueries,0,'no-negative-direction');
     const key=JSON.stringify([policy,arm,method]);runs.set(JSON.stringify([spec.name,key]),run.records);methods[key]={summary:run.summary,originalEngineAndFixRecordsPreserved:true,engineRecordSha256:hash(JSON.stringify(run.engine))};
    };
    for(const schedule of p.schedules as number[][])add('fixed-'+schedule.join('-'),carryFixed(samples,context,schedule,arm));
    for(const variant of p.readinessVariants as NonNullable<Options['variant']>[])add('ready-'+variant,carryReadiness(samples,context,variant,arm));
   }
  }
  results[spec.name]={expected:spec.expected,independentContext:context,actualPreframeCreationSha256:hash(JSON.stringify(witness.cases[spec.name].actualGenericAdmission)),methods};
 }
 for(const pair of old.freshPrefixPairs)for(const policy of p.policies)for(const arm of p.eventArms)for(const method of [...p.schedules.map((s:number[])=>'fixed-'+s.join('-')),...p.readinessVariants.map((v:string)=>'ready-'+v)]){
  const key=JSON.stringify([policy,arm,method]),a=runs.get(JSON.stringify([pair.longer,key])),b=runs.get(JSON.stringify([pair.shorter,key]));assert(a&&b);assert.deepEqual(a.slice(0,pair.count),b,'complete-carry-prefix-not-selected-windows');carryPrefixRecords+=pair.count;
 }
 for(const c of old.rawPrefixComparisons){assert(comparePrefix(c.left.path,c.right.path,c.count,c.leftCount,c.rightCount).passed);rawPrefixRecords+=c.count;}
 const counts={decodedRows,policySamples,carryQueries,engineRecordsPreserved,carryPrefixRecords,rawPrefixRecords};assert.deepEqual(counts,p.expectedCounts);
 for(const x of [...p.pins,...p.dataPins])read(x);assert.equal(hash(fs.readFileSync(file)),want);
 fs.writeFileSync(out,JSON.stringify({schema:'longer20Hz-carry-post-results/v1',status:'COMPLETED-CARRY-POST-ONLY',counts,cases:results,phoneYawUsed:false,walkingDirection:null,bodyCarry:null,covariance:null,angularAccuracy:null,acquisitionFreshness:null,noGTWasmEstimatorOrDefaultChanges:true},null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({status:'COMPLETED-CARRY-POST-ONLY',...counts}));
}
if(process.argv[1]?.endsWith('analysis.cjs'))main().catch(e=>{console.error(e);process.exitCode=1;});
