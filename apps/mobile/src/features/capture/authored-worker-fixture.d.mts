import type { NativeBridgeClient } from '../../../../../experiments/native-worker-vio/bridge-client.mjs';
import type { NativeProfile } from '../../../../../experiments/native-worker-vio/profile.mjs';
export type AuthoredWorkerPhase='waiting-assets'|'waiting-host'|'initializing'|'processing'|'closing'|'completed'|'failed'|'retired'|'unsupported';
export type AuthoredWorkerState=Readonly<{protocol:'walkthu-authored-worker-selftest/v1';sourceKind:'authored-packets-only';runId:string;phase:AuthoredWorkerPhase;requestedFrames:2;fulfilledFrames:number;workerInitialized:boolean;backendFramesCompleted:number;backendConsumptionObserved:boolean;disposeFulfilled:boolean;assetsStopped:boolean;nativeQualified:false;metricPose:null;acquiredSamples:0;reason:string}>;
export const AUTHORED_WORKER_PROTOCOL:'walkthu-authored-worker-selftest/v1';
export function authoredMarker(state:AuthoredWorkerState):string;
export function initialAuthoredState(runId:string,phase?:AuthoredWorkerPhase,reason?:string):AuthoredWorkerState;
export function makeAuthoredPackets(runId:string,worldEpoch:string,configText:string):Readonly<{sourceKind:'authored-packets-only';profile:NativeProfile;frames:readonly unknown[];batches:readonly unknown[]}>;
export function createAuthoredWorkerCheck(options:{client:NativeBridgeClient;origin:string;configText:string;runId:string;stopAssets():Promise<unknown>;onChange?(state:AuthoredWorkerState):void;nowMs?:()=>number;capMs?:number}):Readonly<{snapshot():AuthoredWorkerState;run():Promise<AuthoredWorkerState>;retire():Promise<AuthoredWorkerState>}>;
