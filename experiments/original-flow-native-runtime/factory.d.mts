import type {createBasaltProviderState} from '../basalt-frontend-pipeline/rolling/provider';
import type {OriginalFlowFactory} from './controller.mjs';
export const PROTOCOL:'walkthu-original-flow-native-runtime/v1';
export const AUTHORITY:'native-current-scoped-experimental-profile/v1';
export const ARTIFACTS:OriginalFlowFactory['artifacts'];
export function createOriginalFlowNativeFactory(options:{backendHost:{create(payload:unknown,trace?:unknown):Promise<unknown>};backendModule:Uint8Array;frontendHost:{create(payload:unknown,trace?:unknown):Promise<unknown>};frontendModule:Uint8Array;providerFactory:typeof createBasaltProviderState;trace?:(stage:string,details?:unknown)=>void}):OriginalFlowFactory;
