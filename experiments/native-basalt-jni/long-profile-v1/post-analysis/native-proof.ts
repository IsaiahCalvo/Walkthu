// SPDX-License-Identifier: MIT
// GNU file/creation/current/retirement admission. No WASI identity or physical authority.
import {createHash} from 'node:crypto';
import {copyOwned,object,need,integer,clock,text,digest,type JsonRecord} from '/workspace/scratch/indoor-runtime/packages/shared/src/indoor/basalt-geometric-quality-packet';
export const canonical=(v:any):string=>JSON.stringify(v&&typeof v==='object'?(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))]))):v);
export const same=(a:unknown,b:unknown,reason:string)=>need(canonical(a)===canonical(b),reason);
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const generation=(v:unknown)=>need(clock(v)>0n,'positive-native-observer-generation');
export type Admission=Readonly<{created:unknown;creation:unknown;declaration:unknown;calibration:string;config:string;elfSha256:string;actualProcessId:number}>;
export function createGNUProof(input:Admission){
 const created=object(copyOwned(input.created)),creation=copyOwned(input.creation),declaration=object(copyOwned(input.declaration));
 same(created,creation,'exact-preframe-creation-witness');need(created.status==='created'&&created.native_runtime_contract==='walkthu-native-jni-batch/v1'&&created.fresh_private_service_process_required===true,'actual-native-preframe-create');
 const c=object(created.native_context),r=object(created.continuity_registration);digest(input.elfSha256);
 need(c.schema==='walkthu-owned-native-model-context/v1'&&c.trust_boundary==='owned-native-process-verified-model-copies'&&c.artifact_sha256===input.elfSha256,'actual-GNU-file-image-context');
 need(integer(c.process_id)===integer(input.actualProcessId)&&input.actualProcessId>0,'actual-consumer-process-id');
 need(typeof c.owner_token==='string'&&/^[0-9a-f]{32}$/.test(c.owner_token),'native-private-owner-token');
 for(const key of ['native_qualified','physical_accuracy','sensor_to_host_mapping','camera_imu_mapping_qualification','private_service_process_attestation','processing_qualification'])need(c[key]===(key==='native_qualified'?false:null),'no-native-or-physical-promotion');
 need(c.elf_identity_scope==='dladdr-regular-file-image-hash-not-package-signature-or-mapped-pages-attestation'&&c.processing_hash_scope==='caller-declared-external-processing-source-not-runtime-code-attestation','actual-limited-identity-scopes');
 need(declaration.schema==='walkthu-native-jni-model-declaration/v1'&&declaration.accel_unit==='m/s2'&&declaration.gyro_unit==='rad/s','independent-native-model-declaration');
 for(const key of ['source_clock','clock_epoch','frame_epoch','source_vector_frame','image_processing_identity','processing_implementation_sha256','profile_restart_key','calibration_sha256','config_sha256']){text(declaration[key]);need(c[key]===declaration[key],'independent-declaration-'+key);}
 need(hash(input.calibration)===digest(c.calibration_sha256)&&hash(input.config)===digest(c.config_sha256),'actual-owned-model-byte-hashes');
 const cal=object(JSON.parse(input.calibration)),cfg=object(JSON.parse(input.config));
 need(cfg.value0?.['config.vio_max_iterations']===15,'same-independent-config15');
 const resolutions=copyOwned(cal.value0?.resolution);same(resolutions,[[320,240]],'same-measured320x240-model');
 need(r.contract==='basalt-trial-continuity-registration-v1'&&r.complete===true&&r.frame_sequence_at_registration===0&&r.initialization_count===1&&r.world_establishment_count===0&&r.physical_same_world===null,'fresh-actual-registration');
 for(const k of ['engine_generation','source_owned_engine_generation','world_generation','observer_local_instance_epoch','diagnostic_owner_epoch'])generation(r[k]);
 need(r.world_generation===r.source_owned_engine_generation&&integer(r.handle,2147483647)>0&&r.restart_key===c.frame_epoch+':'+r.handle,'registered-source-world-and-handle');
 for(const k of ['source_clock','clock_epoch','frame_epoch'])need(r[k]===c[k],'registered-scope');
 same(r.context,{calibration_sha256:c.calibration_sha256,config_sha256:c.config_sha256,image_processing_identity:c.image_processing_identity},'registered-model');
 let next=0,retired=false,lastTarget:string|null=null;
 const checkCurrent=(value:unknown,expected:Readonly<{target:string;capture:string;consumed:string}>)=>{
  need(!retired,'GNU-proof-retired');const d=object(copyOwned(value)),q=object(d.solver_continuity),observer=object(d.source_support_observer);
  same(d.native_context,c,'unchanged-actual-native-context');same(q.registration,r,'unchanged-registration');
  need(d.target_ns===expected.target&&d.capture_id===expected.capture&&d.consumed_imu_ns===expected.consumed,'independent-case-target-capture-consumed');
  need(clock(expected.consumed)>clock(expected.target)&&clock(expected.consumed)-clock(expected.target)<=10000000n,'actual-strictly-later-consumption');
  need(lastTarget===null||clock(expected.target)>clock(lastTarget),'chronological-complete-source-prefix');
  need(q.contract==='basalt-trial-continuity-v1'&&q.complete===true&&q.phase==='sealed-post-optimize-and-marginalize-emission'&&q.source_emission_revision===0&&q.target_ns===expected.target&&clock(q.frame_sequence)===BigInt(next+1),'current-continuity-target-sequence');
  need(q.initialization_count===1&&q.world_establishment_count===1&&q.handle===r.handle&&q.observer_local_instance_epoch===r.observer_local_instance_epoch&&q.diagnostic_owner_epoch===r.diagnostic_owner_epoch,'single-owned-initialization-and-world');
  need(observer.local_instance_epoch===r.observer_local_instance_epoch,'current-observer-is-actual-registered-instance');
  for(const k of ['engine_generation','source_owned_engine_generation'])need(q[k]===r[k],'same-actual-engine');
  if(Object.hasOwn(q,'world_generation'))need(q.world_generation===r.world_generation,'optional-world-generation');
  for(const k of ['source_clock','clock_epoch','frame_epoch'])need(d[k]===c[k]&&q[k]===c[k],'current-native-source-scope');
  need(q.consumed_raw_imu_ns===expected.consumed&&d.revision===0&&d.native_qualified_position===false&&d.sensor_to_host_mapping===null&&d.physical_up_qualification===null,'current-consumption-and-no-physical-promotion');
  next++;lastTarget=expected.target;return d;
 };
 const close=(value:unknown)=>{
  need(!retired&&next>0,'actual-once-drained-close');const v=object(copyOwned(value)),q=object(v.continuity_retirement);
  need(v.status==='destroyed'&&q.retired===true&&q.complete===true&&q.eof_finished===true&&q.pending_camera_discarded===false,'actual-drained-native-retirement');
  same(q.registration,r,'retirement-same-owner');need(q.last_target_ns===lastTarget&&clock(q.last_frame_sequence)===BigInt(next),'retirement-exact-final-prefix');retired=true;
 };
 return {context:c,registration:r,resolutions:resolutions as [number,number][],checkCurrent,close,count:()=>next};
}
