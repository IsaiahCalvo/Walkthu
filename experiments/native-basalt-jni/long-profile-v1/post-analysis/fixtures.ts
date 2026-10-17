// SPDX-License-Identifier: MIT
// AUTHORED metadata only. Not an actual native creation, image, device or dataset.
import {createHash} from 'node:crypto';
import {setup,emission} from '/workspace/scratch/indoor-runtime/experiments/basalt-accepted-budget-policy/fixtures';
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
export function authored(){
 const original=setup(15),calibration=JSON.stringify({value0:{resolution:[[320,240]]}}),config=(original.options.files as Record<string,string>)['config.json'];
 const declaration={schema:'walkthu-native-jni-model-declaration/v1',...original.scope,source_vector_frame:'authored-IMU-frame',image_processing_identity:'authored320-processing',processing_implementation_sha256:'e'.repeat(64),profile_restart_key:'authored-GNU-profile',calibration_sha256:sha(calibration),config_sha256:sha(config),accel_unit:'m/s2',gyro_unit:'rad/s'};
 const context={...declaration,schema:'walkthu-owned-native-model-context/v1',trust_boundary:'owned-native-process-verified-model-copies',artifact_sha256:'a'.repeat(64),process_id:123,owner_token:'1'.repeat(32),native_qualified:false,physical_accuracy:null,sensor_to_host_mapping:null,camera_imu_mapping_qualification:null,private_service_process_attestation:null,elf_identity_scope:'dladdr-regular-file-image-hash-not-package-signature-or-mapped-pages-attestation',processing_qualification:null,processing_hash_scope:'caller-declared-external-processing-source-not-runtime-code-attestation'};
 const registration={...original.registration,context:{calibration_sha256:declaration.calibration_sha256,config_sha256:declaration.config_sha256,image_processing_identity:declaration.image_processing_identity}};
 const created={status:'created',native_runtime_contract:'walkthu-native-jni-batch/v1',fresh_private_service_process_required:true,native_context:context,continuity_registration:registration};
 const admission={created,creation:structuredClone(created),declaration,calibration,config,elfSha256:context.artifact_sha256,actualProcessId:123};
 const frame=(index:number)=>{const v=emission(original,index);delete v.diagnosticOutput.generic_context;v.diagnosticOutput.native_context=structuredClone(context);v.diagnosticOutput.solver_continuity.registration=structuredClone(registration);return v;};
 const retirement=(index:number)=>({status:'destroyed',continuity_retirement:{retired:true,complete:true,eof_finished:true,pending_camera_discarded:false,registration:structuredClone(registration),last_target_ns:frame(index).diagnosticOutput.target_ns,last_frame_sequence:String(index+1)}});
 return {admission,frame,retirement};
}
