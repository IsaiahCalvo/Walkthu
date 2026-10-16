// SPDX-License-Identifier: MIT
import{createNativeFlowWorkerFactory}from'./client.mjs';
import{PROGRESS,RETIREMENT}from'./telemetry.mjs';
import{PROTOCOL,TRANSPORT,ARTIFACTS,DURABLE,boundedData}from'./contract.mjs';
export function installOriginalFlowWebViewHost(host=globalThis,{factoryFactory=createNativeFlowWorkerFactory}={}){
 if(typeof host.ReactNativeWebView?.postMessage!=='function')throw Error('original-flow-webview-channel-required');
 let context=null,last=-1,pending=false,closed=false,session=null,creating=null,retirement=null,lastDisposal=null;const seen=new WeakSet();
 function send(value){host.ReactNativeWebView.postMessage(JSON.stringify(boundedData(value,131072)));}
 function retire(){if(retirement)return retirement;closed=true;host.removeEventListener('message',receive);host.document.removeEventListener('message',receive);host.removeEventListener('pagehide',retire);retirement=(async()=>{let owned=session;session=null;if(!owned&&creating)try{owned=await creating;}catch{}let observed=lastDisposal;try{if(owned)observed=await owned.dispose();}catch{}const terminated=owned?.retire?.();const witness={protocol:RETIREMENT,workerTerminationRequested:observed?.workerTerminationRequested===true||terminated?.workerTerminationRequested===true,abiDisposalConfirmed:observed?.disposed===true||terminated?.abiDisposalConfirmed===true,nativeQualified:false};send({kind:RETIREMENT,context,witness});return witness;})();return retirement;}
 async function receive(event){
  if(closed||seen.has(event))return;seen.add(event);let m;
  try{
   if(typeof event.data!=='string'||event.data.length>524288)throw Error('original-flow-webview-input-cap');m=boundedData(JSON.parse(event.data),524288);
   if(m.kind==='native-worker-retire/v1'){if(context!==null&&m.context!==context)throw Error('original-flow-retire-context');retire();return;}
   if(m.kind!=='native-worker-request/v1'||!Number.isSafeInteger(m.id)||m.id!==last+1||pending)throw Error('original-flow-webview-order-or-one-flight');
   if(context===null){if(m.action!=='hello'||typeof m.context!=='string'||!/^[\x21-\x7e]{1,128}$/.test(m.context))throw Error('original-flow-hello-context');context=m.context;}if(m.context!==context)throw Error('original-flow-current-context');pending=true;last=m.id;
   let pageOrdinal=0;const mark=stage=>{if(m.id>0)send({kind:PROGRESS,context,id:m.id,progress:{protocol:PROGRESS,rpc:m.id+1,ordinal:pageOrdinal++,stage,realm:'provided-public-flow-webview',monotonicMs:host.performance.now(),timeOrigin:host.performance.timeOrigin}});};mark('webview-request-validated');send({kind:'native-worker-receipt/v1',context,id:m.id,stage:'transport-received'});mark('webview-receipt-posted');let result;
   if(m.action==='hello'){if(m.id!==0)throw Error('original-flow-fresh-hello');result={supported:typeof host.Worker==='function'&&typeof host.WebAssembly?.compile==='function'&&typeof host.WebAssembly?.Exception==='function'&&typeof host.crypto?.subtle?.digest==='function'&&typeof host.fetch==='function'&&typeof host.BigInt==='function',workerTransport:TRANSPORT,factoryProtocol:PROTOCOL,artifacts:ARTIFACTS,nativeQualified:false,metricPose:null};}
   else if(m.action==='init'){
    if(session||m.payload.workerTransport!==TRANSPORT)throw Error('original-flow-fresh-current-variant');
    const factory=factoryFactory({origin:host.location.origin,WorkerClass:host.Worker,nowMs:()=>host.performance.now(),onProgress:progress=>{if(!closed)send({kind:PROGRESS,context,id:last,progress});}});creating=factory.create(m.payload.profile);const created=await creating;creating=null;if(closed)throw Error('original-flow-retired-during-initialization');session=created;result={ready:true,workerTransport:TRANSPORT,factoryProtocol:PROTOCOL,artifacts:ARTIFACTS,nativeQualified:false,metricPose:null};
   }else if(m.action==='process'){if(!session)throw Error('original-flow-session-required');mark('webview-worker-process-begin');result=await session.process(m.payload);mark('webview-worker-process-complete');}
   else if(m.action==='dispose'){if(!session)throw Error('original-flow-session-required');const owned=session;result=await owned.dispose();lastDisposal=result;session=null;}
   else throw Error('original-flow-webview-action');
   if(!closed){mark('webview-result-encode-begin');send({kind:'native-worker-result/v1',context,id:m.id,result});}
   if(!closed&&m.action!=='hello'){const footer=await (session?.waitDurable?.()??result.researchFooter);if(!footer)throw Error('public-host-durable-required');send({kind:DURABLE,context,id:m.id,footer});}
  }catch(error){try{if(m&&context!==null&&!closed)send({kind:'native-worker-result/v1',context,id:m.id,error:String(error.message).slice(0,256)});}finally{retire();}}
  finally{pending=false;}
 }
 host.addEventListener('message',receive);host.document.addEventListener('message',receive);host.addEventListener('pagehide',retire);return Object.freeze({retire});
}
