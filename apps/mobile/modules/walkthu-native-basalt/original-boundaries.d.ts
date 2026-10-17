// SPDX-License-Identifier: MIT
// Types only for the exact pinned original JS exports. Unknown results stay runtime-validated.
type NativeOriginalProfile = import("../../../../experiments/native-worker-vio/profile.mjs").NativeProfile;
type NativeAuthoredReport<T> = {state:"reported";value:T;reason:string};
type NativeAuthoredSample = {
 kind:"accelerometer"|"gyroscope";timestampNs:string;receiptElapsedRealtimeNs:string;values:number[];
 unit:"m/s2"|"rad/s";gravityIncluded:boolean|null;accuracyRaw:number;coordinateFrame:string;
 registrationId:NativeAuthoredReport<string>;registrationEpoch:NativeAuthoredReport<string>;observationOrdinal:NativeAuthoredReport<number>;
};
type NativeAuthoredBatch = {sessionEpoch:string;token:string;samples:NativeAuthoredSample[];nativeDiagnostics:{
 droppedSamples:NativeAuthoredReport<string>;droppedBatchesForUnacknowledgedImu:NativeAuthoredReport<string>;
}};
type NativeAuthoredPrior = {
 status:"experimental-prior";reason:string;
 scope:{sessionEpoch:string;cameraBindingEpoch:string;opticalFrameId:string;opticalEpoch:string};
 calibration:{camera:{camera_type:"pinhole";intrinsics:{fx:number;fy:number;cx:number;cy:number}};resolution:number[];
 pixelConvention:string;restartKey:string;requiresRestartOnCalibrationChange:boolean};
 estimatorAdmission:false;sourceQualifiedHardware:false;nativeHardwareQualification:null;
};
type NativeAuthoredDeclaration = {
 kind:string;declarationId:string;worldEpoch:string;sessionEpoch:string;cameraBindingEpoch:string;opticalFrameId:string;opticalEpoch:string;
 acceptUnmeasuredPhysicalErrors:boolean;automaticFallback:boolean;
 clock:{kind:string;cameraSourceId:string;cameraSemantics:string;imuSourceId:string;timeOffsetNs:string;acceptUnmeasuredSynchronizationError:boolean};
 extrinsics:{kind:string;bodyAxes:string;bodyOrigin:string;acceptSelectedGyroRigidToBody:boolean;rotationCameraToBodyXyzw:number[];
 cameraPositionInBodyM:number[];acceptUnmeasuredRigidityAndLeverArm:boolean};
 imu:{kind:string;bodyAxes:string;updateRateHz:number;accelAffineParameters:number[];gyroAffineParameters:number[];accelNoiseStd:number[];
 gyroNoiseStd:number[];accelBiasStd:number[];gyroBiasStd:number[];acceptUnmeasuredNoiseAndBias:boolean};
 interpolation:{kind:string;bootstrapUnbracketed:string;maxSourceGapNs:string;maxFirstLaterLagNs:string};
 registration:{epoch:string;accelerometerId:string;gyroscopeId:string};
};
type NativeAuthoredClock = {id:string;epoch:string;value:string;unit:string;semantics:string;timestampSource:string|null};
type NativeAuthoredFrame = {
 token:string;sessionEpoch:string;frameId:string;frameEpoch:string;outputWidth:number;outputHeight:number;outputRowStride:number;
 pixelTransform:string;sourceClock:NativeAuthoredClock;receiptClock:NativeAuthoredClock;pixelsBase64:string;sourceDimensions:number[];
 cropRect:number[];sourceRowStride:number;sourcePixelStride:number;rotationDegreesToUpright:number;
 metadataQualification:{status:string;scope:Record<string,unknown>&{sourceClock:{value:string}};raw:{protocol:string}};
};
declare module "*native-worker-vio/fixtures.mjs" {
 export const BASE:bigint;
 export function stamp(ms:number):string;
 export function reported<T>(value:T):NativeAuthoredReport<T>;
 export function prior():NativeAuthoredPrior;
 export function declaration():NativeAuthoredDeclaration;
 export function sample(kind:"accelerometer"|"gyroscope",ms:number,ordinal:number,values?:number[]):NativeAuthoredSample;
 export function batch(samples:NativeAuthoredSample[]):NativeAuthoredBatch;
 export function initial():NativeAuthoredBatch;
 export function frame(profile:NativeOriginalProfile):NativeAuthoredFrame;
}
declare module "*native-worker-vio/frame.mjs" {
 export const PIXEL_TRANSFORM:"sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth));sourceY=top+floor((2*y+1)*cropHeight/(2*outputHeight));no-rotation";
 export function assertNativeFrame(profile:NativeOriginalProfile,frame:unknown):true;
}
declare module "*basalt-generic-native-worker/imu.mjs" {
 export function createImuSynchronizer(profile:NativeOriginalProfile):Readonly<{
  observeStartupImu(batch:unknown):unknown;imuLossState():unknown;importStartupWitness(value:unknown):void;
  bindRuntimeOwner(value:unknown):void;imuLossAdmission():unknown;ingest(batch:unknown):unknown;prepare(targetNs:string):unknown;
  commit(consumedNs:string):unknown;hasInitialPastGrid(targetNs:string):boolean;close():void;snapshot():unknown;
 }>;
}
declare module "*basalt-generic-native-worker/imu-loss-admission.mjs" {
 export function createImuLossAdmission(profile:NativeOriginalProfile):Readonly<{
  bindRuntimeOwner(value:unknown):void;runtimeOwner():unknown;observeStartup(batch:unknown):unknown;importWitness(value:unknown):void;
  preview(batch:unknown):object;commit(token:object):unknown;evidence():unknown;startupWitness():unknown;snapshot():unknown;close():void;
 }>;
 export function assertImuLossAdmissionEqual(a:unknown,b:unknown):void;
 export function imuLossEvidenceForViewer(admission:unknown,profile:NativeOriginalProfile):unknown;
 export function createImuLossAdmissionEqualityGuard():(a:unknown,b:unknown)=>void;
}
