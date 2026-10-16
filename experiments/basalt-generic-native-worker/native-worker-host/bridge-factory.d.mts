import type {NativeBridgeClient,NativeBridgeState} from '../../native-worker-vio/bridge-client.mjs';
import type {OriginalFlowFactory} from '../controller.mjs';
export type OriginalFlowBridgeBinding=NativeBridgeClient&Readonly<{verifiedCapability():boolean;retirement():Promise<Readonly<{protocol:'walkthu-generic-original-flow-retirement/v1';workerTerminationRequested:boolean;abiDisposalConfirmed:boolean;nativeQualified:false}>>}>;
export function createOriginalFlowBridgeBinding(options:{context:string;nowMs?:()=>number;onState?:(state:NativeBridgeState)=>void;onProgress?:(progress:Readonly<{protocol:'walkthu-generic-original-flow-progress/v1';rpc:number;ordinal:number;stage:string;realm:'generic-original-flow-native-worker'|'generic-original-flow-native-webview';monotonicMs:number;timeOrigin:number}>)=>void}):OriginalFlowBridgeBinding;
export function createNativeFlowBridgeFactory(binding:OriginalFlowBridgeBinding):OriginalFlowFactory;
