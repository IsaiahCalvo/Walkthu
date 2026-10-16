// SPDX-License-Identifier: MIT
import {copyOwned,clock,integer,need,digest,object,text} from '../../packages/shared/src/indoor/basalt-geometric-quality-packet';
export const CERTIFICATE_CONTRACT='basalt-trial-continuity-v1';
export const canonical=(v:any):string=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
export const same=(a:any,b:any,reason:string)=>need(canonical(a)===canonical(b),reason);
function generation(v:any):bigint {need(typeof v==='string'&&/^[1-9][0-9]{0,19}$/.test(v),'positive canonical generation');const n=BigInt(v);need(n<=BigInt('18446744073709551615'),'uint64 generation');return n;}
/** Trust enters through the independently audited loader's creation receipt. These DTO checks
 * cannot authenticate a caller, certify hardware, or detect a producer lying about hook coverage. */
export function createCertificateReader(admissionInput:any,contextInput:any){
 const context=copyOwned(contextInput);
 const a=copyOwned(admissionInput);object(a);need(a.schema==='walkthu-basalt-trial-continuity-admission-v1'&&a.status==='independently-verified-current-artifact','independent-producer-admission-required');
 text(a.module_instance_token);digest(a.artifact_sha256);digest(a.host_sha256);digest(a.producer_source_sha256);digest(a.compiled_closure_review_sha256);
 need(a.artifact_sha256===context.artifact_sha256,'admitted-artifact-mismatch');
 const r=object(a.registration,'contract complete engine_generation source_owned_engine_generation world_generation frame_sequence_at_registration initialization_count world_establishment_count observer_local_instance_epoch diagnostic_owner_epoch handle source_clock clock_epoch frame_epoch restart_key context physical_same_world');
 need(r.contract==='basalt-trial-continuity-registration-v1'&&r.complete===true,'complete-creation-registration-required');
 generation(r.engine_generation);generation(r.source_owned_engine_generation);generation(r.world_generation);generation(r.observer_local_instance_epoch);generation(r.diagnostic_owner_epoch);
 need(r.frame_sequence_at_registration===0&&r.initialization_count===1&&r.world_establishment_count===0&&r.physical_same_world===null,'fresh-pre-frame-registration-required');
 for(const key of ['source_clock','clock_epoch','frame_epoch','restart_key'])need(text(r[key])===context[key],'registration-'+key);
 need(integer(r.handle,2147483647)===context.reactor_handle&&r.handle>0,'registration-handle');
 need(r.observer_local_instance_epoch===context.local_instance_epoch&&r.diagnostic_owner_epoch===context.diagnostic_owner_epoch,'registration-collector-epochs');
 object(r.context,'calibration_sha256 config_sha256 image_processing_identity');
 for(const key of ['calibration_sha256','config_sha256'])need(digest(r.context[key])===context[key],'registration-'+key);
 need(text(r.context.image_processing_identity)===context.image_processing_identity,'registration-processing');
 let sequence=BigInt('0');
 return Object.freeze({accept(rawInput:any,rawCurrentAdmission:any){
  const input=copyOwned(rawInput),currentAdmission=copyOwned(rawCurrentAdmission);
  same(currentAdmission,a,'current-producer-admission-or-module-instance-changed');
  const d=input.diagnosticOutput,i=input.currentInput,o=d.source_support_observer;
  const c=object(d.solver_continuity,'contract complete registration observer_local_instance_epoch diagnostic_owner_epoch consumed_raw_imu_ns phase source_emission_revision engine_generation source_owned_engine_generation module_identity_scope model_binding initialization_count world_establishment_count frame_sequence target_ns handle source_clock clock_epoch frame_epoch backup_trials accepted_trials restore_returned_trials exact_public_state_equal_restores largest_snapshot_bytes state_equality_scope full_frame_rollback physical_same_world physical_accuracy provider_recovery_authorized');
  need(c.contract===CERTIFICATE_CONTRACT&&c.complete===true,'missing-or-incomplete-certificate');same(c.registration,r,'creation-registration-changed');
  need(c.engine_generation===r.engine_generation&&c.source_owned_engine_generation===r.source_owned_engine_generation,'engine-generation-changed');
  need(c.initialization_count===1&&c.world_establishment_count===1,'reset-or-world-establishment-count');
  const next=generation(c.frame_sequence);need(next===sequence+BigInt('1'),'missing-duplicate-or-reversed-certificate-frame');
  need(c.phase==='sealed-post-optimize-and-marginalize-emission'&&c.source_emission_revision===0&&o.source_emission_revision===0,'certificate-phase-or-revision');
  for(const key of ['source_clock','clock_epoch','frame_epoch'])need(c[key]===i[key]&&c[key]===r[key]&&c[key]===o[key],'certificate-'+key);
  need(c.handle===r.handle&&c.handle===o.reactor_handle,'certificate-handle');
  need(c.observer_local_instance_epoch===r.observer_local_instance_epoch&&c.observer_local_instance_epoch===o.local_instance_epoch&&c.diagnostic_owner_epoch===r.diagnostic_owner_epoch&&c.diagnostic_owner_epoch===d.current_observation_reprojection?.diagnostic_owner_epoch,'certificate-collector-epochs');
  need(c.target_ns===i.target_ns&&c.target_ns===d.target_ns&&c.target_ns===o.target_ns,'certificate-target');clock(c.target_ns);
  need(c.consumed_raw_imu_ns===i.consumed_raw_imu_ns&&c.consumed_raw_imu_ns===d.consumed_imu_ns&&c.consumed_raw_imu_ns===o.consumed_raw_imu_ns,'certificate-consumed');clock(c.consumed_raw_imu_ns);
  need(c.module_identity_scope==='independently-owned-host-module-instance-required'&&c.model_binding==='immutable-loaded-model-of-this-registered-estimator','certificate-identity-scope');
  need(c.state_equality_scope==='current-and-linearized-poses-states-deltas-landmark-parameters-and-observations'&&c.full_frame_rollback===false&&c.physical_same_world===null&&c.physical_accuracy===null&&c.provider_recovery_authorized===false,'unsupported-certificate-authority');
  const backups=integer(c.backup_trials,64),accepted=integer(c.accepted_trials,64),restored=integer(c.restore_returned_trials,64),equal=integer(c.exact_public_state_equal_restores,64),bytes=integer(c.largest_snapshot_bytes,1048576);
  need(backups===accepted+restored&&restored===equal,'trial-restore-equality-accounting');need(backups?bytes>0:bytes===0,'snapshot-byte-accounting');
  need(typeof o.optimizer_begin?.attempted==='boolean','optimizer-attempted-required');
  if(o.optimizer_begin.attempted){const f=object(o.optimizer_finish);need(backups===integer(f.iterations,64)&&restored===integer(f.rejected_iterations,64),'optimizer-trial-counts');}
  else need(o.optimizer_finish===null&&backups===0,'warmup-has-no-trials');
  sequence=next;
  return {frameSequence:c.frame_sequence,sourceCertifiedTrialContinuity:true,fullFrameRollback:false,physicalSameWorld:null};
 }});
}
