// SPDX-License-Identifier: MIT
/// <reference path="./crypto-js-sha256.d.ts" />
import {NATIVE_BASALT_PROTOCOL} from "./owned-port";
import SHA256 from "crypto-js/sha256";
import { createNativeProfile, type NativeProfile } from "../../../../experiments/native-worker-vio/profile.mjs";
import type { NativeCompletion, NativeCreate, NativeInspection, NativeModelDeclaration, JsonValue } from "./index";

export const JNI_CAPTURE_PROTOCOL = "walkthu-android-native-basalt-async/v1" as const;
export const JNI_PROCESSING_ID = "current-native-floor-gray8/original-basalt-jni-batch/v1";
export const JNI_FACADE_SHA256 = "a423809fbc8c353137cd89fadb3639ae3eda6789b77c6ca87030271cc71fe0cb";
export const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
export function hash(value: unknown): string { if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) throw Error("native-sha256"); return value; }
export function label(value: unknown): string { if(typeof value!=="string" || !/^[ -~]{1,256}$/.test(value))throw Error("native-label");return value; }
export function exactNs(value: unknown): bigint { if(typeof value!=="string" || !/^(0|[1-9][0-9]{0,18})$/.test(value))throw Error("exact-native-ns");const n=BigInt(value);if(n>9223372036854775807n)throw Error("native-int64-overflow");return n; }
export function utf8(value: string, cap: number): Uint8Array {
  const bytes:number[]=[];
  for(let i=0;i<value.length;i++) {
    let c=value.charCodeAt(i);
    if(c>=0xd800&&c<=0xdbff){const next=value.charCodeAt(++i);if(!(next>=0xdc00&&next<=0xdfff))throw Error("noncanonical-utf8");c=0x10000+((c-0xd800)<<10)+(next-0xdc00);}
    else if(c>=0xdc00&&c<=0xdfff)throw Error("noncanonical-utf8");
    if(c<128)bytes.push(c);else if(c<2048)bytes.push(192|(c>>6),128|(c&63));else if(c<65536)bytes.push(224|(c>>12),128|((c>>6)&63),128|(c&63));else bytes.push(240|(c>>18),128|((c>>12)&63),128|((c>>6)&63),128|(c&63));
    if(bytes.length>cap)throw Error("native-utf8-cap");
  }
  return new Uint8Array(bytes);
}
export function sha256Text(value: string, cap=65536): string { utf8(value,cap);return hash(SHA256(value).toString()); }
export function base64(bytes: Uint8Array): string {
  const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";let out="";
  for(let i=0;i<bytes.length;i+=3){const a=bytes[i],b=bytes[i+1]??0,c=bytes[i+2]??0;out+=alphabet[a>>2]+alphabet[((a&3)<<4)|(b>>4)]+(i+1<bytes.length?alphabet[((b&15)<<2)|(c>>6)]:"=")+(i+2<bytes.length?alphabet[c&63]:"=");}
  return out;
}
export function jsonRecord(text: string, cap=1048576): Record<string,unknown> { utf8(text,cap);const v:unknown=JSON.parse(text);if(!object(v))throw Error("native-response-object");return v; }
export function same(a:unknown,b:unknown): boolean {
  const canonical=(v:unknown):unknown=>Array.isArray(v)?v.map(canonical):object(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
  return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
}
export type NativeArtifactAdmission=Readonly<{
  kind:"android-ndk-native-batch/v1"; abi:"arm64-v8a"|"x86_64"; artifactSha256:string;
  sourceReceiptSha256:string; fullNdkLinkProofSha256:string; nativeRuntimeProofSha256:string;
  jniFacadeSha256:typeof JNI_FACADE_SHA256;
}>;
export type PreparedNativeModel=Readonly<{
  profile:NativeProfile; request:NativeCreate; profileBinding:string; fullRestartKey:string;
  declaration:NativeModelDeclaration;
}>;
export interface ModelPreparationPort { prepare(profile:NativeProfile,processingSha256:string):PreparedNativeModel }
/** No native load. Exact original model texts and full restart key remain owned separately. */
export const modelPreparation:ModelPreparationPort={prepare(value,processingSha256){
  const reconstructed=createNativeProfile(value.cameraPrior,value.declaration,value.files["config.json"]);
  if(!same(value,reconstructed)||value.nativeQualified!==false||value.metricPose!==null||value.qualification!=="unqualified-source"||value.resolution[0]<64||value.resolution[1]<64||value.resolution[0]>320||value.resolution[1]>240)throw Error("native-current-profile");
  const imu=value.declaration.imu,clock=value.declaration.clock;
  if(!object(imu)||imu.bodyAxes!=="android-sensor-device"||!object(clock)||clock.timeOffsetNs!=="0"||clock.acceptUnmeasuredSynchronizationError!==true)throw Error("explicit-native-body-and-clock-model-required");
  const cal=value.files["calibration.json"],config=value.files["config.json"];
  const declaration:NativeModelDeclaration=Object.freeze({schema:"walkthu-native-jni-model-declaration/v1",
    source_clock:label(value.scope.source_clock),clock_epoch:label(value.scope.clock_epoch),frame_epoch:label(value.scope.frame_epoch),
    image_processing_identity:JNI_PROCESSING_ID,processing_implementation_sha256:hash(processingSha256),
    profile_restart_key:"native-restart-sha256:"+sha256Text(value.cameraRestartKey,16384),
    calibration_sha256:sha256Text(cal),config_sha256:sha256Text(config),source_vector_frame:"android-sensor-device",accel_unit:"m/s2",gyro_unit:"rad/s"});
  const provenance:Record<string,JsonValue>={authority:"caller-declared-current-profile-not-hardware-attestation",profileId:value.declarationId,
    profileRestartKey:value.cameraRestartKey,sourceClock:declaration.source_clock,clockEpoch:declaration.clock_epoch,frameEpoch:declaration.frame_epoch,
    calibrationSha256:declaration.calibration_sha256,configSha256:declaration.config_sha256,sourceToHostMapping:null};
  utf8(JSON.stringify(provenance),16384);
  return Object.freeze({profile:reconstructed,request:Object.freeze({calibrationBase64:base64(utf8(cal,65536)),configBase64:base64(utf8(config,65536)),declaration,sourceProvenance:provenance}),
    profileBinding:JSON.stringify(reconstructed),fullRestartKey:value.cameraRestartKey,declaration});
}};
export type NativeCreationOwner=Readonly<{artifact:NativeArtifactAdmission;context:Readonly<Record<string,unknown>>;
  ownerLease:string;owner:string;processEpoch:string;creationReplySha256:string;handle:unknown;model:PreparedNativeModel}>;
export function inspectNativeAdmission(inspection:NativeInspection,admission:NativeArtifactAdmission|null):asserts inspection is Extract<NativeInspection,{status:"available"}> {
  if(!admission||admission.kind!=="android-ndk-native-batch/v1"||admission.jniFacadeSha256!==JNI_FACADE_SHA256)throw Error("independent-android-native-proof-required");
  for(const k of [admission.artifactSha256,admission.sourceReceiptSha256,admission.fullNdkLinkProofSha256,admission.nativeRuntimeProofSha256])hash(k);
  if(inspection.status!=="available"||inspection.artifact.artifactSha256!==admission.artifactSha256||inspection.artifact.sourceReceiptSha256!==admission.sourceReceiptSha256||inspection.artifact.abi!==admission.abi||inspection.runtimeChecked!==false)throw Error("actual-native-artifact-admission-mismatch");
}
export function ownNativeCreated(model:PreparedNativeModel,admission:NativeArtifactAdmission,result:NativeCompletion):NativeCreationOwner {
  if(result.protocol!==NATIVE_BASALT_PROTOCOL||result.status!=="completed"||result.nativeFailed||!result.receiptAcknowledged||result.requestId!=="1"||result.nativeQualified!==false||result.hardwareQualified!==false)throw Error("native-create-not-fulfilled");
  hash(result.nativeReplySha256);if(sha256Text(result.nativeReplyUtf8,1048576)!==result.nativeReplySha256)throw Error("native-reply-byte-hash");
  const created=jsonRecord(result.nativeReplyUtf8),c=created.native_context;
  if(created.status!=="created"||created.native_runtime_contract!=="walkthu-native-jni-batch/v1"||created.fresh_private_service_process_required!==true||!object(c))throw Error("actual-native-creation-required");
  if(c.elf_identity_scope!=="dladdr-regular-file-image-hash-not-package-signature-or-mapped-pages-attestation"||c.processing_hash_scope!=="caller-declared-external-processing-source-not-runtime-code-attestation")throw Error("native-context-identity-scope");
  if(c.schema!=="walkthu-owned-native-model-context/v1"||c.trust_boundary!=="owned-native-process-verified-model-copies"||c.artifact_sha256!==admission.artifactSha256||c.native_qualified!==false)throw Error("native-context-role");
  for(const k of ["calibration_sha256","config_sha256","image_processing_identity","processing_implementation_sha256","profile_restart_key","source_clock","clock_epoch","frame_epoch","source_vector_frame"] as const)if(c[k]!==model.declaration[k])throw Error("native-created-model-scope");
  for(const k of ["physical_accuracy","sensor_to_host_mapping","camera_imu_mapping_qualification","private_service_process_attestation","processing_qualification"])if(c[k]!==null)throw Error("native-unqualified-authority");
  if(typeof c.process_id!=="number"||!Number.isSafeInteger(c.process_id)||c.process_id<1)throw Error("native-process-id");label(c.owner_token);label(result.ownerLease);label(result.owner);label(result.processEpoch);
  const registration=created.continuity_registration;
  if(!object(registration)||registration.complete!==true||!same(registration.context,{calibration_sha256:model.declaration.calibration_sha256,config_sha256:model.declaration.config_sha256,image_processing_identity:model.declaration.image_processing_identity}))throw Error("native-preframe-registration");
  for(const k of ["source_clock","clock_epoch","frame_epoch"] as const)if(registration[k]!==model.declaration[k])throw Error("native-registration-scope");
  if(typeof created.handle!=="number"||!Number.isSafeInteger(created.handle)||created.handle<1)throw Error("native-created-handle");
  const front=created.native_frontend;if(!object(front)||front.status!=="ready")throw Error("native-frontend-not-created");
  return Object.freeze({artifact:admission,context:Object.freeze(c),ownerLease:result.ownerLease,owner:result.owner,processEpoch:result.processEpoch,creationReplySha256:result.nativeReplySha256,handle:created.handle,model});
}
export function ownNativeReply(owner:NativeCreationOwner,result:NativeCompletion,requestId:bigint):Record<string,unknown> {
  if(result.protocol!==NATIVE_BASALT_PROTOCOL||result.ownerLease!==owner.ownerLease||result.owner!==owner.owner||result.processEpoch!==owner.processEpoch||exactNs(result.requestId)!==requestId||result.nativeQualified!==false||result.hardwareQualified!==false||!result.receiptAcknowledged||result.nativeFailed||result.status!=="completed")throw Error("native-owner-request-or-failed-response");
  if(sha256Text(result.nativeReplyUtf8,1048576)!==result.nativeReplySha256)throw Error("native-reply-byte-hash");return jsonRecord(result.nativeReplyUtf8);
}
