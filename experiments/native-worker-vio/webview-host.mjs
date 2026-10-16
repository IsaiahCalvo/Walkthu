// Original MIT. Real production WebView host entry, standard Worker; no Playwright or pixel upload.
import{createNativeEndpoint}from'./endpoint.mjs';import{copyData,text}from'./data.mjs';
export function installNativeWorkerWebViewHost(host=globalThis){
 if(typeof host.ReactNativeWebView?.postMessage!=='function')throw Error('native-webview-channel-unavailable');
 let context=null,sequence=-1,pending=false,endpoint=null,initializingAbort=null,closed=false;const seen=new WeakSet();
 const send=v=>{const s=JSON.stringify(v);if(new TextEncoder().encode(s).length>131072)throw Error('native-host-result-cap');host.ReactNativeWebView.postMessage(s);};
 function retire(){if(closed)return;closed=true;host.removeEventListener('message',receive);host.document.removeEventListener('message',receive);host.removeEventListener('pagehide',retire);initializingAbort?.abort();initializingAbort=null;endpoint?.close();endpoint=null;}
 function capability(){return {supported:typeof host.Worker==='function'&&typeof host.WebAssembly?.compile==='function'&&typeof host.WebAssembly?.Exception==='function'&&typeof host.BigInt==='function'&&typeof host.fetch==='function'&&typeof host.crypto?.subtle?.digest==='function',nativeQualified:false,metricPose:null};}
 async function receive(event){
  if(closed||seen.has(event))return;seen.add(event);
  let m;
  try {
   if(typeof event.data!=='string'||new TextEncoder().encode(event.data).length>524288)throw Error('native-host-input-cap');m=copyData(JSON.parse(event.data),524288);
   if(m.kind==='native-worker-retire/v1'){if(m.context!==context&&context!==null)throw Error('native-host-retire-scope');retire();return;}
   if(m.kind!=='native-worker-request/v1'||!Number.isSafeInteger(m.id)||m.id!==sequence+1||pending)throw Error('native-host-one-flight-or-sequence');
   if(context===null){if(m.action!=='hello')throw Error('native-host-handshake-required');context=text(m.context);}if(m.context!==context)throw Error('native-host-context');
   pending=true;sequence=m.id;send({kind:'native-worker-receipt/v1',context,id:m.id,stage:'transport-received'});let result;
   if(m.action==='hello'){if(m.id!==0)throw Error('native-host-no-repeated-hello');result=capability();}
   else if(m.action==='init'){if(endpoint)throw Error('native-host-no-reinitialization');initializingAbort=new AbortController();const created=await createNativeEndpoint({workerUrl:new URL('/native-worker.js',host.location.href).href,initialization:m.payload,signal:initializingAbort.signal});if(closed){created.close();throw Error('native-host-retired-during-initialization');}endpoint=created;result={ready:true,nativeQualified:false,metricPose:null};}
   else if(m.action==='process'){if(!endpoint)throw Error('native-host-no-endpoint');result=await endpoint.process(m.payload);}
   else if(m.action==='dispose'){if(!endpoint)throw Error('native-host-no-endpoint');result=await endpoint.dispose();endpoint=null;}
   else throw Error('native-host-action');
   if(!closed)send({kind:'native-worker-result/v1',context,id:m.id,result});
  }catch(e){try{if(!closed&&m&&context!==null)send({kind:'native-worker-result/v1',context,id:m.id,error:String(e.message||e).slice(0,256)});}catch{}finally{retire();}}
  finally{pending=false;}
 }
 host.addEventListener('message',receive);host.document.addEventListener('message',receive);host.addEventListener('pagehide',retire);
 return Object.freeze({retire});
}
