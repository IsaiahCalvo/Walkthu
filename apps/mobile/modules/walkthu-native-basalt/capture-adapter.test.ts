// Authored async ports/metadata only. No NDK, ELF, sensor rows, pose qualification or GT.
import {it,expect} from "vitest";
import {createNativeProfile} from "../../../../experiments/native-worker-vio/profile.mjs";
import {prior,declaration,frame as oldFrame,initial,sample,stamp} from "../../../../experiments/native-worker-vio/fixtures.mjs";
import type {NativeCaptureFrame,NativeImuBatch} from "../../src/features/capture/indoor-capture-controller";
import type {NativeBasaltPort,NativeCompletion,NativeCreate,NativeGrayFrame,NativeWithdrawal} from "./index";
import {JNI_FACADE_SHA256,sha256Text,type NativeArtifactAdmission} from "./native-context";
import {bindNativeBasaltPort,NATIVE_BASALT_PROTOCOL,type NativeOwnedModule} from "./owned-port";
import {createNativeBasaltAsyncCapture,type NativeSourceOutput} from "./capture-adapter";
const H="a".repeat(64);
function fixture(){const p=prior(),d=declaration(),s=d.sessionEpoch;p.scope.cameraBindingEpoch=d.cameraBindingEpoch=`${s}:camera-binding`;p.scope.opticalFrameId=d.opticalFrameId=`${s}:logical-camera-output`;d.registration={epoch:`${s}:sensor-registrations`,accelerometerId:`${s}:registered-accelerometer`,gyroscopeId:`${s}:registered-gyroscope`};return createNativeProfile(p,d,"{}");}
function sourceFrame(p:ReturnType<typeof fixture>,ms:number):NativeCaptureFrame{const f=oldFrame(p);f.token="authored-capture-"+ms;f.sourceClock.value=stamp(ms);f.receiptClock.value=stamp(ms+1);f.metadataQualification.scope={...f.metadataQualification.scope,...p.cameraScope,sourceClock:{...f.sourceClock},sensorRegistrationEpoch:p.registration.epoch,accelerometerRegistrationId:p.registration.accelerometerId,gyroscopeRegistrationId:p.registration.gyroscopeId};return f as unknown as NativeCaptureFrame;}
function setup(options:{foreign?:boolean;late?:boolean;incompleteExit?:boolean}={}){
 const profile=fixture(),admission:NativeArtifactAdmission={kind:"android-ndk-native-batch/v1",abi:"x86_64",artifactSha256:H,sourceReceiptSha256:H,fullNdkLinkProofSha256:H,nativeRuntimeProofSha256:H,jniFacadeSha256:JNI_FACADE_SHA256};
 let id=0,now=0,creates=0,submits=0,closes=0,withdrawals=0,context:Record<string,unknown>={};const outputs:NativeSourceOutput[]=[];let subscriber:((e:NativeWithdrawal)=>void)|null=null;
 const response=(body:Record<string,unknown>):NativeCompletion=>{const raw=JSON.stringify(body);return{status:"completed",protocol:"walkthu-native-basalt-owned-port/v2",ownerLease:"authored-lease",owner:"authored-owner",processEpoch:"authored-process",requestId:String(++id),receiptAcknowledged:true,requestSha256:H,sourceProvenanceUtf8:null,nativeReplyUtf8:raw,nativeReplySha256:sha256Text(raw,1048576),nativeFailed:false,binderDeathObserved:false,processExitObserved:false,disposed:false,nativeQualified:false,hardwareQualified:false};};
 const port:NativeBasaltPort={
  async inspect(){return{status:"available",protocol:"walkthu-native-basalt-owned-port/v2",artifact:{artifactSha256:H,abi:"x86_64",bytes:4096,sourceReceiptSha256:H,identityScope:"extracted-regular-file-hash-not-package-or-mapped-page-attestation",androidRuntimeQualified:false,hardwareQualified:false},runtimeChecked:false,nativeQualified:false,hardwareQualified:false,metricPose:null};},
  async create(request:NativeCreate){creates++;context={...request.declaration,schema:"walkthu-owned-native-model-context/v1",trust_boundary:"owned-native-process-verified-model-copies",artifact_sha256:H,process_id:42,owner_token:"authored-cabi-owner",native_qualified:false,physical_accuracy:null,sensor_to_host_mapping:null,camera_imu_mapping_qualification:null,private_service_process_attestation:null,processing_qualification:null,elf_identity_scope:"dladdr-regular-file-image-hash-not-package-signature-or-mapped-pages-attestation",processing_hash_scope:"caller-declared-external-processing-source-not-runtime-code-attestation"};return response({status:"created",handle:1,native_context:context,continuity_registration:{complete:true,source_clock:request.declaration.source_clock,clock_epoch:request.declaration.clock_epoch,frame_epoch:request.declaration.frame_epoch,context:{calibration_sha256:request.declaration.calibration_sha256,config_sha256:request.declaration.config_sha256,image_processing_identity:request.declaration.image_processing_identity}},native_frontend:{status:"ready"},native_runtime_contract:"walkthu-native-jni-batch/v1",fresh_private_service_process_required:true});},
  async submit(f:NativeGrayFrame){submits++;const consumed=f.pairedGridSourceNs[f.pairedGridSourceNs.length-1];const own=options.foreign?{...context,clock_epoch:"foreign"}:context;const result=response({status:"emitted",native_qualified_position:false,metric_pose:null,consumed_imu_ns:consumed,diagnostic_output:{native_context:own,capture_id:f.captureId,target_ns:f.sourceNs,consumed_imu_ns:consumed,finite:true,revision:0,native_qualified_position:false,synthetic_support_eligible:false,source_clock:f.sourceClock,clock_epoch:f.clockEpoch,frame_epoch:f.frameEpoch,maximum_consumed_imu_gap_ns:"5000000",emission_steady_ns:"100",receipt_steady_ns:"101"}});if(options.late)now=901;return result;},
  async pump(){throw Error("unexpected authored pump");},
  async close(){closes++;return{...response({status:"destroyed"}),disposed:!options.incompleteExit,binderDeathObserved:true,processExitObserved:!options.incompleteExit};},
  withdraw(){withdrawals++;},onWithdrawal(fn){subscriber=fn;return{remove(){subscriber=null;}};}
 };
 const source=createNativeBasaltAsyncCapture({port,artifactAdmission:admission,processingImplementationSha256:H,deriveProfile:()=>profile,nowMs:()=>now,onDiagnostic:x=>{if(x)outputs.push(x);}});
 async function ready(){await source.processor.processFrame(sourceFrame(profile,10));for(let i=0;i<15;i++)await Promise.resolve();expect(source.snapshot().phase).toBe("ready");
  const b=initial();b.samples.push(sample("gyroscope",17,8),sample("accelerometer",20,9),sample("gyroscope",22,10),sample("accelerometer",25,11));
  for(const s of b.samples){s.registrationEpoch.value=profile.registration.epoch;s.registrationId.value=profile.registration[s.kind==="accelerometer"?"accelerometerId":"gyroscopeId"];}
  source.processor.processImu?.(b as unknown as NativeImuBatch);
 }
 return{source,profile,outputs,ready,port,admission,counters:()=>({creates,submits,closes,withdrawals}),foreignDeath(){subscriber?.({ownerLease:"old-lease",owner:"old-owner",processEpoch:"old-process",reason:"old-withdrawal",nativeQualified:false,metricPose:null});},death(){subscriber?.({ownerLease:"authored-lease",owner:"authored-owner",processEpoch:"authored-process",reason:"authored-binder-death",nativeQualified:false,metricPose:null});}};
}
it("has an actual async capture port, not a sync session.call",()=>{const x=setup();expect(typeof x.source.processor.processFrame).toBe("function");expect("call"in x.source).toBe(false);});
it("startup metadata frame is unadmitted",async()=>{const x=setup();const first=await x.source.processor.processFrame(sourceFrame(x.profile,10));expect(first.state).toBe("unknown");expect(x.counters().submits).toBe(0);for(let i=0;i<15;i++)await Promise.resolve();await x.source.close();});
it("correlates actual target/first-later consumed without pose promotion",async()=>{const x=setup();await x.ready();await x.source.processor.processFrame(sourceFrame(x.profile,20));expect(x.outputs).toHaveLength(1);expect(x.outputs[0].actualConsumedNs).toBe(stamp(22));expect(x.outputs[0].conditionalCandidate).toBeNull();expect((await x.source.close()).disposed).toBe(true);});
it("foreign emitted native context poisons without ABI close reentry",async()=>{const x=setup({foreign:true});await x.ready();await expect(x.source.processor.processFrame(sourceFrame(x.profile,20))).rejects.toThrow("correlation");expect(x.counters().withdrawals).toBe(1);await x.source.close();expect(x.counters().closes).toBe(0);});
it("late900ms completion withdraws even before its timer executes",async()=>{const x=setup({late:true});await x.ready();await expect(x.source.processor.processFrame(sourceFrame(x.profile,20))).rejects.toThrow("late");expect(x.outputs).toHaveLength(0);expect(x.counters().withdrawals).toBe(1);});
it("native destroy alone never proves process disposal",async()=>{const x=setup({incompleteExit:true});await x.ready();const result=await x.source.close();expect(result.nativeDestroyed).toBe(true);expect(result.disposed).toBe(false);expect(result.processExitObserved).toBe(false);});
it("service death withdraws immediately and no close ABI is entered",async()=>{const x=setup();await x.ready();x.death();expect(x.source.snapshot().phase).toBe("failed");await x.source.close();expect(x.counters().closes).toBe(0);});
it("missing native proof does not call native create",async()=>{const x=setup();const source=createNativeBasaltAsyncCapture({port:x.port,artifactAdmission:null,processingImplementationSha256:H,deriveProfile:()=>x.profile});expect(source.snapshot().phase).toBe("unavailable");expect(x.counters().creates).toBe(0);await source.close();});

it("stale previous-owner withdrawal cannot poison a new creation",async()=>{const x=setup();x.foreignDeath();await x.ready();expect(x.source.snapshot().phase).toBe("ready");expect((await x.source.close()).disposed).toBe(true);});

function stalledOwnedSource(stage:"inspect"|"create"){
 const fixture=setup();let reserves=0,creates=0,withdraws=0,closes=0;
 const native:NativeOwnedModule={protocol:()=>NATIVE_BASALT_PROTOCOL,
  inspect:()=>stage==="inspect"?new Promise<never>(()=>{}):fixture.port.inspect(),
  reserveOwner(){reserves++;return{status:"reserved",protocol:NATIVE_BASALT_PROTOCOL,ownerLease:"authored-stalled-lease"};},
  createOwned(){creates++;return new Promise<never>(()=>{});},
  submitOwned(){throw Error("unexpected authored submit");},pumpOwned(){throw Error("unexpected authored pump");},
  closeOwned(){closes++;throw Error("close must not reenter unknown create");},withdrawOwned(){withdraws++;},
  addListener(){return{remove(){throw Error("authored-listener-remove-failure");}};},
 };
 const source=createNativeBasaltAsyncCapture({port:bindNativeBasaltPort(native),artifactAdmission:fixture.admission,
  processingImplementationSha256:H,deriveProfile:()=>fixture.profile});
 return{source,profile:fixture.profile,counts:()=>({reserves,creates,withdraws,closes})};
}
it("actual adapter close settles a never-delivered inspection without native owner",async()=>{
 const x=stalledOwnedSource("inspect");await x.source.processor.processFrame(sourceFrame(x.profile,10));
 const result=await x.source.close();expect(result.disposed).toBe(false);expect(x.counts()).toEqual({reserves:0,creates:0,withdraws:0,closes:0});
});
it("actual adapter close cancels never-delivered create without close ABI reentry",async()=>{
 const x=stalledOwnedSource("create");await x.source.processor.processFrame(sourceFrame(x.profile,10));
 for(let i=0;i<15;i++)await Promise.resolve();expect(x.counts().creates).toBe(1);
 const result=await x.source.close();expect(result.disposed).toBe(false);expect(x.counts().withdraws).toBe(1);expect(x.counts().closes).toBe(0);
});
