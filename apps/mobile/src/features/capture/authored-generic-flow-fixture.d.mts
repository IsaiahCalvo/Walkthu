import type {NativeProfile} from '../../../../../experiments/native-worker-vio/profile.mjs';
import type {NativeCaptureFrame,NativeImuBatch} from './indoor-capture-controller';
export function createAuthoredGenericFlowCase(config:string,width:number,height:number):Readonly<{profile:NativeProfile;first:NativeCaptureFrame;second:NativeCaptureFrame;batchA:NativeImuBatch;batchB:NativeImuBatch;input:Readonly<{acceptImu(batch:NativeImuBatch):void;prepareFrame(frame:NativeCaptureFrame):unknown;complete(result:unknown):void;close():void}>}>;
