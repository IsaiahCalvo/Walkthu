// SPDX-License-Identifier: MIT
import {copyData,freeze,ns} from '../native-worker-vio/data.mjs';
import {createNativeProfile} from '../native-worker-vio/profile.mjs';
import {createImuSynchronizer} from './imu.mjs';
import {createOriginalFlowInputAdapter} from './input.mjs';
import {PROTOCOL,AUTHORITY,ARTIFACTS} from './pins.mjs';
import {ownSoftwareContext} from './software-context.mjs';
import {assertImuLossAdmissionEqual,imuLossEvidenceForViewer,createImuLossAdmissionEqualityGuard} from './imu-loss-admission.mjs';
/** One current source/world. Reset retires permanently; ACK remains owned by the
 * real capture controller, not this local source-buffer/Worker completion port. */
export function createOriginalFlowNativeController({factory,deriveProfile,nowMs=()=>performance.now(),maxFeatureCount=80,onState=()=>{},onCandidate=()=>{}}){
 if(factory?.protocol!==PROTOCOL||factory?.authority!==AUTHORITY||typeof factory.create!=='function'||JSON.stringify(factory.artifacts)!==JSON.stringify(ARTIFACTS)||typeof deriveProfile!=='function')throw Error('versioned-native-flow-factory-required');
 if(![80,512].includes(maxFeatureCount))throw Error('native-flow-feature-display-cap');
 let phase='waiting-model',reason='current-native-model-required',generation=0,profile=null,input=null,mirror=null,port=null,initialization=null,creationFailed=false;
 const compareInputMirrorAdmission=createImuLossAdmissionEqualityGuard();
 let backendAdmitted=false,softwareContext=null;
 let retired=false,failure=false,flight=null,backendFlight=null,closing=null,waiter=null,deferred=[],startupFrames=0,startupImu=0,completed=0,observations=null,lastClock=null,lastFrame=null,lastReceipt=null;
 const snapshot=()=>freeze({protocol:PROTOCOL,phase,reason,generation,startupFramesNotAdmitted:startupFrames,startupImuRecordsUnknown:startupImu,completedFrames:completed,observations,imuLossAdmission:profile?imuLossEvidenceForViewer(input?.imuLossAdmission()??null,profile):null,startupImuWitnessState:input?.imuLossState()??null,nativeQualified:false,metricPose:null,geometricVerification:null,numericalParity:'failed',lineagePolicy:ARTIFACTS.lineagePolicy});
 const notify=()=>{try{onState(snapshot());}catch{}};
 const candidate=(value,source)=>{try{onCandidate(value,source);}catch{}};
 const increment=value=>{if(!Number.isSafeInteger(value+1))throw Error('native-flow-counter-overflow');return value+1;};
 function clock(){const value=nowMs();if(!Number.isFinite(value)||value<0||lastClock!==null&&value<lastClock)throw Error('native-flow-host-clock-rollback');lastClock=value;return value;}
 function withdraw(why,failed){if(!retired){retired=true;failure=failed;generation=increment(generation);reason=why;phase='retiring';try{factory.cancel?.();}catch{failure=true;reason='generic-native-cancellation-failed';}candidate(null,null);input?.close();if(waiter){clearTimeout(waiter.timer);waiter.reject(Error('native-flow-retired'));waiter=null;}notify();}}
 function close(why='native-flow-source-retired',failed=false){
  withdraw(why,failed);if(closing)return closing;
  closing=(async()=>{
   try{await initialization;if(flight)await flight.catch(()=>{});if(backendFlight)await backendFlight.catch(()=>{});if(creationFailed)throw Error('native-flow-initialization-retirement-unknown');
    const result=port?await port.dispose():{disposed:true,noRuntimeCreated:true};if(result?.disposed!==true)throw Error('native-flow-dispose-unconfirmed');
    mirror?.close();deferred=[];phase=failure?'failed':'retired';notify();return freeze({disposed:true,nativeQualified:false});
   }catch(error){phase='failed';reason='native-flow-dispose-unconfirmed';mirror?.close();deferred=[];notify();throw error;}
  })();void closing.catch(()=>{});return closing;
 }
 function fail(){withdraw('native-flow-source-or-runtime-failed',true);void close().catch(()=>{});}
 function inspectModel(frame){
  const current=deriveProfile(frame);const reconstructed=createNativeProfile(current.cameraPrior,current.declaration,current.files['config.json']);
  if(JSON.stringify(current)!==JSON.stringify(reconstructed))throw Error('native-flow-profile-reconstruction');
  if(current.resolution[0]>320||current.resolution[1]>240)throw Error('native-flow-resolution-cap');
  if(profile&&(['protocol','sessionEpoch','worldEpoch','cameraRestartKey'].some(k=>current[k]!==profile[k])||JSON.stringify(current.declaration)!==JSON.stringify(profile.declaration)||JSON.stringify(current.files)!==JSON.stringify(profile.files)))throw Error('native-flow-profile-change');
  const validator=input??createOriginalFlowInputAdapter({profile:current,deriveProfile});
  try{validator.inspectFrame(frame);}finally{if(!input)validator.close();}
  return current;
 }
 function inspect(frame){
  const current=inspectModel(frame);
  const source=ns(frame.sourceClock.value),receipt=ns(frame.receiptClock.value);
  if(lastFrame!==null&&(source<=lastFrame||backendAdmitted&&source-lastFrame>250000000n)||lastReceipt!==null&&receipt<lastReceipt)throw Error('native-flow-frame-clock-gap-or-order');
  lastFrame=source;lastReceipt=receipt;return current;
 }
 function checkWaiter(){if(!waiter)return;try{if(clock()>=waiter.deadline)throw Error('native-flow-source-wait-deadline');const prepared=mirror.prepare(waiter.target);if(prepared){const own=waiter;waiter=null;clearTimeout(own.timer);own.resolve(prepared);}}catch{fail();}}
 function modelReason(frame){
  try{if(frame?.sourceClock?.timestampSource!=='api-reported-realtime')return'native-flow-camera-timestamp-source-unknown';
   const metadata=frame?.metadataQualification;if(!metadata?.raw||metadata.status==='failed')return'native-flow-current-metadata-unavailable';
   if(metadata.scope?.accelerometerRegistrationId===null||metadata.scope?.gyroscopeRegistrationId===null)return'native-flow-current-sensor-registration-unavailable';
   if(metadata.raw.captureResult?.androidLensIntrinsicCalibration===null)return'native-flow-current-camera-intrinsics-unavailable';
  }catch{}return'native-flow-current-declared-model-unavailable';
 }
 const unknown=why=>({state:'unknown',featureCount:0,reason:why});
 async function runFrame(frame){
  const own=generation;
  try{
   if(!profile){
    let current;try{current=inspect(frame);}catch{startupFrames=increment(startupFrames);reason=modelReason(frame);notify();return unknown(reason);}
    profile=current;input=createOriginalFlowInputAdapter({profile,deriveProfile});mirror=createImuSynchronizer(profile);phase='initializing';reason='native-flow-startup-source-unadmitted';startupFrames=increment(startupFrames);notify();
    initialization=Promise.resolve().then(()=>retired?null:factory.create(profile)).then(value=>{if(value===null&&retired)return;if(!value||typeof value.process!=='function'||typeof value.dispose!=='function')throw Error('native-flow-session-port');port=value;softwareContext=ownSoftwareContext(value.softwareContext,profile);if(!retired){input.bindRuntimeOwner(softwareContext);mirror.bindRuntimeOwner(softwareContext);}if(!retired){phase='ready';reason='native-flow-ready-awaiting-current-source';notify();}}).catch(()=>{creationFailed=port===null;fail();});
    void initialization.catch(()=>{creationFailed=true;fail();});return unknown(reason);
   }
   inspect(frame);
   if(phase==='initializing'){startupFrames=increment(startupFrames);notify();return unknown('native-flow-startup-source-unadmitted');}
   if(phase!=='ready')throw Error('native-flow-fresh-source-required');
   if(!mirror.hasInitialPastGrid(frame.sourceClock.value)){startupFrames=increment(startupFrames);notify();return unknown('native-flow-initial-brackets-unknown');}
   const started=clock(),deadline=started+1000;let timer;
   try{
    let prepared=mirror.prepare(frame.sourceClock.value);
    if(!prepared)prepared=await new Promise((resolve,reject)=>{waiter={target:frame.sourceClock.value,deadline:started+100,resolve,reject,timer:setTimeout(()=>{if(!retired)fail();},100)};});
    if(retired||generation!==own||clock()>=deadline)throw Error('native-flow-retired-before-post');
    const packet=input.prepareFrame(frame),processDeadline=Math.min(deadline,clock()+900);
    const work=Promise.resolve().then(()=>{if(retired||generation!==own)throw Error('native-flow-retired-before-post');backendAdmitted=true;return port.process(packet);});backendFlight=work;void work.finally(()=>{if(backendFlight===work)backendFlight=null;}).catch(()=>{});
    const result=await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('native-flow-frame-deadline')),Math.max(0,processDeadline-clock()));})]);
    if(retired||generation!==own||clock()>=processDeadline||clock()>=deadline)throw Error('native-flow-late-worker-result');
    const owned=copyData({sequence:result.sequence,nativeQualified:result.nativeQualified,metricPose:result.metricPose,diagnostic:result.diagnostic,backend:result.backend},131072);
    if(owned.diagnostic?.frontendProcessed!==true||owned.backend?.resetRequired===true)throw Error('native-flow-source-not-processed');
    ownSoftwareContext(owned.backend.genericSoftwareContext,profile,softwareContext);
    compareInputMirrorAdmission(input.imuLossAdmission(),mirror.imuLossAdmission());assertImuLossAdmissionEqual(imuLossEvidenceForViewer(input.imuLossAdmission(),profile),owned.backend.imuLossAdmission);
    const contribution=mirror.commit(owned.backend.actualConsumedNs);
    for(const key of ['backendConsumedGridTimes','contributingNativeOrdinals','contributingNativeSources','contributingNativeTransportReports'])if(JSON.stringify(contribution[key])!==JSON.stringify(owned.backend[key]))throw Error('native-flow-consumption-mismatch');
    input.complete(owned);for(const batch of deferred)mirror.ingest(batch);deferred=[];
    const d=owned.diagnostic;if(!['unknown','seeded','observed'].includes(d.state)||!Number.isSafeInteger(d.observations)||d.observations<0||d.observations>512)throw Error('native-flow-result-count');
    completed=increment(completed);observations=d.observations;
    const source=freeze({imuLossAdmission:imuLossEvidenceForViewer(input.imuLossAdmission(),profile),genericSoftwareContext:softwareContext,protocol:'original-flow-native-source-evidence/v1',captureId:frame.token,rawCameraFrameId:frame.frameId,rawCameraFrameEpoch:frame.frameEpoch,rawCameraSourceClock:copyData(frame.sourceClock),rawCameraReceiptClock:copyData(frame.receiptClock),metadataScope:profile.cameraScope,profileRestartKey:profile.cameraRestartKey,actualBackendConsumedNs:owned.backend.actualConsumedNs,backendConsumedGridTimes:contribution.backendConsumedGridTimes,contributingNativeSources:contribution.contributingNativeSources,contributingNativeTransportReports:contribution.contributingNativeTransportReports,consumptionMeaning:'dependencies-of-actual-consumed-derived-grid-not-raw-ABI-pop',sourceToHostMapping:null,nativeQualified:false});
    candidate(owned.backend.conditionalCandidate??null,source);reason='actual-original-flow-completed-unqualified';notify();
    // Legacy UI contract caps its display count at80. Never truncate backend data
    // or label its unknown sentinel as an actual zero-feature observation.
    return d.observations>maxFeatureCount?unknown('original-flow-count-in-versioned-diagnostics'): {state:d.state,featureCount:d.observations,reason:'actual-original-flow-completed-unqualified'};
   }finally{clearTimeout(timer);}
  }catch(error){fail();throw error;}
 }
 return Object.freeze({snapshot,close,reset:()=>close(),
  // Current-model validation for EVERY copied arrival. It does not advance the
  // selected-frame clocks, create an engine, drain IMU, or submit any ABI input.
  admitOwnedCameraFrame(frame){
   if(retired)throw Error('native-flow-fresh-source-required');
   try{
    const current=inspectModel(frame);
    return JSON.stringify([current.protocol,current.sessionEpoch,current.worldEpoch,current.cameraRestartKey,current.declaration,current.files]);
   }catch(error){if(profile){fail();throw error;}return null;}
  },
  processImu(batch){
   if(retired)throw Error('native-flow-fresh-source-required');
   if(!Array.isArray(batch?.samples)||batch.samples.length<1||batch.samples.length>32){fail();throw Error('native-flow-batch-cap');}
   if(phase!=='ready'){if(input&&mirror){input.observeStartupImu(batch);mirror.observeStartupImu(batch);}startupImu+=batch.samples.length;if(!Number.isSafeInteger(startupImu)){fail();throw Error('native-flow-counter-overflow');}notify();return;}
   try{const accepted=input.acceptImu(batch);if(mirror.snapshot().pending)deferred.push(accepted.ownedBatch);else{mirror.ingest(accepted.ownedBatch);compareInputMirrorAdmission(input.imuLossAdmission(),mirror.imuLossAdmission());}checkWaiter();}catch(error){fail();throw error;}
  },
  processFrame(frame){if(retired) return Promise.reject(Error('native-flow-fresh-source-required'));if(flight){fail();return Promise.reject(Error('native-flow-one-frame-in-flight'));}
   const promise=runFrame(frame);flight=promise;void promise.finally(()=>{if(flight===promise)flight=null;}).catch(()=>{});return promise;
  }
 });
}
