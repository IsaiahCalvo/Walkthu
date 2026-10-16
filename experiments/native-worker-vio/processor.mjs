// Original MIT. Structural IndoorCaptureProcessor; source-buffer/native ACKs are not backend pose authority.
import{createNativeInputAdapter}from'./adapter.mjs';import{createImuSynchronizer}from'./imu.mjs';import{ARTIFACT}from'./artifact.mjs';import{copyData,freeze}from'./data.mjs';
export function createNativeWorkerProcessor({getClient,deriveProfile,moduleUrl,nowMs=()=>performance.now(),onState=()=>{},onReset=()=>{},onCandidate=()=>{}}){
 if(typeof getClient!=='function'||typeof deriveProfile!=='function')throw Error('native-ready-processor-options');
 let generation=0,phase='waiting-host',reason='not-started',profile=null,input=null,mirror=null,currentClient=null,deferred=[],inFlight=false,waiter=null,lastClock=null;
 let startupFrames=0,startupRecords=0,completed=0,lastBackend=null;
 const snapshot=()=>freeze({phase,reason,generation,startupFramesNotAdmitted:startupFrames,startupImuRecordsUnknown:startupRecords,completedFrames:completed,nativeQualified:false,metricPose:null,graphHealth:null,continuityQualified:null,conditionalEligible:lastBackend?.conditionalEligible===true,lastBackend});
 const emit=(p,r)=>{phase=p;reason=r;try{onState(snapshot());}catch{/* Observer failure cannot orphan a Worker initialization promise. */}};
 function clock(){const n=nowMs();if(!Number.isFinite(n)||n<0||lastClock!==null&&n<lastClock)throw Error('native-processor-receipt-clock-reset');lastClock=n;return n;}
 const candidate=(value,source=null)=>{try{onCandidate(value,source);}catch{/* Presentation observers cannot claim or mutate backend state. */}};
 function fail(why){candidate(null);input?.close();mirror?.close();currentClient?.close(why);if(waiter){clearTimeout(waiter.timer);waiter.reject(Error(why));waiter=null;}deferred=[];emit('failed',why);}
 const unknown=why=>({state:'unknown',featureCount:0,reason:why});
 function checkWaiter(){if(!waiter)return;try{if(clock()>=waiter.deadline)throw Error('native-first-later-source-wait-deadline');const prepared=mirror.prepare(waiter.sourceNs);if(prepared){const w=waiter;waiter=null;clearTimeout(w.timer);w.resolve(prepared);}}catch(e){fail(e.message);}}
 return Object.freeze({
  snapshot,
  processImu(batch){
   if(phase==='failed')throw Error(reason);
   const count=Array.isArray(batch?.samples)?batch.samples.length:0;if(count<1||count>32)throw Error('native-source-batch-size');
   if(phase!=='ready'){startupRecords+=count;if(!Number.isSafeInteger(startupRecords))throw Error('native-startup-counter-overflow');emit(phase,'startup-source-explicitly-unadmitted');return;}
   try{const receipt=input.acceptImu(batch);if(mirror.snapshot().pending)deferred.push(receipt.ownedBatch);else mirror.ingest(receipt.ownedBatch);checkWaiter();}catch(e){fail(e.message);throw e;}
  },
  async processFrame(frame){
   if(phase==='failed')throw Error(reason);if(inFlight)throw Error('native-processor-frame-backpressure');
   const client=getClient();
   if(!profile){
    startupFrames++;if(!Number.isSafeInteger(startupFrames))throw Error('native-startup-counter-overflow');
    if(client?.snapshot().phase==='closed'){fail('native-webview-host-unavailable');throw Error(reason);}
    if(client?.snapshot().phase!=='capable'){emit('waiting-host','native-runtime-host-not-ready');return unknown('native-runtime-host-not-ready');}
    let p;try{p=deriveProfile(frame);}catch(e){emit('waiting-model',String(e.message||e).slice(0,128));return unknown('current-declared-model-unavailable');}
    profile=p;currentClient=client;input=createNativeInputAdapter({profile,deriveProfile});mirror=createImuSynchronizer(profile);const ownedGeneration=generation;
    emit('initializing','real-module-and-current-model-startup-source-unadmitted');
    // No generated warmup or source replay: real startup frames/IMU remain explicitly unknown, not silently queued/dropped.
    client.initialize({cameraPrior:profile.cameraPrior,declaration:profile.declaration,configText:profile.files['config.json'],moduleUrl,moduleBytes:ARTIFACT.moduleBytes,moduleSha256:ARTIFACT.moduleSha256}).then(()=>{if(generation!==ownedGeneration||currentClient!==client){client.close('superseded-native-initialization');return;}emit('ready','actual-worker-ready-awaiting-bracketed-source');},e=>{if(generation===ownedGeneration)fail(String(e.message||e).slice(0,128));});
    return unknown('real-native-worker-initializing');
   }
   if(phase==='initializing'){startupFrames++;emit(phase,'startup-source-explicitly-unadmitted');return unknown('real-native-worker-initializing');}
   if(phase!=='ready'||currentClient!==client){fail('native-runtime-context-reset');throw Error(reason);}
   if(!mirror.hasInitialPastGrid(frame.sourceClock.value)){startupFrames++;emit('ready','initial-IMU-coverage-not-yet-admitted');return unknown('initial-IMU-coverage-not-yet-admitted');}
   inFlight=true;const ownedGeneration=generation;let started,deadline,wholeTimer;
   try{started=clock();deadline=started+1000;
    // Prepare requires actual independent sources beyond this camera; total frame budget stays1000ms, Worker RPC900ms.
    let prepared=mirror.prepare(frame.sourceClock.value);
    if(!prepared)prepared=await new Promise((resolve,reject)=>{const sourceDeadline=started+100;waiter={sourceNs:frame.sourceClock.value,deadline:sourceDeadline,resolve,reject,timer:setTimeout(()=>{if(generation===ownedGeneration)fail('native-first-later-source-wait-deadline');},Math.max(0,sourceDeadline-clock()))};});
    if(clock()>=deadline||generation!==ownedGeneration)throw Error('native-processor-frame-deadline-or-generation');
    wholeTimer=setTimeout(()=>{if(generation===ownedGeneration)fail('native-processor-total-frame-deadline');},Math.max(0,deadline-clock()));
    const packet=input.prepareFrame(frame);if(clock()>=deadline)throw Error('native-processor-deadline-before-post');const result=await client.process(packet);
    if(clock()>=deadline||generation!==ownedGeneration||phase!=='ready')throw Error('native-processor-late-or-retired-result');
    if(result.diagnostic?.frontendProcessed!==true||result.backend?.resetRequired)throw Error(result.diagnostic?.reason||'native-worker-source-not-processed');
    const actual=result.backend?.actualConsumedNs;if(typeof actual!=='string')throw Error('native-worker-consumed-watermark-missing');const corroborated=mirror.commit(actual);
    if(JSON.stringify(corroborated.backendConsumedGridTimes)!==JSON.stringify(result.backend.backendConsumedGridTimes)||JSON.stringify(corroborated.contributingNativeOrdinals)!==JSON.stringify(result.backend.contributingNativeOrdinals)||JSON.stringify(corroborated.contributingNativeSources)!==JSON.stringify(result.backend.contributingNativeSources))throw Error('native-derived-consumption-mismatch');
    input.complete(result);for(const batch of deferred)mirror.ingest(batch);deferred=[];
    const d=result.diagnostic;if(!['unknown','seeded','observed'].includes(d.state)||!Number.isSafeInteger(d.observations)||d.observations<0||d.observations>80||typeof d.reason!=='string'||d.reason.length>128)throw Error('native-worker-frontend-result-contract');
    completed++;lastBackend=copyData(result.backend);const value=lastBackend.conditionalCandidate??null;const source=value?copyData({protocol:'native-worker-source-evidence/v1',captureId:frame.token,rawCameraFrameId:frame.frameId,rawCameraFrameEpoch:frame.frameEpoch,rawCameraSourceClock:frame.sourceClock,rawCameraReceiptClock:frame.receiptClock,metadataScope:profile.cameraScope,profileRestartKey:profile.cameraRestartKey,actualBackendConsumedNs:actual,backendConsumedGridTimes:corroborated.backendConsumedGridTimes,contributingNativeSources:corroborated.contributingNativeSources,consumptionMeaning:'dependencies-of-actual-consumed-derived-grid-not-raw-ABI-pop',sourceToHostMapping:null,nativeQualified:false}):null;candidate(value,source);emit('ready','actual-frame-completed-unqualified');return {state:d.state,featureCount:d.observations,reason:d.reason};
   }catch(e){if(generation===ownedGeneration)fail(String(e.message||e).slice(0,128));throw e;}
   finally{clearTimeout(wholeTimer);if(generation===ownedGeneration){if(waiter){clearTimeout(waiter.timer);waiter=null;}inFlight=false;}}
  },
  reset(){candidate(null);generation++;if(!Number.isSafeInteger(generation))throw Error('native-processor-generation-overflow');input?.close();mirror?.close();currentClient?.close('native-processor-reset');if(waiter){clearTimeout(waiter.timer);waiter.reject(Error('native-processor-reset'));waiter=null;}profile=null;input=null;mirror=null;currentClient=null;deferred=[];inFlight=false;lastClock=null;startupFrames=0;startupRecords=0;completed=0;lastBackend=null;emit('waiting-host','native-processor-reset-needs-fresh-context');onReset();}
 });
}
