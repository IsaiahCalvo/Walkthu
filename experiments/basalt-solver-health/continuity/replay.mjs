// Original MIT. Exact sealed ABI replay; no provider revival or reference scoring.
import fs from'node:fs';import path from'node:path';import crypto from'node:crypto';import vm from'node:vm';import assert from'node:assert/strict';
import{fileURLToPath}from'node:url';
import{logical,validateTape}from'../trace.mjs';
import{openAbiTape}from'../../basalt-frontend-pipeline/abi-tape.mjs';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function read(p,cap){const s=fs.lstatSync(p.path);if(!s.isFile()||s.isSymbolicLink()||s.size!==p.bytes||s.size>cap)throw Error('bounded-pinned-input');const b=fs.readFileSync(p.path);if(sha(b)!==p.sha256)throw Error('input-hash');return b;}
const positiveDecimal=x=>typeof x==='string'&&/^[1-9][0-9]{0,18}$/.test(x);
export function registration(value,scope,profile){
 assert.equal(value?.contract,'basalt-trial-continuity-registration-v1');assert.equal(value.complete,true);
 assert.equal(value.frame_sequence_at_registration,0);assert.equal(value.initialization_count,1);assert.equal(value.world_establishment_count,0);
 for(const k of['engine_generation','source_owned_engine_generation','world_generation','observer_local_instance_epoch','diagnostic_owner_epoch'])assert.ok(positiveDecimal(value[k]));
 assert.equal(value.world_generation,value.source_owned_engine_generation);
 for(const k of['source_clock','clock_epoch','frame_epoch'])assert.equal(value[k],scope[k]);
 assert.equal(value.context.calibration_sha256,profile.calibration.sha256);assert.equal(value.context.config_sha256,profile.config.sha256);
 assert.equal(value.context.image_processing_identity,profile.processing_identity);assert.equal(value.physical_same_world,null);
 assert.ok(Number.isInteger(value.handle)&&value.handle>0);assert.equal(value.restart_key,scope.frame_epoch+':'+value.handle);
}
export function certificate(c,admitted,d,index){
 assert.equal(c?.contract,'basalt-trial-continuity-v1');assert.equal(c.complete,true);assert.deepEqual(c.registration,admitted);
 assert.equal(c.frame_sequence,String(index+1));assert.equal(c.target_ns,d.target_ns);assert.equal(c.consumed_raw_imu_ns,d.consumed_imu_ns);
 assert.equal(c.source_emission_revision,d.revision);assert.equal(c.source_emission_revision,0);assert.equal(c.initialization_count,1);assert.equal(c.world_establishment_count,1);
 for(const k of['handle','source_clock','clock_epoch','frame_epoch','engine_generation','source_owned_engine_generation','observer_local_instance_epoch','diagnostic_owner_epoch'])assert.equal(c[k],admitted[k]);
 assert.equal(c.phase,'sealed-post-optimize-and-marginalize-emission');assert.equal(c.full_frame_rollback,false);assert.equal(c.physical_same_world,null);assert.equal(c.physical_accuracy,null);assert.equal(c.provider_recovery_authorized,false);
 const o=d.source_support_observer;assert.equal(o.metadata_complete,true);assert.equal(o.local_instance_epoch,admitted.observer_local_instance_epoch);assert.equal(o.target_ns,c.target_ns);assert.equal(o.consumed_raw_imu_ns,c.consumed_raw_imu_ns);
 const f=o.optimizer_finish;
 if(o.optimizer_begin.attempted){assert.equal(c.backup_trials,f.iterations);assert.equal(c.restore_returned_trials,f.rejected_iterations);assert.ok(c.largest_snapshot_bytes>0&&c.largest_snapshot_bytes<=1048576);}
 else{assert.equal(f,null);assert.equal(c.backup_trials,0);assert.equal(c.largest_snapshot_bytes,0);}
 assert.equal(c.backup_trials,c.accepted_trials+c.restore_returned_trials);assert.equal(c.exact_public_state_equal_restores,c.restore_returned_trials);
 const g=d.current_observation_reprojection;assert.equal(g.diagnostic_owner_epoch,admitted.diagnostic_owner_epoch);
 assert.equal(g.calibration_sha256,admitted.context.calibration_sha256);assert.equal(g.config_sha256,admitted.context.config_sha256);assert.equal(g.image_processing_identity,admitted.context.image_processing_identity);
}
export async function run(plan,label,folder){
 fs.mkdirSync(folder,{recursive:false});const report={status:'pending',expected:601,completed:0,numericalParity:0,completeCertificates:0,restoredTrials:0,acceptedTrials:0,maximumSnapshotBytes:0,groundTruthRead:false,providerRevival:false,nativeQualified:false,physicalAccuracy:null};
 const save=()=>fs.writeFileSync(path.join(folder,'report.json'),JSON.stringify(report,null,2)+'\n');save();let session=null,tape=null,raw=null,admitted=null;
 try{
  const selected=plan.cases[label],module=read(selected.module,8*1024*1024),host=read(plan.host,1024*1024);
  const parsed=validateTape(read(selected.tape,32*1024*1024).toString(),{module:plan.sourceModuleSha256,host:plan.host.sha256});
  const oldRows=read(selected.raw,64*1024*1024).toString().trimEnd().split('\n').map(s=>JSON.parse(s));if(oldRows.length!==601)throw Error('fixed601-reference');
  for(const name of['calibration','config'])if(sha(parsed.header.files[name+'.json'])!==selected[name].sha256)throw Error('actual-tape-files-match-compiled-context');
  globalThis.self=globalThis;vm.runInThisContext(host.toString(),{filename:'exact-original-host.js'});
  const module_instance_token=crypto.randomUUID();session=await globalThis.WalkthuBasaltReactor.create({module,files:parsed.header.files});
  tape=openAbiTape(path.join(folder,'actual-abi-tape.jsonl'),{moduleSha256:selected.module.sha256,hostSha256:plan.host.sha256,files:parsed.header.files});
  raw=fs.openSync(path.join(folder,'raw.jsonl'),'wx');let byteCount=0;
  for(const input of parsed.calls){
   tape.beforeCall(input);const response=session.call(input);
   if(input.action==='create'){
    assert.equal(response.status,'created');registration(response.continuity_registration,input,selected);admitted=response.continuity_registration;
    // Actual fulfilled creation, independently owned host token, BEFORE IMU/camera.
    fs.writeFileSync(path.join(folder,'actual-creation-admission.json'),JSON.stringify({schema:'basalt-continuity-host-registration-evidence-v1',status:'actual-created-before-first-frame',module_instance_token,artifact_sha256:selected.module.sha256,host_sha256:plan.host.sha256,producer_source_sha256:plan.producerSourceSha256,compiled_review_sha256:plan.compiledReviewSha256,actual_response:response,context:admitted.context},null,2)+'\n');
   }
   if(input.action==='finish')assert.equal(response.status,'finished');
   if(input.action!=='pump')continue;
   assert.equal(response.status,'emitted');const d=response.diagnostic_output,index=report.completed;
   if(!admitted)throw Error('registration-before-data');certificate(d.solver_continuity,admitted,d,index);
   const original={...d};delete original.solver_continuity;delete original.current_observation_reprojection;
   assert.deepEqual(logical(original),logical(oldRows[index].output));report.numericalParity++;
   assert.equal(response.consumed_imu_ns,d.consumed_imu_ns);assert.ok(BigInt(d.consumed_imu_ns)>=BigInt(d.target_ns));
   const old=oldRows[index];
   const sealed_source_context={input:old.input,raster_profile:old.raster_profile,calibration_basis:old.calibration_basis,frontend_state:old.frontend_state,frontend_reason:old.frontend_reason,frontend_quality:old.frontend_quality,frontend_provenance:old.frontend_provenance,native_affines:old.native_affines,observations:old.observations,adapter_state:old.adapter_state};
   const row=JSON.stringify({source_index:index,source_context_basis:{kind:'sealed-original-profile-row-not-new-acquisition',raw_sha256:selected.raw.sha256},sealed_source_context,original_provider_result:old.provider,output:d})+'\n',bytes=Buffer.from(row);
   byteCount+=bytes.length;if(bytes.length>1048576||byteCount>192*1024*1024||fs.writeSync(raw,bytes)!==bytes.length)throw Error('raw-record-cap');
   report.completed++;report.completeCertificates++;report.restoredTrials+=d.solver_continuity.restore_returned_trials;report.acceptedTrials+=d.solver_continuity.accepted_trials;
   report.maximumSnapshotBytes=Math.max(report.maximumSnapshotBytes,d.solver_continuity.largest_snapshot_bytes);save();
  }
  if(report.completed!==601||report.numericalParity!==601)throw Error('fixed601-parity-denominator');
  report.status='completed-exact-continuity-source-replay';
 }catch(e){report.status='failed';report.errorType=e.name;report.failureReason=/^[a-z0-9-]{1,100}$/.test(String(e.message))?e.message:'details-external-only';fs.writeFileSync(path.join(folder,'failure-details-external.txt'),String(e.stack??e).slice(0,262144));}
 finally{
  if(session){try{const retired=session.dispose();report.disposed=retired.disposed===true;report.retirement=retired.response?.continuity_retirement??null;
   if(report.status==='completed-exact-continuity-source-replay'){
    assert.equal(report.retirement?.contract,'basalt-trial-continuity-retirement-v1');assert.equal(report.retirement.retired,true);assert.equal(report.retirement.complete,true);assert.equal(report.retirement.eof_finished,true);assert.equal(report.retirement.pending_camera_discarded,false);assert.equal(report.retirement.last_frame_sequence,'601');assert.deepEqual(report.retirement.registration,admitted);
   }
   if(!report.disposed)report.status='failed';}catch(e){report.status='failed';report.cleanupError=e.name;}}
  if(raw!==null)fs.closeSync(raw);if(tape){try{report.tape=tape.close({status:report.status,hostRetirement:{disposed:report.disposed===true}});}catch(e){report.status='failed';report.tapeError=e.name;}}save();
 }
 return report;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const[p,label,folder]=process.argv.slice(2);const r=await run(JSON.parse(fs.readFileSync(p)),label,folder);console.log(JSON.stringify({status:r.status,completed:r.completed,numericalParity:r.numericalParity,completeCertificates:r.completeCertificates}));process.exitCode=r.status==='completed-exact-continuity-source-replay'?0:1;}
