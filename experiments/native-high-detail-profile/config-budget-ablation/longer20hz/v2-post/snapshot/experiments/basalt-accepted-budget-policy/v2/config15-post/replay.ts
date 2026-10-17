// SPDX-License-Identifier: MIT
// Postsealed source-only policy comparison. Never runs estimator or reads ground truth.
import fs from'node:fs';import crypto from'node:crypto';import assert from'node:assert/strict';
import {createAcceptedBudgetPolicy,POLICY,SOFTWARE,type PolicyOptions}from'../policy';
import {createOwnedOptimizerProof,canonical}from'../proof';
import {createSurvivingHostModelQuality as createOriginalQuality}from'../../../basalt-native-quality/model-quality';
import {AUTHORITY,SCHEDULES,createSavedPublicDecoder,evaluateSchedule,summarize,causalSeparation,type Sample}from'../usability';
import {createAcceptedBudgetPolicy as createV1,POLICY as V1POLICY}from'../../policy';
import {evaluate as evaluateReadiness,type Sample as ReadinessSample}from'../readiness/evaluator';
import {denyReentry}from'../readiness/admission';
import{config15Options}from'./adapter';
type Row=Record<string,any>;
const sha=(b:Buffer|string)=>crypto.createHash('sha256').update(b).digest('hex');
const read=(p:{path:string;bytes:number;sha256:string})=>{const b=fs.readFileSync(p.path);assert.equal(b.length,p.bytes);assert.equal(sha(b),p.sha256);return b;};
const logical=(v:any):any=>Array.isArray(v)?v.map(logical):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>!['emission_steady_ns','receipt_steady_ns','emissionSteadyNs','receiptSteadyNs','module_instance_token','owner_binding'].includes(k)).map(([k,x])=>[k,logical(x)])):v;
const fingerprint=(v:unknown)=>sha(JSON.stringify(logical(v)));
const policies=['originalStrict','originalStrictAndSurviving','acceptedBudgetV1AndSurviving','acceptedBudgetV2AndSurviving']as const;
export async function decodeCase(body:string,spec:Row,model:Readonly<{files:unknown;processing:unknown}>,admission:Row,context:Row){
 assert.equal(context.authority,AUTHORITY);assert(body.endsWith('\n'));const lines=body.trimEnd().split('\n');assert.equal(lines.length,spec.expected);
 const owner=context.owner,scope={source_clock:owner.sourceClock,clock_epoch:owner.clockEpoch,frame_epoch:owner.frameEpoch};
 const options:PolicyOptions=config15Options(model,admission,context as any);
 const proof=await createOwnedOptimizerProof({...options,scope});assert.deepEqual(proof.resolutions,[[480,480]],'actual-provided480-model-no-resize');const next=await createAcceptedBudgetPolicy(options),v1Next=await createV1({...options,policy:V1POLICY}),strictDecode=createSavedPublicDecoder(context as any),c=proof.context,r=proof.registration;
 const originalQuality=createOriginalQuality({owner_token:c.module_instance_token,artifact_sha256:c.module_sha256,calibration_sha256:c.calibration_sha256,config_sha256:c.config_sha256,image_processing_identity:c.image_processing_identity,...scope,local_instance_epoch:r.observer_local_instance_epoch,diagnostic_owner_epoch:r.diagnostic_owner_epoch,reactor_handle:r.handle,restart_key:r.restart_key,camera_resolutions:proof.resolutions},{enabled:true,providerOwner:{worldEpoch:owner.worldEpoch,profileId:context.declaration.profileId,profileRestartKey:context.declaration.profileRestartKey,coordinateBasis:'Basalt-world-XY-and-positive-Z-from-configured-gravity-model',lineagePolicy:context.declaration.lineagePolicy}});
 const samples:Record<typeof policies[number],Sample[]>={originalStrict:[],originalStrictAndSurviving:[],acceptedBudgetV1AndSurviving:[],acceptedBudgetV2AndSurviving:[]};let oldLost=false,oldEver=false;const classifications:Row[]=[];
 for(let i=0;i<lines.length;i++){
  const row=JSON.parse(lines[i]),before=JSON.stringify(row),baseline=strictDecode(row),d=row.output;
  assert.equal(row.input.rate,spec.rate);assert.equal(row.input.source_camera_index,i*context.sourceStep);assert.equal(row.input.width,480);assert.equal(row.input.height,480);
  samples.originalStrict.push(baseline);
  if(d===null){assert(['empty','frozen'].includes(spec.kind));oldLost=true;next.close();v1Next.close();for(const name of policies.slice(1))samples[name].push({...baseline,state:'lost',candidate:null,reason:'actual-source-failure-no-emission'});classifications.push({index:i,output:false,rawConverged:null,rawTerminated:null,acceptedBudgetEligible:false});continue;}
  proof.checkCurrent(d,row.input.source_ns,'room1-cam0-'+row.input.source_camera_index);assert.equal(d.solver_continuity.frame_sequence,String(i+1));
  assert(Array.isArray(row.features)&&row.features.length<=512);const ids=row.features.map((t:unknown)=>{assert(Array.isArray(t)&&t.length===3&&Number.isSafeInteger(t[0])&&t[0]>=0&&t[0]<=2147483647&&Number.isFinite(t[1])&&Number.isFinite(t[2]));return t[0];});assert.equal(new Set(ids).size,ids.length);
  const current={owner_token:c.module_instance_token,...scope,target_ns:row.input.source_ns,capture_id:d.capture_id,capture_sequence:i,consumed_raw_imu_ns:d.consumed_imu_ns,camera_keys:[ids]};
  const oldQ=originalQuality.accept({packet:d.current_observation_reprojection??null,diagnosticOutput:d,currentInput:current,providerResult:row.provider});
  if(baseline.state==='lost'||oldQ.status==='failed'||oldQ.status==='incompatible'||oldQ.modelLostForOwner||(oldEver&&!oldQ.eligible))oldLost=true;
  if(oldQ.eligible&&!oldLost)oldEver=true;if(oldQ.candidate!==null)assert.equal(canonical(oldQ.candidate),canonical(baseline.candidate),'original geometry never changes strict candidate');const oldCandidate=oldQ.eligible&&!oldLost?baseline.candidate:null;
  samples.originalStrictAndSurviving.push({...baseline,state:oldLost?'lost':oldCandidate?'conditional':'waiting',candidate:oldCandidate,reason:oldLost?'original-AND-owner-lost':oldQ.reason});
  const n1=v1Next.accept({diagnosticOutput:d,currentInput:current});samples.acceptedBudgetV1AndSurviving.push({...baseline,state:n1.state,candidate:n1.candidate,reason:n1.reason});
  const n=next.accept({diagnosticOutput:d,currentInput:current});samples.acceptedBudgetV2AndSurviving.push({...baseline,state:n.state,candidate:n.candidate,reason:n.reason});
  const o=d.source_support_observer,finish=o.optimizer_finish;let eligible=false,classification='warmup';
  if(o.optimizer_begin.attempted===true){try{const p=proof.optimizer(d,finish.iterations,finish.rejected_iterations,finish.converged,finish.terminated,finish.source_reason,o.linearizations);eligible=p?.solverClass==='all-accepted-exact-budget';classification=p?.solverClass??'wellformed-solver-ineligible';}catch{classification='not-admitted-by-owned-optimizer-proof';}}
  classifications.push({index:i,output:true,rawConverged:finish?.converged??null,rawTerminated:finish?.terminated??null,acceptedBudgetEligible:eligible,classification,newState:n.state,newReason:n.reason});
  assert.equal(JSON.stringify(row),before,'original packet and strict saved verdict never rewritten');
 }
 next.close();v1Next.close();originalQuality.close();return{samples,classifications};
}
async function main(){
 const[planFile,expected,out]=process.argv.slice(2),planBytes=fs.readFileSync(planFile);assert.equal(sha(planBytes),expected);const plan=JSON.parse(planBytes.toString());assert.equal(plan.GTRead,false);assert.equal(plan.estimatorRerun,false);assert.deepEqual(plan.schedules,SCHEDULES);assert(!fs.existsSync(out));
 for(const p of plan.pins)read(p);const historicalFixed=JSON.parse(read(plan.historicalFixed).toString()),historicalReadiness=JSON.parse(read(plan.historicalReadiness).toString());const witness=JSON.parse(read(plan.witnesses).toString()),manifest=JSON.parse(read(plan.manifest).toString());const decoded:Record<string,Awaited<ReturnType<typeof decodeCase>>>={},safe:Row={};
 for(const spec of plan.cases){const profile=manifest.profiles[spec.rate],model={files:profile.files,processing:{id:profile.processingIdentity,implementationSha256:profile.processingSha256}},admission=witness.cases[spec.name].actualGenericAdmission,context=witness.contexts[spec.rate];assert.equal(spec.authority,AUTHORITY);const d=await decodeCase(read(spec.rows).toString(),spec,model,admission,context);decoded[spec.name]=d;safe[spec.name]={expected:spec.expected,policies:{},optimizerClassCounts:{},rawVerdictTraceSha256:fingerprint(d.classifications)};
  for(const x of d.classifications){const k=String(x.rawConverged)+'|'+String(x.rawTerminated)+'|'+(x.classification??'no-output');safe[spec.name].optimizerClassCounts[k]=(safe[spec.name].optimizerClassCounts[k]??0)+1;}
  for(const name of policies){const a=d.samples[name],count=(k:'state'|'reason')=>Object.fromEntries([...new Set(a.map(v=>v[k]))].map(key=>[key,a.filter(v=>v[k]===key).length]));safe[spec.name].policies[name]={queries:a.length,states:count('state'),reasons:count('reason'),conditionalQueries:a.filter(v=>v.candidate!==null).length,allDecisionsSha256:fingerprint(a),sourceToHostMapping:null,physicalAccuracy:null};
   if(['nominal','prefix'].includes(spec.kind))Object.assign(safe[spec.name].policies[name],{separation:causalSeparation(a),schedules:SCHEDULES.map(s=>summarize(a,s))});else assert.equal(a.filter(v=>v.candidate).length,0,'all saved negatives remain ineligible');
  }
 }
 for(const spec of plan.cases)if(['nominal','prefix'].includes(spec.kind)){const actual=safe[spec.name].policies.originalStrict,prior=historicalFixed.results[spec.name];for(const k of ['states','reasons','conditionalQueries','separation','schedules'])assert.equal(canonical(actual[k]),canonical(prior[k]),'all config15 strict fixed-schedule baseline fields exact');}
 const readiness:Row={};let readinessQueries=0,readinessPrefixRecords=0;
 const readinessInput=(a:readonly Sample[],owner:unknown):ReadinessSample[]=>a.map(s=>{const c=s.candidate;return{index:s.index,sourceNs:s.targetNs,consumedNs:s.source.consumedNs,sourceClock:s.source.sourceClock,clockEpoch:s.source.clockEpoch,frameEpoch:s.source.frameEpoch,ownerKey:canonical(owner),eligible:c!==null,qualification:c?'initial':'none',status:s.state,reason:s.reason,position:c?[c.xM,c.yM,c.upM]:null,receiptSteadyNs:s.source.receiptSteadyNs,emissionSteadyNs:s.source.emissionSteadyNs};});
 for(const rate of['source20Hz','authored10Hz']){readiness[rate]={};for(const name of policies){const owner=witness.contexts[rate],fullSamples=readinessInput(decoded[rate+'-nominal'].samples[name],owner),prefixSamples=readinessInput(decoded[rate+'-prefix'].samples[name],owner);denyReentry(fullSamples);denyReentry(prefixSamples);const variants=[];for(const variant of plan.readiness.variants){const options={minimumChordM:.5 as const,variant},full=evaluateReadiness(fullSamples,options),prefix=evaluateReadiness(prefixSamples,options);assert.deepEqual(prefix.records,full.records.slice(0,101),'readiness fresh101 engine prefix');assert.deepEqual(prefix.summary.fixes,full.summary.fixes.filter(f=>f.index<101),'readiness causal tap prefix');readinessQueries+=302;readinessPrefixRecords+=101;if(name==='originalStrict'){const old=historicalReadiness.streams['config15-'+rate].cases.find((x:Row)=>x.variant===variant);assert(old,'every sealed config15 readiness variant');assert.equal(canonical(full.summary),canonical(old.nominal),'historical config15 strict readiness nominal exact');assert.equal(canonical(prefix.summary),canonical(old.prefix),'historical config15 strict readiness prefix exact');}variants.push({variant,nominal:full.summary,prefix:prefix.summary,prefixRecords:101});}readiness[rate][name]=variants;}}
 assert.equal(readinessQueries,12080);assert.equal(readinessPrefixRecords,4040);
 for(const rate of['source20Hz','authored10Hz']){const nominal=decoded[rate+'-nominal'],prefix=decoded[rate+'-prefix'];assert.equal(nominal.samples.originalStrict.filter(s=>s.candidate).length,rate==='source20Hz'?167:41,'original strict candidate count preserved');
  for(const s of safe[rate+'-nominal'].policies.originalStrict.schedules)assert.equal(s.estimatedQueries,0,'all4 original strict fixed schedules remain zero');
  for(const name of policies){assert.deepEqual(logical(nominal.samples[name].slice(0,101)),logical(prefix.samples[name]),'fresh101 policy prefix');for(const schedule of SCHEDULES)assert.deepEqual(evaluateSchedule(nominal.samples[name],schedule).records.slice(0,101),evaluateSchedule(prefix.samples[name],schedule).records,'fresh101 actual-engine fixed-schedule prefix');}
 }
 const result={protocol:'walkthu-all-accepted-budget-config15-sealed-comparison/v1',status:'post-only-comparison-completed-no-app-promotion',GTRead:false,estimatorRerun:false,currentStrictPolicyChanged:false,rawPacketRewritten:false,modelThresholdsChanged:false,syntheticFixesOnly:true,physicalAccuracy:null,sourceToHostMapping:null,walkingHeading:null,readiness,readinessQueries,readinessPrefixRecords,cases:safe};
 for(const p of plan.pins)read(p);assert.equal(sha(fs.readFileSync(planFile)),expected);fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,cases:Object.keys(safe).length,policies:4,GTRead:false}));
}
if(process.argv[1]?.endsWith('replay.cjs'))main().catch(e=>{console.error(e);process.exitCode=1;});
