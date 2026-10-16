// SPDX-License-Identifier: MIT
// Maps verified actual creation + independently recorded PRECALL inputs; never fabricates a certificate.
import {copyOwned,clock,integer,need,digest,object,text} from '../../../packages/shared/src/indoor/basalt-geometric-quality-packet';
import {canonical} from '../certificate';
const equal=(a:any,b:any,why:string)=>need(canonical(a)===canonical(b),why);
/** Review must be a separately produced current-byte closure result, not a prepared
 * source proof renamed as an audit. The caller verifies the review file's own hash. */
export function mapActualAdmission(reviewInput:any,reviewSha:string,transportInput:any,profileInput:any){
 const review=copyOwned(reviewInput),transport=copyOwned(transportInput),p=copyOwned(profileInput);digest(reviewSha);
 need(review.schema==='walkthu-basalt-trial-continuity-compiled-closure-review-v1'&&review.status==='passed-current-byte-closure','actual-independent-byte-review-required');
 need(review.actual_build_passed===true&&review.actual_replay_passed===true&&review.all_dependencies_current===true&&review.baseline_byte_exact===true&&review.all1202_numerical_outputs_exact===true&&review.remaining_owned_count===0,'incomplete-build-or-replay-review');
 need(transport.schema==='basalt-continuity-host-registration-evidence-v1'&&transport.status==='actual-created-before-first-frame','actual-creation-before-data-required');
 text(transport.module_instance_token);const c=object(transport.actual_response);need(c.status==='created'&&c.handle===c.continuity_registration?.handle,'actual-create-handle');
 const r=object(c.continuity_registration);equal(transport.context,r.context,'transport-context-mismatch');
 const actual=object(review.profiles[p.label]);
 for(const k of ['artifact_sha256','host_sha256','producer_source_sha256'])need(digest(transport[k])===actual[k],'review-'+k);
 need(digest(transport.compiled_review_sha256)===actual.prepared_source_proof_sha256,'prepared-proof-lineage');
 need(actual.artifact_sha256===p.artifact_sha256&&actual.calibration_sha256===p.calibration_sha256&&actual.config_sha256===p.config_sha256&&actual.image_processing_identity===p.image_processing_identity,'independent-profile-model');
 need(r.context.calibration_sha256===p.calibration_sha256&&r.context.config_sha256===p.config_sha256&&r.context.image_processing_identity===p.image_processing_identity,'registered-loaded-model');
 for(const k of ['source_clock','clock_epoch','frame_epoch'])need(r[k]===p[k],'registered-independent-'+k);
 // Caller binds the separately hashed actual creation file into the independent review.
 need(digest(actual.creation_evidence_sha256)===p.creation_evidence_sha256,'creation-evidence-file-pin');
 return {schema:'walkthu-basalt-trial-continuity-admission-v1',status:'independently-verified-current-artifact',module_instance_token:transport.module_instance_token,artifact_sha256:transport.artifact_sha256,host_sha256:transport.host_sha256,producer_source_sha256:transport.producer_source_sha256,compiled_closure_review_sha256:reviewSha,registration:r};
}
/** latestImuNs/camera come from the independently sealed PRECALL ABI stream, not the
 * emitted certificate or pose. No receipt clock is recast as acquisition time. */
export function mapActualCurrent(rowInput:any,index:number,cameraInput:any,latestImuNs:any,contextInput:any){
 const row=copyOwned(rowInput),camera=copyOwned(cameraInput),c=copyOwned(contextInput);integer(index,600);
 need(row.source_index===index&&row.source_context_basis?.kind==='sealed-original-profile-row-not-new-acquisition','sealed-source-index');digest(row.source_context_basis.raw_sha256);
 const s=object(row.sealed_source_context),i=object(s.input);need(i.source_camera_index===index,'source-camera-index');
 need(camera.action==='camera'&&camera.source_valid===true&&camera.capture_id==='room1-cam0-'+index&&camera.source_ns===i.source_ns,'actual-camera-target-capture');clock(camera.source_ns);
 need(camera.handle===c.reactor_handle,'actual-camera-handle');for(const key of ['source_clock','clock_epoch','frame_epoch'])need(camera[key]===c[key],'actual-camera-'+key);
 need(Array.isArray(camera.observations)&&camera.observations.length===1&&Array.isArray(s.observations),'actual-mono-observations');equal(camera.observations[0],s.observations,'actual-ordered-camera-observations');
 need(Array.isArray(i.imu)&&i.imu.length>0&&i.imu.length<=32,'bounded-original-raw-IMU');clock(latestImuNs);
 need(i.available_source_ns===latestImuNs&&i.imu[i.imu.length-1].source_ns===latestImuNs&&clock(latestImuNs)>clock(camera.source_ns),'independent-first-later-IMU-envelope');
 let prior:bigint|null=null;for(const v of i.imu){const t=clock(v.source_ns);need(prior===null||t>prior,'raw-IMU-order');prior=t;}
 const ids=camera.observations[0].map((v:any)=>{need(Array.isArray(v)&&v.length===3&&typeof v[1]==='number'&&Number.isFinite(v[1])&&typeof v[2]==='number'&&Number.isFinite(v[2]),'actual-camera-key');return integer(v[0],2147483647);});need(new Set(ids).size===ids.length,'duplicate-source-camera-id');
 return {owner_token:c.owner_token,target_ns:camera.source_ns,capture_id:camera.capture_id,capture_sequence:index,consumed_raw_imu_ns:latestImuNs,source_clock:c.source_clock,clock_epoch:c.clock_epoch,frame_epoch:c.frame_epoch,camera_keys:[ids]};
}
export function contextFromActualAdmission(admissionInput:any,profileInput:any){
 const a=copyOwned(admissionInput),p=copyOwned(profileInput),r=a.registration;
 need(Array.isArray(p.camera_resolutions)&&p.camera_resolutions.length===1,'explicit-mono-resolution');
 for(const size of p.camera_resolutions){need(Array.isArray(size)&&size.length===2&&size.every((v:any)=>integer(v,8192)>0),'actual-model-resolution');}
 return {owner_token:a.module_instance_token,artifact_sha256:a.artifact_sha256,calibration_sha256:p.calibration_sha256,config_sha256:p.config_sha256,image_processing_identity:p.image_processing_identity,source_clock:p.source_clock,clock_epoch:p.clock_epoch,frame_epoch:p.frame_epoch,local_instance_epoch:r.observer_local_instance_epoch,diagnostic_owner_epoch:r.diagnostic_owner_epoch,reactor_handle:r.handle,restart_key:r.restart_key,camera_resolutions:p.camera_resolutions};
}
