// MIT. UI receives bounded product completion/candidate + separate durable footer only.
(() => {
 let worker=null,pending=null,draining=null,next=0,retired=false,pulse=null;
 const heartbeat={startMs:null,lastMs:null,maximumGapMs:0,samples:0,phase:'setup',gaps:[]};
 function sample(){const now=performance.now();if(!Number.isFinite(now)||now<heartbeat.lastMs)throw Error('page-clock-rollback');const gap=now-heartbeat.lastMs;heartbeat.lastMs=now;heartbeat.maximumGapMs=Math.max(heartbeat.maximumGapMs,gap);heartbeat.samples++;if(heartbeat.gaps.length>=8192)throw Error('heartbeat-evidence-cap');heartbeat.gaps.push({gapMs:gap,monotonicMs:now,timeOrigin:performance.timeOrigin,phase:heartbeat.phase});}
 function retire(reason){if(retired)return;retired=true;if(worker){worker.onmessage=null;worker.onerror=null;worker.terminate();worker=null;}if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(Error(reason));}if(draining){clearTimeout(draining.timer);draining.reject(Error(reason));}}
 function rpc(action,body={},transfer=[]){
  if(retired||pending||draining||!worker)return Promise.reject(Error('one-flight-retired-or-undrained'));
  const id=++next,sent=performance.now(),cap=action==='init'?5000:900;
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>retire('real-worker-rpc-deadline'),cap);pending={id,sent,deadline:sent+cap,resolve,reject,timer};worker.postMessage({id,action,...body},transfer);});
 }
 window.waitFlowDurable=async id=>{
  const owned=draining;if(!owned||owned.id!==id)throw Error('matching-owned-durable-tail-required');
  const footer=await owned.promise;if(draining!==owned)throw Error('durable-owner-changed');clearTimeout(owned.timer);draining=null;heartbeat.phase='ready';return footer;
 };
 window.startFlow=async({researchInbox})=>{
  if(worker||heartbeat.startMs!==null)throw Error('fresh-page-worker-only');heartbeat.startMs=heartbeat.lastMs=performance.now();pulse=setInterval(sample,20);
  worker=new Worker('/worker.js');worker.onerror=e=>retire('actual-worker-error:'+e.message);
  worker.onmessage=({data})=>{
   const now=performance.now();
   if(data.kind==='error'){retire(data.reason||'actual-worker-failed');return;}
   if(data.kind==='durable'){
    const owned=draining;if(!owned||data.id!==owned.id){retire('unexpected-durable-footer');return;}
    if(!Number.isFinite(now)||now<owned.sent||now>=owned.deadline){retire('late-durable-tail');return;}
    owned.resolve(data.footer);return;
   }
   const owned=pending;
   if(data.kind!=='complete'||data.status!=='ok'||!owned||data.id!==owned.id){retire('unexpected-worker-response');return;}
   if(!Number.isFinite(now)||now<owned.sent||now>=owned.deadline){retire('late-or-clock-rollback-worker-response');return;}
   pending=null;clearTimeout(owned.timer);
   let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});void promise.catch(()=>undefined);
   const timer=setTimeout(()=>retire('real-durable-tail-deadline'),5000);draining={id:data.id,sent:now,deadline:now+5000,promise,resolve,reject,timer};
   owned.resolve({...data,pageReceiptMs:now,pageTimeOrigin:performance.timeOrigin,rpcWallMs:now-owned.sent});
  };
  heartbeat.phase='init';const result=await rpc('init',{researchInbox});heartbeat.phase='research-init-drain';return result;
 };
 window.processFlow=async(header,encoded)=>{
  const began=performance.now(),watchdog=setTimeout(()=>retire('real-frame-watchdog-1001ms'),1001);
  try{heartbeat.phase='packet-decode';const binary=atob(encoded),pixels=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)pixels[i]=binary.charCodeAt(i);if(pixels.byteLength!==76800)throw Error('exact-frame-byte-cap');heartbeat.phase='processing';const result=await rpc('frame',{header,pixels:pixels.buffer},[pixels.buffer]);const finished=performance.now();if(finished<began||finished>=began+1000){retire('real-frame-deadline');throw Error('real-frame-deadline');}heartbeat.phase='research-durable-drain';return{...result,pageFrameWallMs:finished-began};}finally{clearTimeout(watchdog);}
 };
 window.stopFlow=async()=>{
  let disposal=null,footer=null,error=null;heartbeat.phase='dispose';
  try{if(!retired&&worker){disposal=await rpc('dispose');footer=await window.waitFlowDurable(disposal.id);}}catch(e){error=String(e.message);}
  finally{retire('case-retired');if(pulse!==null)clearInterval(pulse);pulse=null;sample();}
  return{disposal,footer,error,heartbeat,workerTerminated:worker===null,pending:pending!==null,undrained:draining!==null&&!footer,uiGatePassed:heartbeat.samples>=2&&heartbeat.maximumGapMs<=250,nativeQualified:false};
 };
})();
