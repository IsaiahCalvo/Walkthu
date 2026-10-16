// SPDX-License-Identifier: MIT
import{createNativeBridgeClient}from'../../../native-worker-vio/bridge-client.mjs';
import{PROGRESS,RETIREMENT,progressRecord}from'./telemetry.mjs';
import{PROTOCOL,AUTHORITY,ARTIFACTS,TRANSPORT,DURABLE,boundedData}from'./contract.mjs';
export function createOriginalFlowBridgeBinding({context,nowMs,onState=()=>{},onProgress=()=>{}}){
 let verified=false,witness=null,resolveRetirement=null;const retirementPromise=new Promise(resolve=>{resolveRetirement=resolve;});let progressCount=0,currentRequestId=null,tail=null,lastClock=null;
 const clock=()=>{const t=nowMs?nowMs():performance.now();if(!Number.isFinite(t)||t<0||lastClock!==null&&t<lastClock)throw Error('public-bridge-clock');lastClock=t;return t;};
 const waitDurable=async()=>{if(!tail||!tail.completed)throw Error('public-bridge-no-completed-tail');if(tail.done)return tail.promise;const remaining=tail.deadline-clock();if(remaining<=0)throw Error('public-bridge-durable-deadline');let timer;try{return await Promise.race([tail.promise,new Promise((_,reject)=>{timer=setTimeout(()=>{inner.close('public-bridge-durable-deadline');reject(Error('public-bridge-durable-deadline'));},remaining);})]);}finally{clearTimeout(timer);}};
 const inner=createNativeBridgeClient({context,nowMs,onState:state=>{if(state.phase!=='capable'||verified)onState(state);}});
 const binding={...inner,
  receive(raw){try{if(typeof raw==='string'&&raw.length<=16384){const value=JSON.parse(raw);if(value.kind==='native-worker-result/v1'&&value.context===context&&value.id===currentRequestId&&tail&&!value.error){tail.completed=true;tail.deadline=clock()+5000;}if(value.kind===DURABLE){if(!tail?.completed||clock()>=tail.deadline)throw Error('public-bridge-durable-deadline');if(value.context!==context||value.id!==currentRequestId||!tail||tail.done||value.footer?.id!==value.id||!/^[0-9a-f]{64}$/.test(value.footer?.sha256)||!Number.isSafeInteger(value.footer.bodyBytes)||value.footer.bodyBytes<1||value.footer.bodyBytes>1048576||!Number.isFinite(value.footer.journalWallMs)||value.footer.journalWallMs<0||value.footer.journalWallMs>=5000)throw Error('public-bridge-durable-contract');tail.done=true;tail.resolve(boundedData(value.footer,2048));return;}if(value.kind===PROGRESS){if(value.context!==context||value.id!==currentRequestId||!inner.snapshot().oneOutstanding||inner.snapshot().closed||progressCount++>=64)throw Error('original-flow-progress-context-or-cap');const progress=progressRecord(value.progress);try{onProgress(progress);}catch{}return;}if(value.kind===RETIREMENT){if(value.context!==context||value.witness?.protocol!==RETIREMENT||typeof value.witness.workerTerminationRequested!=='boolean'||typeof value.witness.abiDisposalConfirmed!=='boolean'||value.witness.nativeQualified!==false)throw Error('original-flow-retirement-contract');witness=Object.freeze({...value.witness});resolveRetirement(witness);return;}}}catch(error){inner.close(String(error.message));return;}inner.receive(raw);},
  async retirement(){if(witness)return witness;let timer;try{return await Promise.race([retirementPromise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('original-flow-retirement-witness-timeout')),1000);})]);}finally{clearTimeout(timer);}},
  async attach(postText){const r=await inner.attach(text=>{const message=JSON.parse(text);if(message.kind==='native-worker-request/v1'){if(tail&&!tail.done)throw Error('prior-public-durable-required');currentRequestId=message.id;progressCount=0;if(message.action!=='hello'){let resolve;const promise=new Promise(done=>{resolve=done;});tail={promise,resolve,done:false};}}return postText(text);});if(r.workerTransport!==TRANSPORT||r.factoryProtocol!==PROTOCOL||JSON.stringify(r.artifacts)!==JSON.stringify(ARTIFACTS)){inner.close('original-flow-host-artifact-mismatch');throw Error('original-flow-host-artifact-mismatch');}verified=true;onState(inner.snapshot());return r;},
  waitDurable,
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
   return Object.freeze({waitDurable:()=>binding.waitDurable(),process:packet=>binding.process(boundedData(packet,524288)),async dispose(){const r=await binding.dispose();if(r?.disposed!==true||r.workerTerminationRequested!==true)throw Error('original-flow-webview-disposal-unconfirmed');return r;}});
  }
 });
}
