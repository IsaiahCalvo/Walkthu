// Authored source/auxiliary ports only; no Android, camera, ABI or position evidence.
import {expect,it,vi} from "vitest";
import {createWitnessCaptureEventPort,createWitnessCapturePort} from "../../../modules/walkthu-native-basalt/witness-v2/owned-capture-port";
import {createNativeAuxiliarySource,type NativeAuxiliarySourceScope} from "./native-auxiliary-source";
import type {IndoorCaptureProcessor,NativeCaptureFrame,NativeImuBatch} from "./indoor-capture-controller";
import {nativeAuxiliaryFixture} from "../../../../web/src/components/viewer/indoor-tracking/native-auxiliary-fixture";

const frame={}as NativeCaptureFrame,imu={}as NativeImuBatch;
const scope:NativeAuxiliarySourceScope={controllerId:"authored-controller",generation:1,nativeSessionEpoch:"native-session",active:true};
function fixture(name="one"){
 const publish=vi.fn(),auxiliary=createNativeAuxiliarySource(name,()=>10,publish);
 const owner={live:true,retired:false,auxiliary};
 const processFrame=vi.fn(()=>({state:"unknown" as const,reason:"authored-source-only",featureCount:0}));
 const processImu=vi.fn(),reset=vi.fn();
 const source={processFrame,processImu,reset} satisfies IndoorCaptureProcessor;
 return {owner,source,processFrame,processImu,reset,publish};
}

it("source-only construction does not read a method or look up/acquire an owner",()=>{
 const f=fixture();let reads=0;
 const source:IndoorCaptureProcessor={get processFrame(){reads++;return f.processFrame;},reset:f.reset};
 const port=createWitnessCaptureEventPort<typeof f.owner>(source);
 expect(reads).toBe(0);expect(port.withdraw()).toBeNull();expect(f.processFrame).not.toHaveBeenCalled();
 port.processFrame(frame,f.owner);expect(reads).toBe(1);expect(f.processFrame).toHaveBeenCalledWith(frame);
});
it("pre-permission reset and inactive setup cannot latch or withdraw a later owner",()=>{
 const f=fixture(),port=createWitnessCaptureEventPort<typeof f.owner>(f.source);
 expect(port.withdraw()).toBeNull();port.sourceScope({...scope,active:false},f.owner);
 port.processAuxiliary(nativeAuxiliaryFixture("one").sourceBatch,f.owner);expect(f.publish).not.toHaveBeenCalled();
 expect(port.withdraw()).toBeNull();port.processFrame(frame,f.owner);expect(port.withdraw()).toBe(f.owner);
});
it("an acquired frame port cannot switch to a replacement owner or source",()=>{
 const first=fixture(),second=fixture("two"),port=createWitnessCaptureEventPort<typeof first.owner>(first.source);
 port.processFrame(frame,first.owner);first.owner.live=false;
 expect(()=>port.processFrame(frame,second.owner)).toThrow("native-session-retired");
 expect(first.processFrame).toHaveBeenCalledOnce();expect(second.processFrame).not.toHaveBeenCalled();
});
it("actual IMU acquisition is sticky before any camera callback",()=>{
 const first=fixture(),second=fixture("two"),port=createWitnessCaptureEventPort<typeof first.owner>(first.source);
 port.processImu(imu,first.owner);expect(first.processImu).toHaveBeenCalledWith(imu);
 expect(()=>port.processFrame(frame,second.owner)).toThrow("native-session-retired");expect(first.processFrame).not.toHaveBeenCalled();
});
it("auxiliary alone cannot acquire; a real active scope binds only the explicit current owner",()=>{
 const f=fixture(),port=createWitnessCaptureEventPort<typeof f.owner>(f.source),batch=nativeAuxiliaryFixture("one").sourceBatch;
 port.processAuxiliary(batch,f.owner);expect(f.publish).not.toHaveBeenCalled();
 port.sourceScope(scope,f.owner);port.processAuxiliary(batch,f.owner);expect(f.publish).toHaveBeenCalledOnce();
});
it("old inactive cleanup cannot acquire the replacement or erase its independent auxiliary scope",()=>{
 const first=fixture(),second=fixture("two"),old=createWitnessCaptureEventPort<typeof first.owner>(first.source),current=createWitnessCaptureEventPort<typeof second.owner>(second.source);
 old.sourceScope(scope,first.owner);first.owner.live=false;
 current.sourceScope(scope,second.owner);old.sourceScope({...scope,active:false},second.owner);
 old.processAuxiliary(nativeAuxiliaryFixture("one").sourceBatch,second.owner);
 current.processAuxiliary(nativeAuxiliaryFixture("two").sourceBatch,second.owner);
 expect(first.publish).not.toHaveBeenCalled();expect(second.publish).toHaveBeenCalledOnce();expect(old.withdraw()).toBe(first.owner);
});
it("withdrawal is local synchronous and once-only even before asynchronous retirement changes the owner",()=>{
 const f=fixture(),port=createWitnessCaptureEventPort<typeof f.owner>(f.source);
 port.sourceScope(scope,f.owner);expect(port.withdraw()).toBe(f.owner);expect(port.withdraw()).toBeNull();
 expect(f.owner.live).toBe(true);expect(f.owner.retired).toBe(false);
 expect(()=>port.processFrame(frame,f.owner)).toThrow("native-session-retired");
 expect(()=>port.processImu(imu,f.owner)).toThrow("native-session-retired");
 port.sourceScope(scope,f.owner);port.processAuxiliary(nativeAuxiliaryFixture("one").sourceBatch,f.owner);
 expect(f.publish).not.toHaveBeenCalled();expect(f.processFrame).not.toHaveBeenCalled();expect(f.processImu).not.toHaveBeenCalled();
});
it("compatibility callbacks only consult the current owner at event time and retire their captured old owner once",()=>{
 const first=fixture(),second=fixture("two");let current=first.owner,lookups=0;
 const retire=vi.fn(),port=createWitnessCapturePort({source:first.source,currentOwner:()=>{lookups++;return current;},retire});
 expect(lookups).toBe(0);port.processor!.reset();expect(retire).not.toHaveBeenCalled();
 port.processor!.processFrame(frame);expect(lookups).toBe(1);current=second.owner;first.owner.live=false;
 port.processor!.reset();port.processor!.reset();expect(retire).toHaveBeenCalledExactlyOnceWith(first.owner);
 expect(()=>port.processor!.processFrame(frame)).toThrow("native-session-retired");expect(second.processFrame).not.toHaveBeenCalled();
});
it("an unavailable source cannot acquire through scope, IMU or reset",()=>{
 const f=fixture(),port=createWitnessCaptureEventPort<typeof f.owner>(undefined);
 expect(port.available).toBe(false);port.sourceScope(scope,f.owner);expect(port.withdraw()).toBeNull();
 expect(()=>port.processImu(imu,f.owner)).toThrow("native-session-retired");
 expect(f.processImu).not.toHaveBeenCalled();expect(f.publish).not.toHaveBeenCalled();
});
it("a retired current owner is rejected before native processing and cannot be replaced in the acquired port",()=>{
 const first=fixture(),second=fixture("two"),port=createWitnessCaptureEventPort<typeof first.owner>(first.source);
 port.processFrame(frame,first.owner);first.owner.retired=true;
 expect(()=>port.processFrame(frame,first.owner)).toThrow("native-session-retired");
 expect(()=>port.processFrame(frame,second.owner)).toThrow("native-session-retired");expect(first.processFrame).toHaveBeenCalledOnce();
});
