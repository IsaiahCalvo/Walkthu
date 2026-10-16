// SPDX-License-Identifier: MIT
import {describe,it,expect,vi} from "vitest";
import {createDeveloperFrameProfile} from "../../../../../experiments/native-worker-vio/developer-profile";
import {IndoorCaptureController} from "./indoor-capture-controller";
import {createOriginalFlowNativeSource} from "./original-flow-native-source";
import {originalFlowNativeRawFixture} from "./original-flow-native-fixtures";
import {PROTOCOL,AUTHORITY,ARTIFACTS} from "../../../../../experiments/original-flow-native-runtime/factory.mjs";
import type {OriginalFlowFactory} from "../../../../../experiments/original-flow-native-runtime/controller.mjs";
function setup(){
 const create=vi.fn<OriginalFlowFactory["create"]>().mockResolvedValue({process:async()=>{throw Error("authored-port-no-numerical-estimator");},dispose:async()=>({disposed:true})});
 const factory:OriginalFlowFactory={protocol:PROTOCOL,authority:AUTHORITY,artifacts:ARTIFACTS,create};
 const source=createOriginalFlowNativeSource({enabled:true,worldEpoch:"explicit-source-world",configText:"{}",factory})!;
 const processFrame=vi.fn(source.processFrame);
 const capture=new IndoorCaptureController({available:true,requestPermission:async()=>({granted:true}),processor:{...source,processFrame}});
 const frameAck=vi.fn(async()=>true);
 const ready=async()=>{capture.setMounted(true);await capture.start();const ticket=capture.snapshot().generation;capture.setTransport(ticket,{acknowledgeFrame:frameAck,acknowledgeImu:async()=>true});
  capture.status(ticket,{protocol:"walkthu-android-capture-v1",sessionEpoch:"session",state:"capturing-candidates",reason:"imu-availability",sensors:{accelerometer:"requested",gyroscope:"requested"}});return ticket;};
 return{create,factory,source,capture,processFrame,frameAck,ready};
}
describe("original Flow source through actual native metadata decoder and capture ACK controller",()=>{
 it("is inert without explicit opt-in and never requests permission itself",()=>{const s=setup();expect(createOriginalFlowNativeSource({enabled:false,worldEpoch:"world",configText:"{}",factory:s.factory})).toBeNull();expect(s.create).not.toHaveBeenCalled();});
 it("uses admitted same-frame logical Camera2 K and native registration while leaving hardware unknown",async()=>{
  const s=setup(),ticket=await s.ready(),raw=originalFlowNativeRawFixture();await s.capture.receiveFrame(ticket,raw);await Promise.resolve();
  expect(s.capture.snapshot().framesReceived).toBe(1);expect(()=>createDeveloperFrameProfile({enabled:true,frame:s.processFrame.mock.calls[0][0],worldEpoch:"explicit-source-world",configText:"{}"})).not.toThrow();expect(s.create).toHaveBeenCalledOnce();const profile=s.create.mock.calls[0][0];
  expect(profile.scope.source_clock).toBe("android-api-common-timebase-explicit-prior");expect(profile.nativeQualified).toBe(false);
  expect(profile.registration).toEqual({epoch:"session:sensor-registrations",accelerometerId:"session:registered-accelerometer",gyroscopeId:"session:registered-gyroscope"});
  expect(profile.cameraPrior).toMatchObject({status:"experimental-prior",sourceQualifiedHardware:false,nativeHardwareQualification:null});
  expect(JSON.parse(profile.files["calibration.json"]).value0.intrinsics[0].intrinsics.fx).toBe(128);
  expect(s.capture.snapshot().frameMetadata?.scope?.sourceClock.value).toBe(raw.sourceClock.value);expect(s.source.snapshot().completedFrames).toBe(0);
  s.capture.stop();await s.source.close();
 });
 it("refreshes actual per-frame raw metadata without treating an exposure/frame timestamp as a new K",async()=>{
  const s=setup(),ticket=await s.ready(),raw=originalFlowNativeRawFixture();await s.capture.receiveFrame(ticket,raw);for(let i=0;i<6;i++)await Promise.resolve();
  const next=originalFlowNativeRawFixture();next.token="session:frame-transport:callback-2";next.sourceClock.value=(BigInt(raw.sourceClock.value)+BigInt(125000000)).toString();next.receiptClock.value=(BigInt(raw.receiptClock.value)+BigInt(125000000)).toString();next.dispatchElapsedRealtimeNs=next.receiptClock.value;next.captureResult.sensorTimestampNs=next.sourceClock.value;next.captureResult.exposureDurationNs="600";next.observationOrdinal++;
  await s.capture.receiveFrame(ticket,next);expect(s.create).toHaveBeenCalledOnce();expect(s.source.snapshot().phase).toBe("ready");expect(s.capture.snapshot().framesReceived).toBe(2);s.capture.stop();await s.source.close();
 });
 it.each(["unknown-K","unknown-timestamp-source","wrong-optical-scope","unsupported-skew"])("never initializes from %s",async kind=>{
  const s=setup(),ticket=await s.ready(),raw=originalFlowNativeRawFixture();
  if(kind==="unknown-K")raw.captureResult.androidLensIntrinsicCalibration=null;
  if(kind==="unknown-timestamp-source")raw.sourceClock.timestampSource="unknown";
  if(kind==="unsupported-skew")raw.captureResult.androidLensIntrinsicCalibration![4]=2;
  if(kind==="wrong-optical-scope")raw.opticalFrameId="foreign-optical";
  await s.capture.receiveFrame(ticket,raw);await Promise.resolve();expect(s.create).not.toHaveBeenCalled();expect(s.source.snapshot().phase).toBe("waiting-model");
  s.capture.stop();await s.source.close();
 });
 it("native ACK is its actual awaited promise, independent of source initialization",async()=>{
  const s=setup(),ticket=await s.ready();let resolve!:(value:boolean)=>void;
  s.frameAck.mockReturnValueOnce(new Promise(done=>{resolve=done;}));const work=s.capture.receiveFrame(ticket,originalFlowNativeRawFixture());
  await Promise.resolve();await Promise.resolve();expect(s.capture.snapshot().framesReceived).toBe(1);expect(s.capture.snapshot().transportAcks).toBe(0);
  resolve(true);await work;expect(s.capture.snapshot().frameAckSuccesses).toBe(1);expect(s.source.snapshot().completedFrames).toBe(0);s.capture.stop();await s.source.close();
 });
});
