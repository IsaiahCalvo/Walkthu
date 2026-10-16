// SPDX-License-Identifier: MIT
// Leaf-only sealed1202-row analysis. No estimator, pixels, GT or reference-scoring capability.
import fs from'node:fs';import crypto from'node:crypto';import path from'node:path';import{pathToFileURL,fileURLToPath}from'node:url';
import{decodeTape}from'./tape.mjs';
const start=performance.now(),[bundle,bindingFile,expectedBindingSha,output,expectedBundleSha]=process.argv.slice(2);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),need=(v,r)=>{if(!v)throw Error(r);};
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const sourceBytes=fs.readFileSync(bindingFile);need(sha(sourceBytes)===expectedBindingSha,'externally-expected-execution-binding');const b=JSON.parse(sourceBytes);
need(b.schema==='walkthu-certified-continuity-analysis-binding-v1'&&Object.keys(b.cases).sort().join()==='exploratory480,tracking240','fixed-two-profile-binding');
let totalInputBytes=0;const files=new Map();
function read(pin,cap=192*1024*1024){need(pin&&typeof pin.path==='string'&&path.isAbsolute(pin.path)&&/^[0-9a-f]{64}$/.test(pin.sha256)&&Number.isSafeInteger(pin.bytes)&&pin.bytes>=0&&pin.bytes<=cap,'bounded-pinned-input');const s=fs.lstatSync(pin.path);need(s.isFile()&&!s.isSymbolicLink()&&s.size===pin.bytes,'regular-exact-input');const data=fs.readFileSync(pin.path);need(sha(data)===pin.sha256,'exact-input-bytes');if(!files.has(pin.path)){totalInputBytes+=data.length;files.set(pin.path,pin);need(totalInputBytes<=512*1024*1024,'combined-input-cap');}return data;}
const json=(p,c)=>JSON.parse(read(p,c).toString());
function verifySources(){need(sha(fs.readFileSync(bindingFile))===expectedBindingSha,'execution-binding-drift');for(const [p,d]of Object.entries(b.source_pins)){need(path.isAbsolute(p)&&sha(fs.readFileSync(p))===d,'frozen-consumer-source-drift');}}
need(b.analysis_entry_path===fileURLToPath(import.meta.url),'reviewed-current-analysis-entry');verifySources();need(sha(fs.readFileSync(bundle))===expectedBundleSha,'derived-bundle-identity');
const{createCertifiedContinuityPolicy,createStrictProvider,mapActualAdmission,mapActualCurrent,contextFromActualAdmission,createCertificateReader}=await import(pathToFileURL(bundle).href);
const build=json(b.build_receipt,16*1024*1024),replay=json(b.replay_receipt,16*1024*1024),review=json(b.independent_review,16*1024*1024);
need(build.passed===true&&build.status==='completed-continuity-producer-build'&&build.source_unchanged===true&&build.baseline_byte_exact===true&&build.remaining_owned?.length===0,'actual-successful-producer-build');
need(replay.passed===true&&replay.status==='completed-exact-certified-continuity-replay'&&replay.source_unchanged===true&&replay.remaining_owned?.length===0,'actual-successful-producer-replay');
need(review.build_receipt_sha256===b.build_receipt.sha256&&review.replay_receipt_sha256===b.replay_receipt.sha256,'independent-review-receipt-lineage');
const result={schema:'walkthu-certified-continuity-actual-consumer-results-v1',status:'pending',expected_queries:1202,queries:0,certificate_valid:0,certificate_incomplete:0,certificate_invalid:0,prefix_exact:0,cases:Object.fromEntries(['tracking240','exploratory480'].map(k=>[k,{status:'not-executed',expected:601,queries:0}])) ,binding_sha256:expectedBindingSha,independent_review_sha256:b.independent_review.sha256,physicalFalsePositiveRate:null,independentHeldOutValidation:false,sameWorldRecoveryQualified:false,physicalAccuracy:null,nativeQualifiedPositions:0,estimatorOrFrontendExecuted:false,GTRead:false,rawOutputsExternal:true};
const save=()=>fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(result,null,2)+'\n');save();
const excludes=new Set(['artifactSha256','emissionSteadyNs','receiptSteadyNs']);
function strictLogical(x){return Array.isArray(x)?x.map(strictLogical):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).filter(([k])=>!excludes.has(k)).map(([k,v])=>[k,strictLogical(v)])):x;}
function sanitized(x){return{status:x.status,reason:x.reason,eligible:x.eligible,strictAndCandidate:x.candidate!==null,conditionalReentry:x.conditionalCertifiedReentryCandidate!==null,gapStartNs:x.gapStartNs,futureHealthyEmissions:x.futureHealthyEmissions,remainingAnchorHostIdentities:x.remainingAnchorHostIdentities,sameWorldRecoveryQualified:x.sameWorldRecoveryQualified,sourceCertifiedTrialContinuity:x.sourceCertifiedTrialContinuity};}
function logicalVerdict(x){return canonical(x);}
try{
 for(const label of ['tracking240','exploratory480']){
  const v=b.cases[label],tot=result.cases[label];tot.status='pending';save();const profile={...v.profile,label,creation_evidence_sha256:v.transport.sha256};
  const observed=review.profiles[label];need(observed.raw_sha256===v.raw.sha256&&observed.actual_tape_sha256===v.tape.sha256&&observed.creation_evidence_sha256===v.transport.sha256,'independently-reviewed-actual-case-inputs');
  need(build.artifacts[label].sha256===profile.artifact_sha256,'actual-built-profile-artifact');read(v.module,8*1024*1024);need(v.module.sha256===profile.artifact_sha256,'current-artifact-identity');read(b.host,1024*1024);need(b.host.sha256===observed.host_sha256,'current-host-identity');
  const report=replay.steps[label]?.summary;need(report?.status==='completed-exact-continuity-source-replay'&&report.completed===601&&report.numericalParity===601&&report.completeCertificates===601&&report.disposed===true&&report.retirement?.complete===true&&report.retirement.retired===true&&report.retirement.last_frame_sequence==='601','completed-fixed-profile-retirement');
  const transport=json(v.transport,65536),admission=mapActualAdmission(review,b.independent_review.sha256,transport,profile),context=contextFromActualAdmission(admission,profile),providerOwner=v.provider_owner;
  const tape=decodeTape(read(v.tape,32*1024*1024).toString(),{...profile,host_sha256:transport.host_sha256,handle:admission.registration.handle});
  const lines=read(v.raw).toString().trimEnd().split('\n');need(lines.length===601,'all601-records-including-unknowns');
  const makeStrict=()=>createStrictProvider({sourceClock:context.source_clock,clockEpoch:context.clock_epoch,frameEpoch:context.frame_epoch,worldEpoch:providerOwner.worldEpoch,reactorHandle:context.reactor_handle,artifactSha256:context.artifact_sha256},{...providerOwner,allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true},context.artifact_sha256);
  const strict=makeStrict(),consumer=createCertifiedContinuityPolicy(context,providerOwner,admission,{enabled:true}),prefix=createCertifiedContinuityPolicy(context,providerOwner,admission,{enabled:true}),certificates=createCertificateReader(admission,context);
  Object.assign(tot,{status:'running',certificate_valid:0,certificate_incomplete:0,certificate_invalid:0,strict_verdict_parity:0,prefix_exact:0,statuses:{},reasons:{},original_provider_states:{},recomputed_strict_states:{},original_strict_candidates:0,recomputed_strict_candidates:0,initial_actual_strict_AND:0,conditional_reentry_candidates:0,first_reentry_index:null,first_fatal_index:null,first_gap_index:null,physicalFalsePositiveRate:null});save();
  const decisionPath=path.join(output,label+'-decisions.jsonl'),fd=fs.openSync(decisionPath,'wx');let outputBytes=0;const outHash=crypto.createHash('sha256');
  try{for(let index=0;index<601;index++){
   need((performance.now()-start)/1000<270,'analysis-execution-reserve');need(Buffer.byteLength(lines[index])<=1048576,'bounded-actual-record');const row=JSON.parse(lines[index]);need(row.source_context_basis.raw_sha256===v.original_raw_sha256,'old-source-context-lineage');
   const current=mapActualCurrent(row,index,tape.frames[index].camera,tape.frames[index].latestImuNs,context);
   const providerResult=strict.accept({diagnosticOutput:row.output,expectedCaptureId:current.capture_id,expectedTargetNs:current.target_ns});
   need(canonical(strictLogical(providerResult))===canonical(strictLogical(row.original_provider_result)),'unchanged-strict-verdict-parity');tot.strict_verdict_parity++;
   const input={currentContext:context,currentProviderOwner:providerOwner,currentAdmission:admission,currentInput:current,diagnosticOutput:row.output,providerResult};try{certificates.accept(input,admission);}catch(error){const kind=row.output?.solver_continuity?.complete===true?'certificate_invalid':'certificate_incomplete';tot[kind]++;result[kind]++;throw error;}tot.certificate_valid++;result.certificate_valid++;
   const r=sanitized(consumer.accept(input));need(r.sameWorldRecoveryQualified===false,'no-physical-recovery-promotion');
   if(index<101){need(logicalVerdict(sanitized(prefix.accept(input)))===logicalVerdict(r),'fresh-causal-prefix-exact');tot.prefix_exact++;result.prefix_exact++;}
   if(providerResult.state==='lost')need(!r.strictAndCandidate&&!r.eligible,'strict-provider-never-revived');
   for(const [dict,key]of[[tot.statuses,r.status],[tot.reasons,r.reason],[tot.original_provider_states,row.original_provider_result.state],[tot.recomputed_strict_states,providerResult.state]])dict[key]=(dict[key]??0)+1;
   tot.original_strict_candidates+=Number(row.original_provider_result.candidate!==null);tot.recomputed_strict_candidates+=Number(providerResult.candidate!==null);tot.initial_actual_strict_AND+=Number(r.strictAndCandidate);tot.conditional_reentry_candidates+=Number(r.conditionalReentry);
   if(r.conditionalReentry)tot.first_reentry_index??=index;if(r.status==='fatal')tot.first_fatal_index??=index;if(r.reason==='optimizer-not-converged-no-pose')tot.first_gap_index??=index;
   const bytes=JSON.stringify({index,certificate_valid:true,original_strict_state:row.original_provider_result.state,recomputed_strict_state:providerResult.state,...r})+'\n';outputBytes+=Buffer.byteLength(bytes);need(outputBytes<32*1024*1024,'decision-output-cap');need(fs.writeSync(fd,bytes)===Buffer.byteLength(bytes),'complete-decision-write');outHash.update(bytes);tot.queries++;result.queries++;
   if(index%25===0)save();
  }}finally{fs.closeSync(fd);consumer.close();prefix.close();strict.lose('analysis-complete');}
  need(tot.queries===601&&tot.certificate_valid===601&&tot.strict_verdict_parity===601&&tot.prefix_exact===101,'fixed-profile-all-denominators');tot.status='completed';tot.decision_sha256=outHash.digest('hex');tot.decision_bytes=outputBytes;save();
 }
 need(result.queries===1202&&result.certificate_valid===1202&&result.prefix_exact===202,'fixed1202-total');verifySources();for(const pin of files.values())read(pin,pin.bytes);result.status='passed-leaf-analysis-only';need(sha(fs.readFileSync(bundle))===expectedBundleSha,'derived-bundle-drift');result.sourceAndInputUnchanged=true;
}catch(error){result.status='failed';result.errorType=error.name;result.failureReason=/^[a-z0-9-]{1,100}$/.test(String(error.message))?error.message:'details-external-only';fs.writeFileSync(path.join(output,'failure-details-external.txt'),String(error.stack??error).slice(0,262144));process.exitCode=1;}
finally{result.wall_s_before_summary_write=(performance.now()-start)/1000;save();console.log(JSON.stringify({status:result.status,queries:result.queries,certificate_valid:result.certificate_valid,prefix_exact:result.prefix_exact,post_summary_wall_s_lower_bound:(performance.now()-start)/1000}));}
