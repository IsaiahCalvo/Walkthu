// SPDX-License-Identifier: MIT
import{createNativeBridgeClient}from'../../native-worker-vio/bridge-client.mjs';
import{PROTOCOL,AUTHORITY,ARTIFACTS,TRANSPORT,boundedData}from'./contract.mjs';
export function createOriginalFlowBridgeBinding({context,nowMs,onState=()=>{}}){
 let verified=false;
 const inner=createNativeBridgeClient({context,nowMs,onState:state=>{if(state.phase!=='capable'||verified)onState(state);}});
 const binding={...inner,
  async attach(postText){const r=await inner.attach(postText);if(r.workerTransport!==TRANSPORT||r.factoryProtocol!==PROTOCOL||JSON.stringify(r.artifacts)!==JSON.stringify(ARTIFACTS)){inner.close('original-flow-host-artifact-mismatch');throw Error('original-flow-host-artifact-mismatch');}verified=true;onState(inner.snapshot());return r;},
  verifiedCapability:()=>verified&&!inner.snapshot().closed,
 };
 return Object.freeze(binding);
}
/** RN-owned controller port: transport receipt never means actual backend consumption. */
export function createNativeFlowBridgeFactory(binding){
 if(!binding||typeof binding.verifiedCapability!=='function')throw Error('original-flow-verified-bridge-required');let used=false;
 return Object.freeze({protocol:PROTOCOL,authority:AUTHORITY,artifacts:ARTIFACTS,
  async create(profile){if(used||!binding.verifiedCapability()||binding.snapshot().phase!=='capable')throw Error('fresh-capable-original-flow-bridge-required');used=true;
   try{const r=await binding.initialize({profile:boundedData(profile,65536),workerTransport:TRANSPORT});if(r.workerTransport!==TRANSPORT||r.factoryProtocol!==PROTOCOL||JSON.stringify(r.artifacts)!==JSON.stringify(ARTIFACTS))throw Error('original-flow-initialized-artifact-mismatch');}catch(error){binding.close('original-flow-create-unconfirmed');throw error;}
   return Object.freeze({process:packet=>binding.process(boundedData(packet,524288)),async dispose(){const r=await binding.dispose();if(r?.disposed!==true||r.workerTerminationRequested!==true)throw Error('original-flow-webview-disposal-unconfirmed');return r;}});
  }
 });
}
