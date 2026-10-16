import type {NativeProfile} from './profile.mjs';
export type NativeWorkerState=Readonly<{phase:string;reason:string;generation:number;startupFramesNotAdmitted:number;startupImuRecordsUnknown:number;completedFrames:number;nativeQualified:false;metricPose:null;graphHealth:null;continuityQualified:null;conditionalEligible:false;lastBackend:unknown}>;
export type NativeReadyClient={snapshot():{phase:string};initialize(payload:unknown):Promise<unknown>;process(packet:unknown):Promise<unknown>;close(reason?:string):void};
export type NativeProcessor<F,B>={processFrame(frame:F):Promise<{state:'unknown'|'seeded'|'observed';featureCount:number;reason:string}>;processImu(batch:B):void;reset():void;snapshot():NativeWorkerState};
export function createNativeWorkerProcessor<F,B>(options:{getClient:()=>NativeReadyClient|null;deriveProfile:(frame:F)=>NativeProfile;moduleUrl:string;nowMs?:()=>number;onState?:(value:NativeWorkerState)=>void;onReset?:()=>void}):NativeProcessor<F,B>;
