// SPDX-License-Identifier: MIT
import type {NativeCompletion} from "../index";
import {NATIVE_BASALT_PROTOCOL} from "../owned-port";
import {exactNs,hash,label,object,same,sha256Text,type PreparedNativeModel} from "../native-context";
import {copyOwned,strictJson} from "../../../../../packages/shared/src/indoor/basalt-geometric-quality-packet";
import {NATIVE_BATCH_V2,NATIVE_BATCH_V2_FACADE_SHA256,NATIVE_BATCH_V2_LIBRARY} from "./protocol";
export {NATIVE_BATCH_V2,NATIVE_BATCH_V2_FACADE_SHA256,NATIVE_BATCH_V2_LIBRARY} from "./protocol";
import type {NativeWitnessV2Admission} from "./protocol";
export type {NativeWitnessV2Admission} from "./protocol";
export function assertV2Admission(value:NativeWitnessV2Admission|null):asserts value is NativeWitnessV2Admission{
 if(!value||value.kind!=="android-ndk-native-batch/v2"||!["x86_64","arm64-v8a"].includes(value.abi)||value.jniFacadeSha256!==NATIVE_BATCH_V2_FACADE_SHA256||value.libraryBasename!==NATIVE_BATCH_V2_LIBRARY)throw Error("independent-android-witness-v2-admission-required");
 for(const field of [value.artifactSha256,value.sourceReceiptSha256,value.fullNdkLinkProofSha256,value.nativeRuntimeProofSha256,value.frontendWitnessSourceProofSha256])hash(field);
}
export function inspectV2Admission(value:unknown,admission:NativeWitnessV2Admission|null):void{
 assertV2Admission(admission);
 if(!object(value)||!object(value.artifact)||value.status!=="available"||value.protocol!==NATIVE_BASALT_PROTOCOL||value.batchRuntimeContract!==NATIVE_BATCH_V2||value.jniFacadeSha256!==NATIVE_BATCH_V2_FACADE_SHA256||value.libraryBasename!==NATIVE_BATCH_V2_LIBRARY||value.runtimeChecked!==false||value.nativeQualified!==false||value.hardwareQualified!==false||value.metricPose!==null)throw Error("actual-witness-v2-inspection-required");
 const a=value.artifact;
 if(a.artifactSha256!==admission.artifactSha256||a.sourceReceiptSha256!==admission.sourceReceiptSha256||a.nativeRuntimeProofSha256!==admission.nativeRuntimeProofSha256||a.abi!==admission.abi||a.androidRuntimeQualified!==false||a.hardwareQualified!==false)throw Error("witness-v2-artifact-mismatch");
}
function own(value:unknown):Readonly<Record<string,unknown>>{
 const copied:unknown=copyOwned(value);if(!object(copied))throw Error("owned-native-v2-object");
 const freeze=(v:unknown):void=>{if(v&&typeof v==="object"){for(const x of Object.values(v))freeze(x);Object.freeze(v);}};freeze(copied);return copied;
}
export type NativeWitnessV2Owner=Readonly<{
 protocol:typeof NATIVE_BATCH_V2;artifact:NativeWitnessV2Admission;model:PreparedNativeModel;
 context:Readonly<Record<string,unknown>>;registration:Readonly<Record<string,unknown>>;resolution:readonly[number,number];
 ownerLease:string;owner:string;processEpoch:string;handle:number;creationReplySha256:string;
}>;
function record(value:unknown):Record<string,unknown>{if(!object(value))throw Error("native-v2-record");return value;}
/** Actual host completion ownership is checked before any CABI envelope/diagnostic is interpreted. */
export function ownV2Completion(owner:Pick<NativeWitnessV2Owner,"ownerLease"|"owner"|"processEpoch">,result:NativeCompletion,requestId:bigint):Record<string,unknown>{
 if(result.protocol!==NATIVE_BASALT_PROTOCOL||result.status!=="completed"||result.nativeFailed||!result.receiptAcknowledged||result.ownerLease!==owner.ownerLease||result.owner!==owner.owner||result.processEpoch!==owner.processEpoch||exactNs(result.requestId)!==requestId||result.nativeQualified!==false||result.hardwareQualified!==false)throw Error("native-v2-owner-request-failure");
 if(sha256Text(result.nativeReplyUtf8,1048576)!==hash(result.nativeReplySha256))throw Error("native-v2-reply-byte-hash");
 return record(strictJson(result.nativeReplyUtf8));
}
/** The independently prepared files/declaration and actual created reply must agree before frame0. */
export function ownV2Created(model:PreparedNativeModel,admission:NativeWitnessV2Admission,result:NativeCompletion):NativeWitnessV2Owner{
 assertV2Admission(admission);label(result.ownerLease);label(result.owner);label(result.processEpoch);
 const created=ownV2Completion(result,result,1n),c=own(created.native_context),r=own(created.continuity_registration);
 if(created.status!=="created"||created.native_runtime_contract!==NATIVE_BATCH_V2||created.fresh_private_service_process_required!==true||c.schema!=="walkthu-owned-native-model-context/v1"||c.trust_boundary!=="owned-native-process-verified-model-copies"||c.artifact_sha256!==admission.artifactSha256)throw Error("actual-native-v2-creation-required");
 if(c.elf_identity_scope!=="dladdr-regular-file-image-hash-not-package-signature-or-mapped-pages-attestation"||c.processing_hash_scope!=="caller-declared-external-processing-source-not-runtime-code-attestation"||!Number.isSafeInteger(c.process_id)||Number(c.process_id)<1||typeof c.owner_token!=="string"||! /^[0-9a-f]{32}$/.test(c.owner_token))throw Error("native-v2-process-identity-scope");
 for(const key of ["native_qualified","physical_accuracy","sensor_to_host_mapping","camera_imu_mapping_qualification","private_service_process_attestation","processing_qualification"])if(c[key]!== (key==="native_qualified"?false:null))throw Error("native-v2-physical-authority");
 for(const key of ["calibration_sha256","config_sha256","source_clock","clock_epoch","frame_epoch","source_vector_frame","image_processing_identity","processing_implementation_sha256","profile_restart_key"] as const)if(c[key]!==model.declaration[key])throw Error("native-v2-independent-model-scope");
 if(sha256Text(model.profile.files["calibration.json"])!==c.calibration_sha256||sha256Text(model.profile.files["config.json"])!==c.config_sha256)throw Error("native-v2-independent-model-bytes");
 const calibration=record(record(strictJson(model.profile.files["calibration.json"])).value0),resolution=model.profile.resolution;
 if(!same(calibration.resolution,[resolution])||resolution.length!==2||!Number.isSafeInteger(resolution[0])||resolution[0]<64||resolution[0]>320||!Number.isSafeInteger(resolution[1])||resolution[1]<64||resolution[1]>240)throw Error("native-v2-independent-calibration-dimensions");
 const handle=created.handle;
 if(typeof handle!=="number"||!Number.isSafeInteger(handle)||handle<1||r.handle!==handle||r.contract!=="basalt-trial-continuity-registration-v1"||r.complete!==true||r.frame_sequence_at_registration!==0||r.initialization_count!==1||r.world_establishment_count!==0||r.physical_same_world!==null||r.restart_key!==model.declaration.frame_epoch+":"+handle)throw Error("native-v2-fresh-registration");
 for(const key of ["engine_generation","source_owned_engine_generation","world_generation","observer_local_instance_epoch","diagnostic_owner_epoch"])if(exactNs(r[key])<1n)throw Error("native-v2-registration-generation");
 if(r.world_generation!==r.source_owned_engine_generation||!same(r.context,{calibration_sha256:c.calibration_sha256,config_sha256:c.config_sha256,image_processing_identity:c.image_processing_identity}))throw Error("native-v2-registration-model");
 for(const key of ["source_clock","clock_epoch","frame_epoch"])if(r[key]!==c[key])throw Error("native-v2-registration-clock");
 if(record(created.native_frontend).status!=="ready")throw Error("native-v2-frontend-not-created");
 return Object.freeze({protocol:NATIVE_BATCH_V2,artifact:Object.freeze({...admission}),model:own(model) as unknown as PreparedNativeModel,context:c,registration:r,resolution:Object.freeze([resolution[0],resolution[1]]) as readonly[number,number],ownerLease:result.ownerLease,owner:result.owner,processEpoch:result.processEpoch,handle,creationReplySha256:result.nativeReplySha256});
}
/** Portable current-emission joins from the reviewed native proof, without its
 * GNU/config15/320x240 admission. Authenticate before any strict provider row. */
export function authenticateV2Current(owner:NativeWitnessV2Owner,value:unknown,current:Readonly<{target_ns:string;capture_id:string;consumed_raw_imu_ns:string;capture_sequence:number}>):Record<string,unknown>{
 const d=record(value),q=record(d.solver_continuity),observer=record(d.source_support_observer),r=owner.registration,c=owner.context;
 if(!same(d.native_context,c)||!same(q.registration,r)||d.target_ns!==current.target_ns||d.capture_id!==current.capture_id||d.consumed_imu_ns!==current.consumed_raw_imu_ns)throw Error("native-v2-current-model-target-consumption");
 const target=exactNs(current.target_ns),consumed=exactNs(current.consumed_raw_imu_ns);
 if(consumed<=target||consumed>target+10000000n||q.contract!=="basalt-trial-continuity-v1"||q.complete!==true||q.phase!=="sealed-post-optimize-and-marginalize-emission"||q.source_emission_revision!==0||q.target_ns!==current.target_ns||exactNs(q.frame_sequence)!==BigInt(current.capture_sequence+1))throw Error("native-v2-current-continuity-target-sequence");
 if(q.initialization_count!==1||q.world_establishment_count!==1||q.handle!==r.handle||q.observer_local_instance_epoch!==r.observer_local_instance_epoch||q.diagnostic_owner_epoch!==r.diagnostic_owner_epoch||observer.local_instance_epoch!==r.observer_local_instance_epoch)throw Error("native-v2-current-registered-observer");
 for(const key of ["engine_generation","source_owned_engine_generation"])if(q[key]!==r[key])throw Error("native-v2-current-registered-engine");
 if(Object.prototype.hasOwnProperty.call(q,"world_generation")&&q.world_generation!==r.world_generation)throw Error("native-v2-current-registered-world");
 for(const key of ["source_clock","clock_epoch","frame_epoch"])if(d[key]!==c[key]||q[key]!==c[key])throw Error("native-v2-current-registered-clock");
 if(q.consumed_raw_imu_ns!==current.consumed_raw_imu_ns||d.revision!==0||d.native_qualified_position!==false||d.sensor_to_host_mapping!==null||d.physical_up_qualification!==null)throw Error("native-v2-current-no-physical-promotion");
 return d;
}
