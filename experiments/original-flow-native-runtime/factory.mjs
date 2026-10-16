// SPDX-License-Identifier: MIT
import {createOriginalFlowNativeRuntime} from './pipeline.mjs';
import {PROTOCOL,AUTHORITY,ARTIFACTS} from './pins.mjs';
export {PROTOCOL,AUTHORITY,ARTIFACTS} from './pins.mjs';
/** One native Worker world per factory. The owner must provide the actual pinned
 * host implementations and rolling provider; ports are not hardware attestation. */
export function createOriginalFlowNativeFactory({backendHost,backendModule,frontendHost,frontendModule,providerFactory,trace}){
 if(typeof backendHost?.create!=='function'||typeof frontendHost?.create!=='function'||typeof providerFactory!=='function')throw Error('actual-flow-host-and-provider-ports-required');
 if(!(backendModule instanceof Uint8Array)||backendModule.byteLength!==ARTIFACTS.backend.bytes||!(frontendModule instanceof Uint8Array)||frontendModule.byteLength!==ARTIFACTS.frontend.bytes)throw Error('bounded-flow-modules-required');
 const back=backendModule.slice(),front=frontendModule.slice();let used=false;
 return Object.freeze({protocol:PROTOCOL,authority:AUTHORITY,artifacts:ARTIFACTS,
  async create(profile){if(used)throw Error('fresh-native-flow-factory-required');used=true;
   return createOriginalFlowNativeRuntime({profile,backendHost,backendModule:back,frontendHost,frontendModule:front,providerFactory,trace,
    variant:{protocol:PROTOCOL,authority:AUTHORITY,experimentalAcknowledged:true,numericalParity:'failed',lineagePolicy:ARTIFACTS.lineagePolicy}});
  }
 });
}
