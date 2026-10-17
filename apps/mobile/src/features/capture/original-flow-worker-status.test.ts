// SPDX-License-Identifier: MIT
import {describe,expect,it} from "vitest";
import {createOriginalFlowWorkerStatus} from "./original-flow-worker-status";
import type {OriginalFlowNativeState,OriginalFlowSourceEvidence} from "../../../../../experiments/original-flow-native-runtime/controller.mjs";
import type {OriginalFlowNativeState as GenericOriginalFlowNativeState} from "../../../../../experiments/basalt-generic-native-worker/controller.mjs";
import type {IndoorCaptureDiagnostics} from "./IndoorCaptureSession";
import type {NativeCaptureFrame} from "./indoor-capture-controller";
import {originalFlowViewerFixture} from "../../../../web/src/components/viewer/indoor-tracking/native-provider-original-flow-fixture";
const worker=(patch:Partial<OriginalFlowNativeState>={}):OriginalFlowNativeState=>({protocol:"walkthu-original-flow-native-runtime/v1",phase:"ready",reason:"native-flow-ready-awaiting-current-source",generation:0,startupFramesNotAdmitted:1,startupImuRecordsUnknown:7,completedFrames:0,observations:null,nativeQualified:false,metricPose:null,geometricVerification:null,numericalParity:"failed",lineagePolicy:"rolling-four-mature-sets-v1",...patch});
const capture=(patch:Partial<IndoorCaptureDiagnostics>={}):IndoorCaptureDiagnostics=>({counterScope:"controller-instance-lifetime",generation:2,phase:"capturing",active:true,framesAccepted:1,imuBatchesAccepted:1,imuSamplesAccepted:7,auxiliaryBatchesAccepted:0,transportAckSuccesses:0,transportAckFailures:0,frameAckSuccesses:0,imuAckSuccesses:0,auxiliaryAckSuccesses:0,...patch});
describe("new primitive original Flow Worker projection",()=>{
 it("starts unknown without inventing readiness, completed frames, nativeACK or consumption",()=>{expect(createOriginalFlowWorkerStatus().snapshot()).toMatchObject({protocol:"walkthu-cloud-original-flow-status/v1",kernelReadyObserved:false,completedFrames:0,lastConsumedDerivedGridRecords:null,frameAckSuccesses:null,imuAckSuccesses:null,generation:null});});
 it("separates actual kernel-ready callback from fulfilled frame callback",()=>{const s=createOriginalFlowWorkerStatus();expect(s.worker(worker())).toMatchObject({kernelReadyObserved:true,completedFrames:0,observations:null});expect(s.worker(worker({completedFrames:1,observations:36}))).toMatchObject({completedFrames:1,observations:36,lastConsumedDerivedGridRecords:null});});
 it("cannot use an IMU ACK as frameACK evidence",()=>{const s=createOriginalFlowWorkerStatus();s.worker(worker({completedFrames:1}));expect(s.capture(capture({transportAckSuccesses:1,imuAckSuccesses:1}))).toMatchObject({transportAckSuccesses:1,frameAckSuccesses:0,imuAckSuccesses:1});expect(s.capture(capture({transportAckSuccesses:2,imuAckSuccesses:1,frameAckSuccesses:1}))).toMatchObject({frameAckSuccesses:1,imuAckSuccesses:1});});
 it("records only the actual consumed-grid list length for the current frame",()=>{const s=createOriginalFlowWorkerStatus(),f=originalFlowViewerFixture(),source=f.diagnostic.sourceInput as unknown as OriginalFlowSourceEvidence;const frame={token:source.captureId,sourceClock:source.rawCameraSourceClock} as NativeCaptureFrame;expect(s.consumed(source,frame).lastConsumedDerivedGridRecords).toBe(1);const json=JSON.stringify(s.snapshot());expect(json).not.toMatch(/1000000000|rawSensor|pixels|quaternion|targetNs|cameraBinding/);expect(Object.keys(s.snapshot())).toHaveLength(20);});
 it("does not treat a foreign current-frame consumption callback as a positive count",()=>{const s=createOriginalFlowWorkerStatus(),f=originalFlowViewerFixture();expect(s.consumed(f.diagnostic.sourceInput as unknown as OriginalFlowSourceEvidence,{token:"foreign"} as NativeCaptureFrame)).toMatchObject({phase:"failed",lastConsumedDerivedGridRecords:null,kernelReadyObserved:false});});
 it("retires once, preserves actual cumulative counts, and ignores stale ready callbacks",()=>{const s=createOriginalFlowWorkerStatus();s.worker(worker({completedFrames:3,observations:12}));s.capture(capture({transportAckSuccesses:2,frameAckSuccesses:1,imuAckSuccesses:1}));s.retire("camera-stopped");s.retire("duplicate-stop");expect(s.worker(worker({completedFrames:99}))).toMatchObject({phase:"retiring",retirements:1,completedFrames:3,kernelReadyObserved:false,lastConsumedDerivedGridRecords:null,frameAckSuccesses:1});expect(s.closed(true).phase).toBe("retired");});
 it.each([NaN,-1,Number.MAX_SAFE_INTEGER+1])("rejects invalid fulfilled counts %s",count=>{expect(createOriginalFlowWorkerStatus().worker(worker({completedFrames:count})).phase).toBe("failed");});
 it("rejects per-channel counter rewind even if totalcount stays unchanged",()=>{const s=createOriginalFlowWorkerStatus();s.capture(capture({transportAckSuccesses:2,frameAckSuccesses:1,imuAckSuccesses:1}));expect(s.capture(capture({transportAckSuccesses:2,frameAckSuccesses:0,imuAckSuccesses:2})).phase).toBe("failed");});
 it("keeps failed disposal unconfirmed",()=>{const s=createOriginalFlowWorkerStatus();s.retire("camera-stopped");expect(s.closed(false)).toMatchObject({phase:"failed",reason:"worker-disposal-unconfirmed",kernelReadyObserved:false,lastConsumedDerivedGridRecords:null});});
 it("does not copy an arbitrary SDK or device identifier into the marker reason",()=>{const s=createOriginalFlowWorkerStatus();expect(s.worker(worker({reason:"personal-device-model"})).reason).toBe("unrecognized-runtime-state");expect(JSON.stringify(s.snapshot())).not.toContain("personal-device-model");});

});
it("separates explicit generic and baseline callback protocols",()=>{
 const genericState:GenericOriginalFlowNativeState={...worker(),protocol:"walkthu-generic-original-flow-native-runtime/v1",imuLossAdmission:null,startupImuWitnessState:null};
 const generic=createOriginalFlowWorkerStatus("walkthu-generic-original-flow-native-runtime/v1");
 expect(generic.worker(genericState).phase).toBe("ready");
 expect(generic.worker(worker()).phase).toBe("failed");
 expect(createOriginalFlowWorkerStatus().worker(genericState).phase).toBe("failed");
});
