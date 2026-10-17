// SPDX-License-Identifier: MIT
import {PROTOCOL,LIMITS,data,text,integer,freeze,sourceScope,copyRead,header,parse,validGauge,copyModel,validateFrameSource} from './protocol.mjs';
let nextChannel=0;

/** Owns a bounded FIFO and logical authority, never a tracker or solver. The
 * managed local WebView is the sole response transport; there is no network API.
 */
export function createIsolatedGaugeBridge({sessionKey,model,onChange,send,now=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout}){
 text(sessionKey);model=copyModel(model);const retired=new Map();const channel=`phone-lab-worker:${sessionKey}:${++nextChannel}`;
 let active=false,disposed=false,ready=false,everReady=false,current=null,generation=0,pumping=false,publishing=false,transportBound=false,helloSequence=0,pendingHello=null,acceptedHello=0;
 const authority={sourceQualified:false,calibrationQualified:false,hardwareQualified:false,positionM:null,metricScale:null,
  physicalUp:null,physicalFloorId:null,walkingHeadingRad:null,captureClock:null,nativeFrameId:null};
 function publish(entry,state,reason,fields={}){
  if(entry&&current!==entry&&state!=='retired'&&state!=='unavailable')return;
  const previousPublication=publishing;publishing=true;
  try{const result=onChange(freeze({kind:state==='retired'||state==='unavailable'?'withdrawn':fields.cameraGauge?'camera-gauge':'status',
   state,reason,cameraGauge:null,currentSource:null,queueReads:entry?.queue.length??0,
   sourceAuthority:'worker-clone-of-held-parent-scope-not-native-attestation',...authority,...fields}));
   if(result!==undefined){try{Promise.prototype.then.call(result,()=>{},()=>{});}catch{}if(current===entry)retire('worker-ui-must-be-synchronous');}
  }catch{if(current===entry)retire('worker-ui-failed');}
  finally{publishing=previousPublication;}
 }
 function held(entry){
  if(!entry||current!==entry||!active||disposed)return false;
  try{const field=Object.getOwnPropertyDescriptor(entry.pipeline,'localFeatureSource');
   const scope=sourceScope(entry.pipeline);
   return current===entry&&active&&!disposed&&field?.value===entry.producer&&JSON.stringify(scope)===entry.sourceJson;
  }catch{return false;}
 }
 function retire(reason,unavailable=false){
  const entry=current;if(!entry)return;current=null;retired.set(entry.generation,entry.scope.epoch);
  if(entry.timer!==null)clearTimer(entry.timer);if(entry.displayTimer!==null)clearTimer(entry.displayTimer);entry.timer=null;entry.displayTimer=null;entry.queue.length=0;entry.flight=null;
  // Withdrawal is synchronous even while old worker mathematics cannot be preempted.
  publish(entry,unavailable?'unavailable':'retired',reason);
  try{send(JSON.stringify({protocol:PROTOCOL,channel,kind:'close',generation:entry.generation}));}catch{}
 }
 function issue(entry,command,flight){
  if(!held(entry)){retire('worker-owner-or-producer-changed');return;}
  const message=JSON.stringify({protocol:PROTOCOL,channel,generation:entry.generation,...command});
  if(message.length>LIMITS.messageChars){retire('worker-message-overflow');return;}
  entry.flight=flight;entry.timer=setTimer(()=>{if(current===entry)retire('worker-ack-timeout',true);},LIMITS.ackMs);
  try{send(message);}catch{retire('worker-transport-failed',true);}
  if(current===entry&&!held(entry))retire('worker-owner-or-producer-changed');
 }
 function requestHello(){
  if(disposed||!transportBound||ready)return;
  if(pendingHello===null){if(helloSequence>=1024){retire('worker-hello-lifetime-cap',true);return;}pendingHello=++helloSequence;}
  try{send(JSON.stringify({protocol:PROTOCOL,channel,kind:'hello',helloId:pendingHello}));}
  catch{retire('worker-transport-unavailable',true);}
 }
 function pump(){
  const entry=current;if(!entry||!ready||entry.flight||pumping)return;
  pumping=true;
  try{
   if(!entry.initialized)issue(entry,{kind:'init',owner:entry.owner,scope:entry.scope,model},{kind:'init'});
   else if(entry.queue.length){const item=entry.queue.shift();issue(entry,{kind:'read',read:item.read},{kind:'read',...item});}
  }finally{pumping=false;}
 }
 const api={channel,
  setActive(value){active=value===true&&!disposed;if(!active)retire('camera-source-suspended');},
  attachPipeline(pipeline){
   if(publishing)return()=>{};
   retire('camera-source-replaced');if(!active||disposed)return()=>{};
   let scope;try{scope=sourceScope(pipeline);}catch{publish(null,'unavailable','worker-source-declaration-unavailable');return()=>{};}
   if(generation>=64){publish(null,'unavailable','worker-source-lifetime-cap');return()=>{};}
   const g=++generation,epoch=`phone-lab:${sessionKey}:${g}`;
   const owner=freeze({ownerId:'local-phone-lab',walkthroughId:'unregistered-phone-lab',navigationNonce:epoch,requestId:epoch,webSessionId:sessionKey,ownerEpoch:epoch});
   const entry={pipeline,producer:Object.getOwnPropertyDescriptor(pipeline,'localFeatureSource').value,scope,sourceJson:JSON.stringify(scope),
    generation:g,owner,queue:[],flight:null,timer:null,displayTimer:null,displayedOrdinal:null,initialized:false,last:-1,lastReceipt:null};
   current=entry;publish(entry,'waiting',ready?'worker-initializing':'worker-host-starting');
   if(!ready)entry.timer=setTimer(()=>{if(current===entry)retire('worker-host-unavailable',true);},LIMITS.ackMs);
   if(!ready&&everReady)requestHello();
   pump();return()=>{if(current===entry)retire('camera-source-closed');};
  },
  onLocalFeatures(raw){
   const entry=current;if(!entry)return;if(!held(entry)){retire('worker-owner-or-producer-changed');return;}
   try{
    const epoch=Object.getOwnPropertyDescriptor(raw,'epoch');if(!epoch||!('value'in epoch)||epoch.value!==entry.scope.epoch)return;
    const read=copyRead(raw,entry.scope);
    if(!held(entry))throw Error('worker-owner-changed-during-copy');
    if(read.readOrdinal!==entry.last+1||entry.lastReceipt!==null&&read.receiptClock.beforeMs<entry.lastReceipt)throw Error('worker-complete-read-order');
    if(entry.queue.length+(entry.flight?.kind==='read'?1:0)>=LIMITS.queueReads){retire('worker-queue-overflow',true);return;}
    if(entry.displayedOrdinal!==null){entry.displayedOrdinal=null;if(entry.displayTimer!==null)clearTimer(entry.displayTimer);entry.displayTimer=null;publish(entry,'waiting','worker-current-read-pending');}
    entry.last=read.readOrdinal;entry.lastReceipt=read.receiptClock.afterMs;entry.queue.push({read,enqueuedMs:now()});pump();
   }catch{retire('worker-read-invalid');}
  },
  receive(message){
   if(disposed)return;
   let row;try{row=parse(message);if(row.protocol!==PROTOCOL||row.channel!==channel)throw Error('worker-channel');}
   catch{retire('worker-response-invalid',true);return;}
   if(row.kind==='available'){
    try{data(row,['protocol','channel','kind']);
     if(ready){ready=false;pendingHello=null;retire('worker-document-reloaded',true);}
     requestHello();
    }catch{ready=false;retire('worker-hello-invalid',true);}return;
   }
   if(row.kind==='ready'){
    try{
     data(row,['protocol','channel','kind','helloId']);integer(row.helloId,1,1024);
     if(row.helloId===acceptedHello||row.helloId<acceptedHello)return;
     if(row.helloId!==pendingHello)throw Error('worker-unrequested-hello');
     ready=true;everReady=true;acceptedHello=row.helloId;pendingHello=null;
     if(current?.timer!==null&&current){clearTimer(current.timer);current.timer=null;}pump();
    }catch{ready=false;retire('worker-hello-invalid',true);}return;
   }
   const entry=current;
   // Queued replies from a retired native context have no authority over a replacement.
   if(!entry)return;
   try{integer(row.generation,1,64);}catch{retire('worker-response-generation',true);return;}
   if(row.generation!==entry.generation){
    if(retired.has(row.generation)&&['result','initialized','failed','closed'].includes(row.kind)&&(!Object.hasOwn(row,'sourceEpoch')||row.sourceEpoch===retired.get(row.generation)))return;
    retire('worker-response-foreign-generation',true);return;
   }
   if(!held(entry)){retire('worker-owner-or-producer-changed');return;}
   try{
    if(row.kind==='failed'){data(row,['protocol','channel','kind','generation','reason']);text(row.reason,160);retire('worker-context-failed',true);return;}
    if(row.kind==='closed')throw Error('worker-unexpected-close');
    if(row.kind==='initialized'){
     data(row,['protocol','channel','kind','generation','sourceEpoch']);if(entry.flight?.kind!=='init'||entry.initialized||row.sourceEpoch!==entry.scope.epoch)throw Error('worker-init-ack');
     clearTimer(entry.timer);entry.timer=null;entry.flight=null;entry.initialized=true;pump();return;
    }
    const r=data(row,['protocol','channel','kind','generation','sourceEpoch','readOrdinal','readHeader','state','reason','cameraGauge','estimatorSource','timing']);
    const flight=entry.flight;if(r.kind!=='result'||flight?.kind!=='read'||r.readOrdinal!==flight.read.readOrdinal||r.sourceEpoch!==entry.scope.epoch||JSON.stringify(r.readHeader)!==JSON.stringify(header(flight.read)))throw Error('worker-response-source');
    text(r.reason,160);if(!['off','unavailable','waiting','tracking','retired'].includes(r.state))throw Error('worker-response-state');
    const timing=data(r.timing,['clock','semantics','beforeMs','afterMs']);if(timing.clock!=='isolated-js-performance'||timing.semantics!=='processing-only-not-acquisition'||!Number.isFinite(timing.beforeMs)||!Number.isFinite(timing.afterMs)||timing.beforeMs<0||timing.afterMs<timing.beforeMs)throw Error('worker-timing');
    const estimatorSource=validateFrameSource(r.estimatorSource,flight.read,entry.owner,entry.scope,model);
    const gauge=validGauge(r.cameraGauge,r.readOrdinal,`${entry.owner.ownerEpoch}:request:${r.readOrdinal+1}`);
    if(gauge&&(!estimatorSource||r.state!=='tracking'))throw Error('worker-gauge-state');
    if(!held(entry))throw Error('worker-owner-changed-during-response');
    clearTimer(entry.timer);entry.timer=null;entry.flight=null;
    const age=now()-flight.enqueuedMs;if(!Number.isFinite(age)||age<0)throw Error('worker-host-clock');
    // The reviewed producer stamps this SAME parent JS performance clock before
    // frontend work. Queue age alone misses a slow frontend or pre-queue delay.
    const sourceReceiptAge=now()-flight.read.receiptClock.afterMs;
    const lag=age>LIMITS.freshMs||!Number.isFinite(sourceReceiptAge)||sourceReceiptAge<0||sourceReceiptAge>LIMITS.freshMs||entry.last!==r.readOrdinal;
    publish(entry,lag?'lagging':r.state,lag?'worker-result-not-current':r.reason,{cameraGauge:lag?null:gauge,
     currentSource:lag||!gauge?null:{epoch:entry.scope.epoch,readOrdinal:r.readOrdinal,receiptClock:flight.read.receiptClock},
     bridgeQueueAndRoundTripAgeMs:age,sourceReceiptAgeMs:Number.isFinite(sourceReceiptAge)?sourceReceiptAge:null,
     freshnessClockRelation:'same-parent-js-performance-receipt-only-not-acquisition',workerTiming:timing});
    if(gauge&&!lag&&current===entry){
     const remaining=LIMITS.freshMs-Math.max(now()-flight.enqueuedMs,now()-flight.read.receiptClock.afterMs);
     if(!Number.isFinite(remaining)||remaining<=0)publish(entry,'lagging','worker-current-result-expired');
     else{entry.displayedOrdinal=r.readOrdinal;entry.displayTimer=setTimer(()=>{if(current===entry&&entry.displayedOrdinal===r.readOrdinal){entry.displayedOrdinal=null;entry.displayTimer=null;publish(entry,'lagging','worker-current-result-expired');}},remaining);}
    }
    if(!held(entry)){retire('worker-owner-or-producer-changed');return;}
    if(['retired','unavailable'].includes(r.state)){retire('worker-estimator-withdrawn',r.state==='unavailable');return;}
    pump();
   }catch{retire('worker-response-invalid',true);}
  },
  transportAttached(){transportBound=true;requestHello();},
  workerFailed(){ready=false;pendingHello=null;retire('worker-native-host-unavailable',true);},
  workerDetached(){ready=false;pendingHello=null;transportBound=false;retire('worker-native-view-detached');},
  dispose(){disposed=true;active=false;retire('worker-host-disposed');},
  snapshot(){return freeze({active,disposed,ready,generation:current?.generation??null,queued:current?.queue.length??0,
   inFlight:current?.flight?.kind??null,cameraGauge:null});},
 };
 return Object.freeze(api);
}
