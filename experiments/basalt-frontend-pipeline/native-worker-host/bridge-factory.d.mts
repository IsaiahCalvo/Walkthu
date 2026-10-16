import type {NativeBridgeClient,NativeBridgeState} from '../../native-worker-vio/bridge-client.mjs';
import type {OriginalFlowFactory} from '../../original-flow-native-runtime/controller.mjs';
export type OriginalFlowBridgeBinding=NativeBridgeClient&Readonly<{verifiedCapability():boolean}>;
export function createOriginalFlowBridgeBinding(options:{context:string;nowMs?:()=>number;onState?:(state:NativeBridgeState)=>void}):OriginalFlowBridgeBinding;
export function createNativeFlowBridgeFactory(binding:OriginalFlowBridgeBinding):OriginalFlowFactory;
