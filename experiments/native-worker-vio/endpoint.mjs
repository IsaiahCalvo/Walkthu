// Original MIT. Browser-only transport, one owned Worker, real receive-time deadlines.
import { copyData, integer, freeze } from './data.mjs';
export async function createNativeEndpoint({workerUrl,initialization,onPhase=()=>{},signal=null}) {
 const url=new URL(workerUrl,location.href);if(url.origin!==location.origin||url.pathname!=='/native-worker.js'||url.search||url.hash)throw Error('same-origin-native-worker-asset');
 const worker=new Worker(url.href);let pending=null,closed=false,lastClock=null,next=0;
 const now=()=>{const v=performance.now();if(!Number.isFinite(v)||v<0||lastClock!==null&&v<lastClock)throw Error('native-rpc-clock-reset');lastClock=v;return v;};
 function close(reason='native-worker-retired') {if(closed)return;closed=true;signal?.removeEventListener('abort',abort);worker.onmessage=null;worker.onerror=null;worker.terminate();if(pending){clearTimeout(pending.timer);pending.reject(Error(reason));pending=null;}}
 const abort=()=>close('native-worker-owner-aborted');
 worker.onerror=e=>close('native-worker-script-error:'+String(e.message||'unknown').slice(0,180));
 worker.onmessage=event=>{
  if(closed)return;
  try {
   const observed=now();if(pending&&observed>=pending.deadline)throw Error('native-rpc-late-reply:'+pending.action);
   const d=event.data;
   if(d?.phase){if(!pending)throw Error('native-phase-without-owned-rpc');onPhase(copyData(d.phase,4096));return;}
   if(!pending||d?.id!==pending.id)throw Error('native-rpc-unmatched-result');
   if(d.error)throw Error('native-worker-result:'+String(d.error).slice(0,180));
   const result=copyData(d.result,131072),item=pending;pending=null;clearTimeout(item.timer);item.resolve(result);
  }catch(e){close(e.message);}
 };
 signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 function rpc(action,payload) {
  if(closed||pending)return Promise.reject(Error('native-rpc-closed-or-busy'));
  let owned;try{owned=copyData(payload,action==='process'?524288:262144);}catch(e){close(e.message);return Promise.reject(e);}
  return new Promise((resolve,reject)=>{
   let sent;try{sent=now();}catch(e){close(e.message);reject(e);return;}
   const id=integer(next++),allowance=action==='init'?5000:900;
   const timer=setTimeout(()=>close('native-rpc-timeout:'+action+':'+allowance),allowance);
   pending={id,action,deadline:sent+allowance,timer,resolve,reject};
   try{worker.postMessage({id,action,payload:owned});}catch(e){close('native-rpc-post-unknown:'+String(e.message||e).slice(0,180));}
  });
 }
 try{const r=await rpc('init',initialization);if(r.ready!==true||r.nativeQualified!==false||r.metricPose!==null)throw Error('native-worker-init-contract');}
 catch(e){close(e.message);throw e;}
 return Object.freeze({process:packet=>rpc('process',packet),async dispose(){try{const r=await rpc('dispose',{});if(r.disposed!==true||r.hostRetirement?.workerTerminationRequired!==true||r.hostRetirement?.poisonedAbiReentry!==false)throw Error('native-retirement-witness');return r;}finally{close();}},close:()=>close(),snapshot:()=>freeze({closed,oneOutstanding:pending!==null,workerTerminationOnClose:true,nativeQualified:false})});
}
