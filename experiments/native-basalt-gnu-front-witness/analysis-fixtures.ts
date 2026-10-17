// SPDX-License-Identifier: MIT
// AUTHORED DTOs only. No real native creation, image, vector or dataset read.
import {createHash} from 'node:crypto';
import {authored} from '/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/long-profile-v1/post-analysis/fixtures';
import {phase} from '/workspace/scratch/indoor-runtime/experiments/basalt-native-quality/fixtures';

const sha=(v:string)=>createHash('sha256').update(v).digest('hex');
export function authoredStream(options:{retireAt?:number;mutate?:(index:number,d:any)=>void;mutatePump?:(index:number,envelope:any)=>void;missingClose?:boolean}={}){
 const base=authored(),admission=base.admission;
 admission.created.native_runtime_contract='walkthu-native-jni-batch/v2';admission.creation=structuredClone(admission.created);
 const gray='b'.repeat(64),caseSha256='c'.repeat(64);
 const frames=Array.from({length:601},(_,index)=>{const d=base.frame(index).diagnosticOutput;return{ordinal:index,source_valid:true,width:320,height:240,row_stride:320,source_ns:d.target_ns,capture_id:d.capture_id,gray:{path:'/authored/no-image-read',bytes:76800,sha256:gray},paired_grid:[],pump_batches:[[[d.consumed_imu_ns,0,0,0,0,0,0]]]};});
 const fixture={schema:'walkthu-native-core-case/v1',derivation:{source_kind:'AUTHORED-no-native-data'},frames};
 const call=(action:string,response:unknown)=>({protocol:'walkthu-gnu-native-frontend-v2-consumer/v1',action,abi_code:0,response,Android_executed:false,native_qualified:false});
 async function* records(){
  yield {protocol:'walkthu-gnu-native-frontend-v2-consumer/v1',input_case_sha256:caseSha256,input_derivation:fixture.derivation,expected_frames:601};
  yield call('create',admission.created);yield call('creation',admission.creation);
  for(let index=0;index<601;index++){
   const d=base.frame(index).diagnosticOutput,c=admission.created.native_context,r=admission.created.continuity_registration,p=d.current_observation_reprojection;
   Object.assign(p,{calibration_sha256:c.calibration_sha256,config_sha256:c.config_sha256,image_processing_identity:c.image_processing_identity,restart_key:r.restart_key});
   for(const name of ['pre','post'])for(const key of p[name].keys){key.calibrated_width=320;key.calibrated_height=240;}
   if(index===options.retireAt){for(const key of p.post.keys){key.norm_px=2;key.squared_error_px2=4;}p.post=phase(p.post.keys);}
   options.mutate?.(index,d);
   const affine=JSON.stringify(Array.from({length:30},(_,id)=>[id,[1,0,0,1,2,3]]));
   const body={schema:'walkthu-native-prebackend-frontend-witness/v2',phase:'after-frontend-before-backend-camera-enqueue',native_context:c,registration:r,source_ns:frames[index].source_ns,capture_id:frames[index].capture_id,ordinal:index,resolution:[320,240],source_row_stride:320,source_valid:true,owned_gray_layout:'packed-row-major-original-row-order',owned_gray_bytes:76800,owned_gray_sha256:gray,affine_layout:'Eigen-SE2-2x3-column-major; xy indices4,5',affines_utf8:affine,affines_sha256:sha(affine),camera_keys:[Array.from({length:30},(_,id)=>id)],frontend_and_backend_artifact_sha256:c.artifact_sha256,source_artifact_scope:'same-loaded-ELF-file-image; exact-source-closure-in-separate-build-receipt',native_qualified:false,physical_accuracy:null};
   const text=JSON.stringify(body),witness={body_utf8:text,sha256:sha(text)};
   yield call('submit',{protocol:'walkthu-native-jni-batch/v2',backend_reply:{status:'waiting-imu'},frontend_witness:witness});
   const pump={protocol:'walkthu-native-jni-batch/v2',backend_reply:{status:'emitted',diagnostic_output:d},frontend_witness:structuredClone(witness)};
   options.mutatePump?.(index,pump);yield call('pump',pump);
  }
  if(!options.missingClose)yield call('close',base.retirement(600));
  yield {protocol:'walkthu-gnu-native-frontend-v2-consumer/v1',status:'completed-ABI-calls-only',submitted_frames:601,Android_executed:false,native_qualified:false};
 }
 const {created:_created,creation:_creation,...independent}=admission;
 return {fixture,caseSha256,admission:independent,records};
}
