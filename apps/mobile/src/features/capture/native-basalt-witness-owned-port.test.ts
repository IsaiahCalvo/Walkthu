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

it("compatibility scope stays withdrawn without evaluating a hostile replacement lookup",()=>{
 const owner={live:true,retired:false,auxiliary:null};let allowLookup=true;
 const currentOwner=vi.fn(()=>{if(!allowLookup)throw Error("replacement-lookup-must-not-run");return owner;});
 const source={processFrame:vi.fn(()=>({state:"unknown"as const,featureCount:0,reason:"authored"})),reset:vi.fn()},retire=vi.fn();
 const port=createWitnessCapturePort({source,currentOwner,retire});
 port.sourceScope({controllerId:"authored",generation:1,nativeSessionEpoch:"native",active:true});
 expect(currentOwner).toHaveBeenCalledOnce();port.processor!.reset?.();allowLookup=false;
 expect(()=>port.sourceScope({controllerId:"authored",generation:1,nativeSessionEpoch:"native",active:true})).not.toThrow();
 expect(()=>port.sourceScope({controllerId:"authored",generation:1,nativeSessionEpoch:"native",active:false})).not.toThrow();
 expect(currentOwner).toHaveBeenCalledOnce();expect(retire).toHaveBeenCalledExactlyOnceWith(owner);
});
it("compatibility inactive cleanup still checks the current lifetime after a real acquisition",()=>{
 const scopeSink=vi.fn(),auxiliary={scope:scopeSink,processAuxiliary:vi.fn(),close:vi.fn(),diagnostics:()=>({failed:0,unknown:0})};
 const owner={live:true,retired:false,auxiliary};let current=owner;
 const currentOwner=vi.fn(()=>current),retire=vi.fn();
 const source={processFrame:vi.fn(()=>({state:"unknown"as const,featureCount:0,reason:"authored"})),reset:vi.fn()};
 const port=createWitnessCapturePort({source,currentOwner,retire});
 const active={controllerId:"authored",generation:1,nativeSessionEpoch:"native",active:true},inactive={...active,active:false};
 port.sourceScope(active);port.sourceScope(inactive);
 expect(currentOwner).toHaveBeenCalledTimes(2);expect(scopeSink.mock.calls).toEqual([[active],[inactive]]);
 current={...owner};owner.live=false;port.sourceScope(inactive);
 expect(scopeSink).toHaveBeenCalledTimes(2);port.processor!.reset?.();
 expect(retire).toHaveBeenCalledExactlyOnceWith(owner);expect(source.processFrame).not.toHaveBeenCalled();
});
