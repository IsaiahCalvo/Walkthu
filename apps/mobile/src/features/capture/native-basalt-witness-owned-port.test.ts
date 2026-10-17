import {expect,it,vi} from "vitest";
import {createWitnessCapturePort} from "../../../modules/walkthu-native-basalt/witness-v2/owned-capture-port";
import {authoredFrame,authoredProfile} from "../../../modules/walkthu-native-basalt/witness-v2/fixtures";
import {initial} from "../../../../../experiments/native-worker-vio/fixtures.mjs";
import type {NativeImuBatch} from "./indoor-capture-controller";
it("auxiliary port construction and inactive setup never acquire an owner",()=>{
 const source={processFrame:vi.fn(async()=>({state:"unknown"as const,featureCount:0,reason:"authored"})),reset:vi.fn()},currentOwner=vi.fn(()=>null),retire=vi.fn();
 const port=createWitnessCapturePort({source,currentOwner,retire});
 expect(currentOwner).not.toHaveBeenCalled();expect(source.processFrame).not.toHaveBeenCalled();
 port.sourceScope({controllerId:"authored",generation:0,nativeSessionEpoch:null,active:false});port.processor!.reset?.();
 expect(currentOwner).not.toHaveBeenCalled();expect(retire).not.toHaveBeenCalled();
});
it("auxiliary absent processor cannot bind even an active source scope",()=>{
 const currentOwner=vi.fn(()=>null),retire=vi.fn(),port=createWitnessCapturePort({source:undefined,currentOwner,retire});
 port.sourceScope({controllerId:"authored",generation:1,nativeSessionEpoch:"authored-native",active:true});
 expect(port.processor).toBeUndefined();expect(currentOwner).not.toHaveBeenCalled();expect(retire).not.toHaveBeenCalled();
});
it("auxiliary port preserves frame IMU and exact retired-owner reset",async()=>{
 const first={live:true,retired:false,auxiliary:null},second={live:true,retired:false,auxiliary:null};let current=first;
 const source={processFrame:vi.fn(async()=>({state:"unknown"as const,featureCount:0,reason:"authored"})),processImu:vi.fn(),reset:vi.fn()},retire=vi.fn();
 const port=createWitnessCapturePort({source,currentOwner:()=>current,retire}),frame=authoredFrame(authoredProfile()),imu=initial()as unknown as NativeImuBatch;
 await port.processor!.processFrame(frame);port.processor!.processImu?.(imu);
 expect(source.processFrame).toHaveBeenCalledWith(frame);expect(source.processImu).toHaveBeenCalledWith(imu);
 first.live=false;current=second;
 expect(()=>port.sourceScope({controllerId:"old-controller",generation:1,nativeSessionEpoch:"old-native",active:true})).not.toThrow();
 expect(()=>port.processor!.processFrame(frame)).toThrow("native-session-retired");expect(()=>port.processor!.processImu?.(imu)).toThrow("native-session-retired");
 port.processor!.reset?.();expect(retire).toHaveBeenCalledExactlyOnceWith(first);expect(source.processFrame).toHaveBeenCalledOnce();expect(source.processImu).toHaveBeenCalledOnce();
});
