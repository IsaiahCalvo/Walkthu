// SPDX-License-Identifier: MIT
import{createNativeBridgeClient}from'../../native-worker-vio/bridge-client.mjs';
import{PROGRESS,RETIREMENT,progressRecord}from'./telemetry.mjs';
import{ownSoftwareContext}from'../software-context.mjs';
import{PROTOCOL,AUTHORITY,ARTIFACTS,TRANSPORT,boundedData}from'./contract.mjs';
export function createOriginalFlowBridgeBinding({context,nowMs,onState=()=>{},onProgress=()=>{}}){
 let verified=false,witness=null,resolveRetirement=null;const retirementPromise=new Promise(resolve=>{resolveRetirement=resolve;});let progressCount=0,currentRequestId=null;
 const inner=createNativeBridgeClient({context,nowMs,onState:state=>{if(state.phase!=='capable'||verified)onState(state);}});
 const binding={...inner,
  receive(raw){try{if(typeof raw==='string'&&raw.length<=16384){const value=JSON.parse(raw);if(value.kind===PROGRESS){if(value.context!==context||value.id!==currentRequestId||!inner.snapshot().oneOutstanding||inner.snapshot().closed||progressCount++>=64)throw Error('original-flow-progress-context-or-cap');const progress=progressRecord(value.progress);try{onProgress(progress);}catch{}return;}if(value.kind===RETIREMENT){if(value.context!==context||value.witness?.protocol!==RETIREMENT||typeof value.witness.workerTerminationRequested!=='boolean'||typeof value.witness.abiDisposalConfirmed!=='boolean'||value.witness.nativeQualified!==false)throw Error('original-flow-retirement-contract');witness=Object.freeze({...value.witness});resolveRetirement(witness);return;}}}catch(error){inner.close(String(error.message));return;}inner.receive(raw);},
  async retirement(){if(witness)return witness;let timer;try{return await Promise.race([retirementPromise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('original-flow-retirement-witness-timeout')),1000);})]);}finally{clearTimeout(timer);}},
  async attach(postText){const r=await inner.attach(text=>{const message=JSON.parse(text);if(message.kind==='native-worker-request/v1'){currentRequestId=message.id;progressCount=0;}return postText(text);});if(r.workerTransport!==TRANSPORT||r.factoryProtocol!==PROTOCOL||JSON.stringify(r.artifacts)!==JSON.stringify(ARTIFACTS)){inner.close('original-flow-host-artifact-mismatch');throw Error('original-flow-host-artifact-mismatch');}verified=true;onState(inner.snapshot());return r;},
  verifiedCapability:()=>verified&&!inner.snapshot().closed,
 };
 return Object.freeze(binding);
}
/** RN-owned controller port: transport receipt never means actual backend consumption. */
export function createNativeFlowBridgeFactory(binding){
 if(!binding||typeof binding.verifiedCapability!=='function')throw Error('original-flow-verified-bridge-required');let used=false;
 return Object.freeze({protocol:PROTOCOL,authority:AUTHORITY,artifacts:ARTIFACTS,
  async create(profile){if(used||!binding.verifiedCapability()||binding.snapshot().phase!=='capable')throw Error('fresh-capable-original-flow-bridge-required');used=true;
   let softwareContext;try{const r=await binding.initialize({profile:boundedData(profile,65536),workerTransport:TRANSPORT});if(r.workerTransport!==TRANSPORT||r.factoryProtocol!==PROTOCOL||JSON.stringify(r.artifacts)!==JSON.stringify(ARTIFACTS))throw Error('original-flow-initialized-artifact-mismatch');softwareContext=ownSoftwareContext(r.genericSoftwareContext,profile);}catch(error){binding.close('original-flow-create-unconfirmed');throw error;}
   return Object.freeze({softwareContext,async process(packet){const result=await binding.process(boundedData(packet,524288));try{ownSoftwareContext(result?.backend?.genericSoftwareContext,profile,softwareContext);return result;}catch(error){binding.close('generic-worker-context-invalid');throw error;}},async dispose(){const r=await binding.dispose();if(r?.disposed!==true||r.workerTerminationRequested!==true)throw Error('original-flow-webview-disposal-unconfirmed');return r;}});
  }
 });
}
