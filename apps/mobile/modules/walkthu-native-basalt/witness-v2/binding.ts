// SPDX-License-Identifier: MIT
import type {NativeCaptureFrame} from "../../../src/features/capture/indoor-capture-controller";
import type {NativeProfile} from "../../../../../experiments/native-worker-vio/profile.mjs";
import {PIXEL_TRANSFORM,assertNativeFrame} from "../../../../../experiments/native-worker-vio/frame.mjs";
import {base64,exactNs,modelPreparation,same,utf8,type PreparedNativeModel} from "../native-context";
import {ownPackedGray} from "./gray";
import type {ExpectedFrame} from "./proof";
import type {NativeWitnessV2Owner} from "./context";
import {copyOwned} from "../../../../../packages/shared/src/indoor/basalt-geometric-quality-packet";
function currentFrame(frame:NativeCaptureFrame,profile:NativeProfile){
 const m=frame.metadataQualification?.scope,s=frame.sessionEpoch;
 if(!m||m.sessionEpoch!==s||m.cameraBindingEpoch!==`${s}:camera-binding`||m.opticalFrameId!==`${s}:logical-camera-output`||m.opticalEpoch!==frame.frameEpoch||m.frameId!==frame.frameId||m.frameEpoch!==frame.frameEpoch||m.sensorRegistrationEpoch!==`${s}:sensor-registrations`||m.accelerometerRegistrationId!==`${s}:registered-accelerometer`||m.gyroscopeRegistrationId!==`${s}:registered-gyroscope`)throw Error("independently-current-native-metadata-required");
 for(const k of ["id","epoch","value","unit","semantics"] as const)if(m.sourceClock[k]!==frame.sourceClock[k])throw Error("current-native-source-clock");
 if(frame.sessionEpoch!==profile.sessionEpoch||frame.frameEpoch!==profile.cameraScope.opticalEpoch||frame.outputWidth!==profile.resolution[0]||frame.outputHeight!==profile.resolution[1]||frame.outputRowStride!==frame.outputWidth||frame.pixelTransform!==PIXEL_TRANSFORM)throw Error("native-current-frame-model-or-sampler");
 if(frame.sourceClock.id!=="android-camera-imageinfo"||frame.sourceClock.epoch!==s||frame.sourceClock.unit!=="ns"||frame.sourceClock.semantics!=="api-image-timestamp"||frame.sourceClock.timestampSource!=="api-reported-realtime"||frame.receiptClock.id!=="android-elapsed-realtime"||frame.receiptClock.epoch!==s||frame.receiptClock.unit!=="ns"||frame.receiptClock.semantics!=="receipt-only"||exactNs(frame.sourceClock.value)<1n||exactNs(frame.receiptClock.value)<exactNs(frame.sourceClock.value))throw Error("native-raw-clock-evidence");
 assertNativeFrame(profile,{token:frame.token,frameId:frame.frameId,frameEpoch:frame.frameEpoch,width:frame.outputWidth,height:frame.outputHeight,rowStride:frame.outputRowStride,
  base64:frame.pixelsBase64,sourceClock:frame.sourceClock,receiptClock:frame.receiptClock,pixelTransform:frame.pixelTransform,sourceDimensions:frame.sourceDimensions,cropRect:frame.cropRect,
  sourceRowStride:frame.sourceRowStride,sourcePixelStride:frame.sourcePixelStride,rotationDegreesToUpright:frame.rotationDegreesToUpright,metadata:frame.metadataQualification,cameraRestartKey:profile.cameraRestartKey});
 if(typeof frame.pixelsBase64!=="string"||frame.pixelsBase64.length!==4*Math.ceil(frame.outputWidth*frame.outputHeight/3))throw Error("native-owned-gray-required");
}
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
/** Bounded canonical binary decode. Never routes image bytes through UTF8. */
export function decodeGrayBase64(value:string):Uint8Array{
 if(typeof value!=="string"||value.length<4||value.length>409600||value.length%4!==0||! /^[A-Za-z0-9+/]*={0,2}$/.test(value))throw Error("native-v2-canonical-base64");
 const padding=value.endsWith("==")?2:value.endsWith("=")?1:0;
 const bytes=new Uint8Array(value.length/4*3-padding);let cursor=0;
 for(let i=0;i<value.length;i+=4){const a=alphabet.indexOf(value[i]),b=alphabet.indexOf(value[i+1]),c=value[i+2]==="="?0:alphabet.indexOf(value[i+2]),d=value[i+3]==="="?0:alphabet.indexOf(value[i+3]);
  if(a<0||b<0||c<0||d<0)throw Error("native-v2-base64-alphabet");
  bytes[cursor++]=(a<<2)|(b>>4);if(cursor<bytes.length)bytes[cursor++]=((b&15)<<4)|(c>>2);if(cursor<bytes.length)bytes[cursor++]=((c&3)<<6)|d;
 }
 if(base64(bytes)!==value)throw Error("native-v2-noncanonical-base64-padding");return bytes;
}
export const V2_IMAGE_PROCESSING_ID="current-native-floor-gray8/original-basalt-jni-batch/v2" as const;
/** Original current-native model preparation, with only a separately named batch protocol. */
export function prepareV2Model(profile:NativeProfile,processingSha256:string):PreparedNativeModel{
 const original=modelPreparation.prepare(profile,processingSha256);
 const declaration=Object.freeze({...original.declaration,image_processing_identity:V2_IMAGE_PROCESSING_ID});
 const request=Object.freeze({...original.request,declaration});
 return Object.freeze({...original,declaration,request});
}
/** Source clock/order evidence is fatal even before a model exists. Missing
 * calibration/profile metadata may wait, but cannot disguise a bad raw clock. */
export function assertV2StartupClock(frame:NativeCaptureFrame):void{
 const s=frame.sessionEpoch;
 if(frame.sourceClock.id!=="android-camera-imageinfo"||frame.sourceClock.epoch!==s||frame.sourceClock.unit!=="ns"||frame.sourceClock.semantics!=="api-image-timestamp"||frame.sourceClock.timestampSource!=="api-reported-realtime"||frame.receiptClock.id!=="android-elapsed-realtime"||frame.receiptClock.epoch!==s||frame.receiptClock.unit!=="ns"||frame.receiptClock.semantics!=="receipt-only"||exactNs(frame.sourceClock.value)<1n||exactNs(frame.receiptClock.value)<exactNs(frame.sourceClock.value))throw Error("native-raw-clock-evidence");
}
export function prepareCurrentV2Model(frame:NativeCaptureFrame,processingSha256:string,deriveProfile:(frame:NativeCaptureFrame)=>NativeProfile):PreparedNativeModel{
 const profile=deriveProfile(frame);currentFrame(frame,profile);return prepareV2Model(profile,processingSha256);
}
function deepFreeze<T>(value:T):T{if(value&&typeof value==="object"){for(const child of Object.values(value))deepFreeze(child);Object.freeze(value);}return value;}
export type BoundV2Frame=Readonly<{expected:ExpectedFrame;grayBase64:string;rawCamera:Readonly<Omit<NativeCaptureFrame,"pixelsBase64">>}>;
/** Synchronous private copy before any submit/await. No byte array escapes this function.
 * The source-strided immutable string submitted is encoded from the same owned bytes
 * whose packed rows were hashed; caller mutation cannot change either witness. */
export function bindV2Frame(input:NativeCaptureFrame,owner:NativeWitnessV2Owner,ordinal:number,deriveProfile:(frame:NativeCaptureFrame)=>NativeProfile):BoundV2Frame{
 const serialized=JSON.stringify(input);utf8(serialized,524288);
 const frame=JSON.parse(serialized) as NativeCaptureFrame;
 const profile=deriveProfile(frame);currentFrame(frame,profile);
 const model=prepareV2Model(profile,owner.model.declaration.processing_implementation_sha256);
 if(!same(model,owner.model))throw Error("native-v2-current-model-change-requires-new-process");
 if(!Number.isSafeInteger(ordinal)||ordinal<0||ordinal>2147483647)throw Error("native-v2-frame-sequence");
 const privateSource=decodeGrayBase64(frame.pixelsBase64!);
 const packed=ownPackedGray(privateSource,frame.outputWidth,frame.outputHeight,frame.outputRowStride);
 const expected=deepFreeze({context:copyOwned(owner.context) as unknown,registration:copyOwned(owner.registration) as unknown,sourceNs:frame.sourceClock.value,captureId:frame.token,ordinal,width:frame.outputWidth,height:frame.outputHeight,sourceStride:frame.outputRowStride,ownedPackedGraySha256:packed.sha256});
 const ownedGrayBase64=base64(privateSource);
 const {pixelsBase64:excluded,...rawCamera}=frame;void excluded;
 return deepFreeze({expected,grayBase64:ownedGrayBase64,rawCamera});
}
