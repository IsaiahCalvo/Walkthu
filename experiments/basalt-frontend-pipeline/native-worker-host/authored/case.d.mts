import type {NativeProfile} from '../../../native-worker-vio/profile.mjs';
import type {NativeCaptureFrame,NativeImuBatch} from '../../../../apps/mobile/src/features/capture/indoor-capture-controller';
export function createAuthoredNativeFlowCase(config:string,width:number,height:number):Readonly<{profile:NativeProfile;first:NativeCaptureFrame;second:NativeCaptureFrame;batchA:NativeImuBatch;batchB:NativeImuBatch;input:Readonly<{acceptImu(batch:NativeImuBatch):void;prepareFrame(frame:NativeCaptureFrame):unknown;complete(result:unknown):void;close():void}>}>;
