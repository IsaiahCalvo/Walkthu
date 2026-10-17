// SPDX-License-Identifier: MIT
// Saved native replies only. No estimator/GT execution and no raw output publication.
import fs from 'node:fs';import readline from 'node:readline';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
import {createGNUQualification} from './qualification';import {canonical} from './native-proof';
import {evaluate,type Sample} from '/workspace/scratch/indoor-runtime/experiments/native-high-detail-profile/config-budget-ablation/longer20hz/carry-post/readiness';
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const read=(p:any)=>{const b=fs.readFileSync(p.path);assert.equal(b.length,p.bytes);assert.equal(sha(b),p.sha256);return b;};
const verifyStream=async(p:any)=>{const h=createHash('sha256');let bytes=0;for await(const b of fs.createReadStream(p.path)){h.update(b);bytes+=b.length;}assert.equal(bytes,p.bytes);assert.equal(h.digest('hex'),p.sha256);};
const bucket=(map:Record<string,{count:number;indices:number[]}>,key:unknown,index:number)=>{const k=String(key);map[k]??={count:0,indices:[]};map[k].count++;map[k].indices.push(index);};
async function main(){
 const [file,want,out]=process.argv.slice(2),pb=fs.readFileSync(file);assert.equal(sha(pb),want);const p=JSON.parse(pb.toString());assert.equal(p.estimatorExecution,false);assert.equal(p.GTRead,false);assert.equal(p.frames,601);
 const receipt=JSON.parse(read(p.runtimeReceipt).toString()),fixture=JSON.parse(read(p.case).toString());assert.equal(receipt.status,'passed-source-paced-GNU-core-only');assert.equal(receipt.source_pre_guard,true);assert.equal(receipt.source_post_guard,true);assert.equal(receipt.final_cleanup.remaining_owned_children.length,0);assert(receipt.final_groups.every((g:any)=>g.absent===true));assert.equal(receipt.phases.length,1);assert.equal(receipt.phases[0].exit_code,0);assert.equal(receipt.phases[0].log_sha256,p.protocolLog.sha256);assert.equal(fixture.frames.length,601);
 const calibration=read(fixture.model.calibration).toString(),config=read(fixture.model.config).toString(),declaration=JSON.parse(read(fixture.model.declaration).toString());assert.equal(sha(read(p.elf)),p.elf.sha256);
 const run=async(limit:number)=>{
  let created:any=null,gate:ReturnType<typeof createGNUQualification>|null=null,index=0,stage='provenance',completed=false,retired=false,timing=0;
  const decisions:any[]=[],samples:Sample[]=[],health:Record<string,Record<string,{count:number;indices:number[]}>>={};
  const input=fs.createReadStream(p.protocolLog.path);const lines=readline.createInterface({input,crlfDelay:Infinity});
  try{for await(const line of lines){assert(Buffer.byteLength(line)<=1048576,'bounded-protocol-line');const v=JSON.parse(line);assert(v&&typeof v==='object'&&!Array.isArray(v));
   if(v.protocol==='walkthu-gnu-replay-timing/v1'){timing++;continue;}assert.equal(v.protocol,'walkthu-gnu-source-paced-core/v1');
   if(stage==='provenance'){assert.equal(v.input_case_sha256,p.case.sha256);assert.deepEqual(v.input_derivation,fixture.derivation);assert.equal(v.expected_frames,601);stage='create';continue;}
   if(stage==='create'){assert.equal(v.action,'create');assert.equal(v.abi_code,0);created=v.response;stage='creation';continue;}
   if(stage==='creation'){assert.equal(v.action,'creation');assert.equal(v.abi_code,0);gate=createGNUQualification({created,creation:v.response,declaration,calibration,config,elfSha256:p.elf.sha256,actualProcessId:receipt.phases[0].pid});stage='submit';continue;}
   if(index<limit){const f=fixture.frames[index];assert.equal(v.abi_code,0);assert.equal(v.action,stage);
    if(stage==='submit'){assert.equal(v.response.status,'waiting-imu');stage='pump';continue;}
    assert.equal(v.response.status,'emitted');const d=v.response.diagnostic_output,o=d.source_support_observer??{},q=d.solver_continuity,result=gate!.accept(d,{target:f.source_ns,capture:f.capture_id,consumed:f.pump_batches[0][0][0]});
    const fields:Record<string,unknown>={finite:d.finite,sourceValid:d.source_valid,supportLost:d.support_lost,continuityComplete:q.complete,initializationCount:q.initialization_count,worldEstablishmentCount:q.world_establishment_count,optimizerAttempted:o.optimizer_begin?.attempted??'missing',optimizerConverged:o.optimizer_finish?.converged??'not-attempted',optimizerTerminated:o.optimizer_finish?.terminated??'not-attempted',optimizerIterations:o.optimizer_finish?.iterations??0,optimizerRejects:o.optimizer_finish?.rejected_iterations??0,sourceReasonEmpty:o.optimizer_finish?.source_reason===''||o.optimizer_finish===null,allRetainedLinearizationsFinite:Array.isArray(o.linearizations)&&o.linearizations.every((x:any)=>x.numerically_valid===true&&Number.isFinite(x.linearization_error)),strictState:result.provider.state,strictReason:result.provider.reason,geometryState:result.model.status,geometryReason:result.model.reason};
    for(const[k,value]of Object.entries(fields)){health[k]??={};bucket(health[k],value,index);}
    decisions.push({provider:result.provider,modelStatus:result.model.status,modelReason:result.model.reason,eligible:result.eligible});
    samples.push({index,sourceNs:d.target_ns,consumedNs:d.consumed_imu_ns,sourceClock:d.source_clock,clockEpoch:d.clock_epoch,frameEpoch:d.frame_epoch,ownerKey:canonical(created.native_context),eligible:false,qualification:'none',status:'unknown',reason:result.reason,position:null,receiptSteadyNs:d.receipt_steady_ns,emissionSteadyNs:d.emission_steady_ns});
    index++;stage='submit';if(limit<601&&index===limit)break;continue;
   }
   if(!retired){assert.equal(v.action,'close');assert.equal(v.abi_code,0);gate!.close(v.response);retired=true;continue;}
   assert.equal(v.status,'completed-ABI-calls-only');assert.equal(v.submitted_frames,601);assert.equal(completed,false);completed=true;
  }}finally{lines.close();input.destroy();}
  assert.equal(index,limit);if(limit===601){assert(retired&&completed);assert(timing>0);}return{decisions,samples,health,retired};
 };
 // Verify the entire saved body before and after, including timing records. The
 // original independently validated runtime remains a distinct prerequisite.
 await verifyStream(p.protocolLog);const full=await run(601);let prefixes=0;
 for(const count of p.prefixes){assert(Number.isInteger(count)&&count>0&&count<601);const prefix=await run(count);assert.equal(canonical(prefix.decisions),canonical(full.decisions.slice(0,count)));prefixes+=count;}
 const readiness=[];for(const minimumChordM of [.5,1]as const)for(const variant of ['normal','missing-second','late-second','same-page-second','wrong-second']as const){const v=evaluate(full.samples,{minimumChordM,variant});assert.equal(v.summary.eligibleQueries,0);assert.equal(v.summary.estimatedQueries,0);readiness.push({minimumChordM,variant,summary:v.summary});}
 await verifyStream(p.protocolLog);assert.equal(sha(fs.readFileSync(file)),want);
 const summary={schema:'walkthu-GNU601-sealed-health-and-carry-post/v1',frames:601,health:full.health,actualDrainedRetirement:full.retired,policyPrefixComparisons:prefixes,prefixes:p.prefixes,strictDecisionSha256:sha(canonical(full.decisions)),independentFrontendWitnessAvailable:false,geometryAND:'UNKNOWN-independent-prebackend-camera-keys-not-retained',combinedCandidates:0,readiness,carryDisplay:'UNKNOWN-no-AND-qualified-provider-event',nativeQualified:false,physicalUp:null,fullRank:null,walkingHeading:null,metricPose:null,physicalAccuracy:null,GTRead:false,estimatorExecution:false,rawCoordinatesPublished:false};
 fs.writeFileSync(out,JSON.stringify(summary,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:'completed-sealed-post-only',frames:601,prefixRecords:prefixes,combinedCandidates:0,nativeQualified:false}));
}
if(process.argv[1]?.endsWith('analyze.cjs'))main().catch(e=>{console.error(e instanceof Error?e.message:'post-analysis-failed');process.exitCode=1;});
