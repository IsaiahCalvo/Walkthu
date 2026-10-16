// Original MIT. Explicit software-qualified generic source; never the old 659 factory.
import {createOriginalFlowNativeRuntime} from './pipeline.mjs';
import {createGenericNativeBackendFactory,ownCurrentProfile} from './backend.mjs';
import {PROTOCOL,AUTHORITY,ARTIFACTS} from './pins.mjs';
import {createBasaltProviderState} from './provider.ts';
export {PROTOCOL,AUTHORITY,ARTIFACTS} from './pins.mjs';
export function createGenericOriginalFlowNativeFactory({readArtifact,frontendHost,frontendModule,trace,crypto=globalThis.crypto}){
 if(typeof readArtifact!=='function'||typeof frontendHost?.create!=='function'||!(frontendModule instanceof Uint8Array)||frontendModule.byteLength!==ARTIFACTS.frontend.bytes)throw Error('owned-verified-frontend-and-generic-assets-required');
 const front=frontendModule.slice(),backend=createGenericNativeBackendFactory({readArtifact,crypto});let used=false,cancelled=false,ready=false;
 return Object.freeze({protocol:PROTOCOL,authority:AUTHORITY,artifacts:ARTIFACTS,cancel(){cancelled=true;return ready?false:backend.cancel();},
  async create(value){
   if(used||cancelled)throw Error('fresh-generic-native-factory-required');const profile=ownCurrentProfile(value);used=true;
   // The loader hashes its independently copied module too. Both must match the
   // software-qualified artifact, even if a local asset reader changes later.
   const bytes=await readArtifact('basalt-generic-context-software321a/v1','module');
   if(cancelled)throw Error('generic-native-retired-before-runtime');
   if(!(bytes instanceof Uint8Array))throw Error('generic-module-bytes-required');
   const runtime=await createOriginalFlowNativeRuntime({profile,genericBackendFactory:backend,backendModule:bytes.slice(),frontendHost,frontendModule:front,providerFactory:createBasaltProviderState,trace,
    variant:{protocol:PROTOCOL,authority:AUTHORITY,experimentalAcknowledged:true,numericalParity:'failed',lineagePolicy:ARTIFACTS.lineagePolicy}});
   if(cancelled){await runtime.dispose();throw Error('generic-native-retired-during-runtime-create');}
   ready=true;return runtime;
  },
 });
}
