// SPDX-License-Identifier: MIT
import type {IndoorCaptureDiagnostics} from "./IndoorCaptureSession";
import type {NativeCaptureFrame} from "./indoor-capture-controller";
import type {OriginalFlowNativeState,OriginalFlowSourceEvidence} from "../../../../../experiments/original-flow-native-runtime/controller.mjs";
export type OriginalFlowWorkerStatus=Readonly<{
 protocol:"walkthu-cloud-original-flow-status/v1";phase:string;reason:string;generation:number|null;completedFrames:number;observations:number|null;
 kernelReadyObserved:boolean;lastConsumedDerivedGridRecords:number|null;startupFramesNotAdmitted:number;startupImuRecordsUnknown:number;retirements:number;
 captureCounterScope:"controller-instance-lifetime"|null;captureGeneration:number|null;transportAckSuccesses:number|null;transportAckFailures:number|null;
 frameAckSuccesses:number|null;imuAckSuccesses:number|null;auxiliaryAckSuccesses:number|null;nativeQualified:false;metricPose:null;
}>;
const count=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const reason=(v:string)=>/^[a-z0-9-]{1,96}$/.test(v)?v:"unrecognized-runtime-state";
/** Primitive projection of actual callbacks only. No pose, raw clock or sensor payload is retained. */
export function createOriginalFlowWorkerStatus(){
 let retired=false;let state:OriginalFlowWorkerStatus={protocol:"walkthu-cloud-original-flow-status/v1",phase:"checking",reason:"not-started",generation:null,completedFrames:0,observations:null,kernelReadyObserved:false,lastConsumedDerivedGridRecords:null,startupFramesNotAdmitted:0,startupImuRecordsUnknown:0,retirements:0,captureCounterScope:null,captureGeneration:null,transportAckSuccesses:null,transportAckFailures:null,frameAckSuccesses:null,imuAckSuccesses:null,auxiliaryAckSuccesses:null,nativeQualified:false,metricPose:null};
 const snapshot=()=>Object.freeze({...state});
 function fail(){retired=true;state={...state,phase:"failed",reason:"invalid-current-status",kernelReadyObserved:false,lastConsumedDerivedGridRecords:null};return snapshot();}
 return{snapshot,
  worker(value:OriginalFlowNativeState){if(retired)return snapshot();if(!["waiting-model","initializing","ready","retiring","retired","failed"].includes(value.phase)||!count(value.generation)||state.generation!==null&&value.generation<state.generation||![value.completedFrames,value.startupFramesNotAdmitted,value.startupImuRecordsUnknown].every(count)||value.completedFrames<state.completedFrames||value.startupFramesNotAdmitted<state.startupFramesNotAdmitted||value.startupImuRecordsUnknown<state.startupImuRecordsUnknown||value.observations!==null&&(!count(value.observations)||value.observations>512)||value.nativeQualified!==false||value.metricPose!==null)return fail();
   state={...state,phase:value.phase,reason:reason(value.reason),generation:value.generation,completedFrames:value.completedFrames,observations:value.observations,startupFramesNotAdmitted:value.startupFramesNotAdmitted,startupImuRecordsUnknown:value.startupImuRecordsUnknown,kernelReadyObserved:value.phase==="ready"};return snapshot();},
  consumed(source:OriginalFlowSourceEvidence|null,frame:NativeCaptureFrame|null){if(retired)return snapshot();if(source===null)return snapshot();if(!frame||source.protocol!=="original-flow-native-source-evidence/v1"||source.captureId!==frame.token||source.rawCameraSourceClock.value!==frame.sourceClock.value||!Array.isArray(source.backendConsumedGridTimes)||source.backendConsumedGridTimes.length<1||source.backendConsumedGridTimes.length>64)return fail();state={...state,lastConsumedDerivedGridRecords:source.backendConsumedGridTimes.length};return snapshot();},
  capture(value:IndoorCaptureDiagnostics){if(retired)return snapshot();const values=[value.generation,value.transportAckSuccesses,value.transportAckFailures,value.frameAckSuccesses,value.imuAckSuccesses,value.auxiliaryAckSuccesses];if(value.counterScope!=="controller-instance-lifetime"||!values.every(count)||state.captureGeneration!==null&&value.generation<state.captureGeneration||value.frameAckSuccesses+value.imuAckSuccesses+value.auxiliaryAckSuccesses!==value.transportAckSuccesses||value.transportAckSuccesses<(state.transportAckSuccesses??0)||value.transportAckFailures<(state.transportAckFailures??0)||value.frameAckSuccesses<(state.frameAckSuccesses??0)||value.imuAckSuccesses<(state.imuAckSuccesses??0)||value.auxiliaryAckSuccesses<(state.auxiliaryAckSuccesses??0))return fail();
   state={...state,captureCounterScope:value.counterScope,captureGeneration:value.generation,transportAckSuccesses:value.transportAckSuccesses,transportAckFailures:value.transportAckFailures,frameAckSuccesses:value.frameAckSuccesses,imuAckSuccesses:value.imuAckSuccesses,auxiliaryAckSuccesses:value.auxiliaryAckSuccesses};return snapshot();},
  unavailable(){if(!retired)state={...state,phase:"unavailable",reason:"new-assets-unavailable",kernelReadyObserved:false};return snapshot();},
  retire(why:string){if(state.retirements===0){retired=true;state={...state,phase:"retiring",reason:reason(why),retirements:state.retirements+1,kernelReadyObserved:false,lastConsumedDerivedGridRecords:null};}return snapshot();},
  closed(confirmed:boolean){state={...state,phase:confirmed?"retired":"failed",reason:confirmed?"worker-disposal-confirmed":"worker-disposal-unconfirmed",kernelReadyObserved:false,lastConsumedDerivedGridRecords:null};return snapshot();}
 };
}
