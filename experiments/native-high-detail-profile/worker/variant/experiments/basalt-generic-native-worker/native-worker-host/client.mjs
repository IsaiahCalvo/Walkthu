// SPDX-License-Identifier: MIT
import{ownSoftwareContext}from'../software-context.mjs';
import{progressRecord}from'./telemetry.mjs';
import{PROTOCOL,AUTHORITY,TRANSPORT,ARTIFACTS,boundedData}from'./contract.mjs';
/** Dependency-injected standard Worker factory, compatible with actual native controller. */
export function createNativeFlowWorkerFactory({origin,WorkerClass=globalThis.Worker,nowMs=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout,onProgress=()=>{}}){
 const url=new URL(origin);if(url.origin!==origin||url.protocol!=='http:'||url.hostname!=='127.0.0.1'||typeof WorkerClass!=='function')throw Error('verified-native-loopback-origin-required');
 let used=false;
 return Object.freeze({protocol:PROTOCOL,authority:AUTHORITY,artifacts:ARTIFACTS,
  async create(profile){
   if(used)throw Error('fresh-native-worker-factory-required');used=true;let softwareContext=null;let worker=null,pending=null,last=0,retired=false,disposed=false,lastNow=null,terminationRequested=false,abiDisposalConfirmed=false,failureDisposal=null;
   function now(){const t=nowMs();if(!Number.isFinite(t)||t<0||lastNow!==null&&t<lastNow)throw Error('native-worker-host-clock');lastNow=t;return t;}
   function terminate(reason){retired=true;if(worker){worker.onmessage=null;worker.onerror=null;worker.terminate();terminationRequested=true;worker=null;}if(pending){const p=pending;pending=null;clearTimer(p.timer);p.reject(Error(reason));}}
   function rpc(action,body={},fixedDeadline=null){
    if(retired||!worker||pending)return Promise.reject(Error('native-worker-retired-or-one-flight'));
    const sent=now(),deadline=fixedDeadline??sent+(action==='create'?5000:900),id=++last;if(sent>=deadline){terminate('native-worker-rpc-deadline');return Promise.reject(Error('native-worker-rpc-deadline'));}
    return new Promise((resolve,reject)=>{const timer=setTimer(()=>terminate('native-worker-rpc-deadline'),deadline-sent);pending={id,sent,deadline,timer,resolve,reject,progressOrdinal:0};try{worker.postMessage({transport:TRANSPORT,id,action,...body});}catch(error){terminate('native-worker-post-failed');}});
   }
   const initializationBegan=now();
   try{
    const owned=boundedData(profile,65536);worker=new WorkerClass(origin+'/native-worker.js');worker.onerror=()=>terminate('native-worker-error');
    worker.onmessage=({data})=>{
     const p=pending;if(!p||data?.transport!==TRANSPORT||data.id!==p.id){terminate('native-worker-unexpected-response');return;}
     let received;try{received=now();}catch{terminate('native-worker-host-clock');return;}
     if(received<p.sent||received>=p.deadline){terminate('native-worker-late-response');return;}
     if(data.status==='progress'){let record;try{record=progressRecord(data.progress);if(record.rpc!==p.id||record.realm!=='high-detail-original-flow-native-worker'||record.ordinal!==p.progressOrdinal++)throw Error('progress-rpc-or-order');}catch{terminate('native-worker-progress-contract');return;}try{onProgress(record);}catch{}return;}
     if(data.status!=='ok'){try{const d=boundedData(data.disposalReceipt??null,32768);if(data.disposalConfirmed===true&&d?.disposed===true&&d.nativeQualified===false&&d.frontendRetirement?.noPoisonedAbiReentry===true&&d.hostRetirement?.poisonedAbiReentry===false&&d.hostRetirement?.workerTerminationRequired===true&&['disposed','poisoned'].includes(d.hostRetirement?.afterState)){failureDisposal=d;abiDisposalConfirmed=true;}}catch{}terminate('native-worker-operation-failed:'+String(data.reason??'unknown').slice(0,128));return;}
     let result;try{result=boundedData(data.result,131072);}catch{terminate('native-worker-response-cap');return;}
     pending=null;clearTimer(p.timer);p.resolve(result);
    };
    const ready=await rpc('create',{profile:owned},initializationBegan+5000);if(ready.ready!==true||ready.nativeQualified!==false||ready.numericalParity!=='failed'||ready.geometricVerification!==null)throw Error('native-worker-ready-contract');softwareContext=ownSoftwareContext(ready.genericSoftwareContext,owned);
   }catch(error){terminate('native-worker-create-failed');throw error;}
   return Object.freeze({softwareContext,
    retire(){terminate('native-worker-owner-retired');return{workerTerminationRequested:terminationRequested,abiDisposalConfirmed,failureDisposal,nativeQualified:false};},
    process(packet){if(disposed)return Promise.reject(Error('native-worker-disposed'));try{return rpc('process',{packet:boundedData(packet,524288)}).then(result=>{try{ownSoftwareContext(result?.backend?.genericSoftwareContext,profile,softwareContext);return result;}catch(error){terminate('generic-worker-context-invalid');throw error;}});}catch(error){terminate('native-worker-packet-failed');return Promise.reject(error);}},
    async dispose(){if(disposed)throw Error('native-worker-disposal-already-observed');if(retired||!worker)throw Error('native-worker-disposal-unconfirmed');try{const result=await rpc('dispose');if(result?.disposed!==true)throw Error('native-worker-disposal-unconfirmed');disposed=true;abiDisposalConfirmed=true;return{...result,workerTerminationRequested:true};}finally{terminate('native-worker-retired');}}
   });
  }
 });
}
