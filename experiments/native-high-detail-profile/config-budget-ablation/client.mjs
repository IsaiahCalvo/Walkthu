// SPDX-License-Identifier: MIT
import{progressRecord}from'./telemetry.mjs';
import{PROTOCOL,AUTHORITY,TRANSPORT,ARTIFACTS,DURABLE,boundedData}from'./contract.mjs';
/** Dependency-injected standard Worker factory, compatible with actual native controller. */
export function createNativeFlowWorkerFactory({origin,WorkerClass=globalThis.Worker,nowMs=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout,onProgress=()=>{}}){
 const url=new URL(origin);if(url.origin!==origin||url.protocol!=='http:'||url.hostname!=='127.0.0.1'||typeof WorkerClass!=='function')throw Error('verified-native-loopback-origin-required');
 let used=false;
 return Object.freeze({protocol:PROTOCOL,authority:AUTHORITY,artifacts:ARTIFACTS,
  async create(profile){
   if(used)throw Error('fresh-native-worker-factory-required');used=true;let worker=null,pending=null,last=0,retired=false,disposed=false,lastNow=null,terminationRequested=false,abiDisposalConfirmed=false,tail=null,lastComplete=0,actualGenericAdmission=null;
   function now(){const t=nowMs();if(!Number.isFinite(t)||t<0||lastNow!==null&&t<lastNow)throw Error('native-worker-host-clock');lastNow=t;return t;}
   function terminate(reason){retired=true;if(tail&&!tail.done)tail.reject(Error(reason));if(worker){worker.onmessage=null;worker.onerror=null;worker.terminate();terminationRequested=true;worker=null;}if(pending){const p=pending;pending=null;clearTimer(p.timer);p.reject(Error(reason));}}
   async function waitDurable(){if(!tail)throw Error('public-durable-not-requested');const owned=tail;if(owned.done)return owned.promise;const allowance=owned.deadline-now();if(!Number.isFinite(allowance)||allowance<=0){terminate('public-worker-durable-deadline');throw Error('public-worker-durable-deadline');}let timer;try{return await Promise.race([owned.promise,new Promise((_,reject)=>{timer=setTimer(()=>{terminate('public-worker-durable-deadline');reject(Error('public-worker-durable-deadline'));},allowance);})]);}finally{clearTimer(timer);}}
   function rpc(action,body={},fixedDeadline=null){
    if(retired||!worker||pending||tail&&!tail.done)return Promise.reject(Error('native-worker-retired-or-one-flight'));
    const sent=now(),deadline=fixedDeadline??sent+(action==='create'?5000:900),id=++last;if(sent>=deadline){terminate('native-worker-rpc-deadline');return Promise.reject(Error('native-worker-rpc-deadline'));}
    let resolveTail,rejectTail;const promise=new Promise((resolve,reject)=>{resolveTail=resolve;rejectTail=reject;});void promise.catch(()=>{});tail={id,done:false,promise,resolve:resolveTail,reject:rejectTail};
    return new Promise((resolve,reject)=>{const timer=setTimer(()=>terminate('native-worker-rpc-deadline'),deadline-sent);pending={id,sent,deadline,timer,resolve,reject,progressOrdinal:0};try{worker.postMessage({transport:TRANSPORT,id,action,...body});}catch(error){terminate('native-worker-post-failed');}});
   }
   const initializationBegan=now();
   try{
    const owned=boundedData(profile,65536);worker=new WorkerClass(origin+'/native-worker.js');worker.onerror=()=>terminate('native-worker-error');
    worker.onmessage=({data})=>{
     if(data?.transport===TRANSPORT&&data?.status==='durable'){try{if(!tail||tail.done||data.id!==tail.id||data.id!==lastComplete||data.footer?.id!==data.id||!Number.isSafeInteger(data.footer.bodyBytes)||data.footer.bodyBytes<1||data.footer.bodyBytes>1048576||!/^[a-f0-9]{64}$/.test(data.footer.sha256)||!Number.isFinite(data.footer.journalWallMs)||data.footer.journalWallMs<0||data.footer.journalWallMs>=5000)throw Error('public-worker-durable-contract');if(!Number.isFinite(tail.deadline)||now()>=tail.deadline)throw Error('public-worker-durable-deadline');tail.done=true;tail.resolve(boundedData(data.footer,2048));}catch{terminate('public-worker-durable-contract');}return;}
     const p=pending;if(!p||data?.transport!==TRANSPORT||data.id!==p.id){terminate('native-worker-unexpected-response');return;}
     let received;try{received=now();}catch{terminate('native-worker-host-clock');return;}
     if(received<p.sent||received>=p.deadline){terminate('native-worker-late-response');return;}
     if(data.status==='progress'){let record;try{record=progressRecord(data.progress);if(record.rpc!==p.id||record.realm!=='provided-public-flow-worker'||record.ordinal!==p.progressOrdinal++)throw Error('progress-rpc-or-order');}catch{terminate('native-worker-progress-contract');return;}try{onProgress(record);}catch{}return;}
     if(data.status!=='ok'){terminate('native-worker-operation-failed:'+String(data.reason??'unknown').slice(0,128));return;}
     let result;try{result=boundedData(data.result,131072);}catch{terminate('native-worker-response-cap');return;}
     pending=null;lastComplete=p.id;tail.deadline=received+5000;clearTimer(p.timer);p.resolve(result);
    };
    const ready=await rpc('create',{profile:owned},initializationBegan+5000);if(ready.ready!==true||ready.nativeQualified!==false||ready.numericalParity!=='failed'||ready.geometricVerification!==null)throw Error('native-worker-ready-contract');actualGenericAdmission=boundedData(ready.actualGenericAdmission,32768);if(actualGenericAdmission.status!=='actual-created-before-first-frame')throw Error('actual-generic-create-admission');
   }catch(error){terminate('native-worker-create-failed');throw error;}
   return Object.freeze({
    waitDurable,actualGenericAdmission,
    retire(){terminate('native-worker-owner-retired');return{workerTerminationRequested:terminationRequested,abiDisposalConfirmed,nativeQualified:false};},
    process(packet){if(disposed)return Promise.reject(Error('native-worker-disposed'));try{return rpc('process',{packet:boundedData(packet,524288)});}catch(error){terminate('native-worker-packet-failed');return Promise.reject(error);}},
    async dispose(){if(disposed)throw Error('native-worker-disposal-already-observed');if(retired||!worker)throw Error('native-worker-disposal-unconfirmed');try{const result=await rpc('dispose');if(result?.disposed!==true)throw Error('native-worker-disposal-unconfirmed');const researchFooter=await waitDurable();disposed=true;abiDisposalConfirmed=true;return{...result,researchFooter,workerTerminationRequested:true};}finally{terminate('native-worker-retired');}}
   });
  }
 });
}
