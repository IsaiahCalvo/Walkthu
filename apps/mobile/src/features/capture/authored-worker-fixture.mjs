// SPDX-License-Identifier: MIT
// Authored inputs only. This module never accepts camera events or emits a physical pose.
import {prior,declaration,frame as oldFrame,sample as oldSample,batch,reported,stamp} from '../../../../../experiments/native-worker-vio/fixtures.mjs';
import {createNativeProfile} from '../../../../../experiments/native-worker-vio/profile.mjs';
import {createNativeWorkerProcessor} from '../../../../../experiments/native-worker-vio/processor.mjs';
const PREFIX='WALKTHU_AUTHORED_WORKER_V1 ';
const validId=s=>typeof s==='string'&&s.length>0&&s.length<=128&&/^[a-zA-Z0-9:_-]+$/.test(s);
const clone=v=>JSON.parse(JSON.stringify(v));
const freeze=v=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
export const AUTHORED_WORKER_PROTOCOL='walkthu-authored-worker-selftest/v1';
export function authoredMarker(state){return PREFIX+JSON.stringify(state);}
export function initialAuthoredState(runId,phase='waiting-assets',reason='not-started'){
 if(!validId(runId))throw Error('invalid-run-id');
 return freeze({protocol:AUTHORED_WORKER_PROTOCOL,sourceKind:'authored-packets-only',runId,phase,requestedFrames:2,fulfilledFrames:0,workerInitialized:false,backendFramesCompleted:0,backendConsumptionObserved:false,disposeFulfilled:false,assetsStopped:false,nativeQualified:false,metricPose:null,acquiredSamples:0,reason});
}
function base64(bytes){const abc='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';let s='';for(let i=0;i<bytes.length;i+=3){const a=bytes[i],b=bytes[i+1],c=bytes[i+2];s+=abc[a>>2]+abc[((a&3)<<4)|((b??0)>>4)]+(b===undefined?'=':abc[((b&15)<<2)|((c??0)>>6)])+(c===undefined?'=':abc[c&63]);}return s;}
function texture(dx){const a=new Uint8Array(160*120);for(let y=0;y<120;y++)for(let x=0;x<160;x++)a[y*160+x]=((Math.floor((x-dx)/5)*73856093^Math.floor(y/5)*19349663)>>>0)%220+15;return base64(a);}
export function makeAuthoredPackets(runId,worldEpoch,configText){
 if(!validId(runId)||typeof worldEpoch!=='string'||!worldEpoch||worldEpoch.length>256||typeof configText!=='string'||configText.length>65536)throw Error('invalid-fixture-config');
 const p=prior(),d=declaration(),session='authored-cloud-'+runId;
 Object.assign(p.scope,{sessionEpoch:session,cameraBindingEpoch:'authored-binding-'+runId,opticalFrameId:'authored-optical-'+runId,opticalEpoch:'1'});
 Object.assign(d,p.scope,{worldEpoch,declarationId:'authored-declaration-'+runId});
 Object.assign(d.registration,{epoch:'authored-register-'+runId,accelerometerId:'authored-accel-'+runId,gyroscopeId:'authored-gyro-'+runId});
 const profile=createNativeProfile(p,d,configText);
 const frames=[10,60].map((ms,i)=>{const f=oldFrame(profile);f.token='authored-frame-'+runId+'-'+i;f.frameId='authored-gray-coordinates-'+runId;f.sourceClock.value=stamp(ms);f.receiptClock.value=stamp(ms+1);f.pixelsBase64=texture(i*2);f.metadataQualification.scope.frameId=f.frameId;f.metadataQualification.scope.sourceClock.value=stamp(ms);f.authoredFixture={sourceKind:'authored-packets-only',runId,clockScope:'synthetic-int64-test-clock-no-acquisition-authority'};return f;});
 let ordinal=0;
 const sample=(kind,ms)=>{const s=oldSample(kind,ms,++ordinal,kind==='accelerometer'?[0,0,9.81]:[0,0,0]);s.registrationId=reported(kind==='accelerometer'?d.registration.accelerometerId:d.registration.gyroscopeId);s.registrationEpoch=reported(d.registration.epoch);return s;};
 const first=[sample('accelerometer',0),sample('gyroscope',2),sample('accelerometer',5),sample('gyroscope',7),sample('accelerometer',10),sample('gyroscope',12),sample('accelerometer',15)];
 const second=[];for(let ms=17;ms<=62;ms+=5){second.push(sample('gyroscope',ms),sample('accelerometer',ms+3));}
 const batches=[first,second].map((samples,i)=>({...batch(samples),token:'authored-imu-'+runId+'-'+i,sessionEpoch:session,authoredFixture:{sourceKind:'authored-packets-only',runId}}));
 return freeze({sourceKind:'authored-packets-only',profile,frames,batches});
}
export function createAuthoredWorkerCheck({client,origin,configText,runId,stopAssets,onChange=()=>{},nowMs=()=>performance.now(),capMs=20000,makeProcessor=createNativeWorkerProcessor}){
 if(!validId(runId)||typeof stopAssets!=='function'||typeof nowMs!=='function'||!Number.isInteger(capMs)||capMs<1||capMs>30000||typeof origin!=='string'||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin))throw Error('invalid-check-options');
 let state=initialAuthoredState(runId,'waiting-host','waiting-real-host'),started=false,active=true,resolveDone,wholeTimer,processor=null,stopping=null,lastTime=null;
 const pauses=new Set(),done=new Promise(resolve=>{resolveDone=resolve;});
 const snapshot=()=>state;
 const emit=(patch)=>{if(!active)return;state=freeze({...state,...patch});try{onChange(state);}catch{}};
 const clock=()=>{const n=nowMs();if(!Number.isFinite(n)||n<0||lastTime!==null&&n<lastTime)throw Error('receipt-clock-invalid');lastTime=n;return n;};
 const stop=()=>stopping??=(Promise.resolve().then(stopAssets));
 function release(){try{client.close('authored-fixture-retired');}catch{}try{processor?.reset();}catch{}void stop().catch(()=>{});}
 function terminal(phase,reason){if(!active)return;emit({phase,reason});active=false;clearTimeout(wholeTimer);for(const p of pauses){clearTimeout(p.timer);p.resolve();}pauses.clear();if(phase!=='completed')release();resolveDone(state);}
 const pause=()=>new Promise(resolve=>{const p={resolve,timer:setTimeout(()=>{pauses.delete(p);resolve();},25)};pauses.add(p);});
 const owned=deadline=>{if(!active)throw Error('retired');if(clock()>=deadline)throw Error('deadline');};
 const until=async(test,deadline)=>{while(true){owned(deadline);if(test())return;await pause();}};
 async function work(deadline){
  const context=client.snapshot().context,packets=makeAuthoredPackets(runId,context,configText),tokens=new Set(packets.frames.map(f=>f.token));
  processor=makeProcessor({getClient:()=>client,deriveProfile:f=>{if(!tokens.has(f.token)||f.authoredFixture?.sourceKind!=='authored-packets-only'||f.authoredFixture.runId!==runId)throw Error('authored-source-only');return packets.profile;},moduleUrl:origin+'/reactor.wasm',onCandidate:()=>{}});
  await until(()=>{const p=client.snapshot().phase;if(p==='closed')throw Error('worker-closed');return p==='capable';},deadline);owned(deadline);
  emit({phase:'initializing',reason:'initializing-real-worker'});await processor.processFrame(packets.frames[0]);owned(deadline);
  await until(()=>{const p=processor.snapshot().phase;if(p==='failed')throw Error('initialization-failed');return p==='ready';},deadline);
  emit({workerInitialized:true,phase:'processing',reason:'processing-authored-packets'});
  for(let i=0;i<2;i++){
   owned(deadline);await processor.processImu(packets.batches[i]);owned(deadline);const result=await processor.processFrame(packets.frames[i]);owned(deadline);
   const s=processor.snapshot(),b=s.lastBackend;
   if(!['unknown','seeded','observed'].includes(result?.state)||s.phase!=='ready'||s.completedFrames!==i+1||s.nativeQualified!==false||s.metricPose!==null||s.conditionalEligible!==false||!b||typeof b.actualConsumedNs!=='string'||!Array.isArray(b.backendConsumedGridTimes)||!b.backendConsumedGridTimes.length)throw Error('process-contract-invalid');
   emit({fulfilledFrames:i+1,backendFramesCompleted:s.completedFrames,backendConsumptionObserved:true});
  }
  emit({phase:'closing',reason:'awaiting-real-dispose'});const retired=await client.dispose();owned(deadline);
  if(retired?.disposed!==true||retired.hostRetirement?.workerTerminationRequired!==true||retired.hostRetirement?.poisonedAbiReentry!==false||client.snapshot().closed!==true)throw Error('dispose-contract-invalid');
  emit({disposeFulfilled:true});processor.reset();const stopped=await stop();owned(deadline);if(stopped?.stopped!==true||stopped.nativeQualified!==false)throw Error('assets-stop-contract-invalid');emit({assetsStopped:true});terminal('completed','authored-runtime-completed');
 }
 return Object.freeze({snapshot,
  run(){if(started||!active)return done;started=true;let deadline;try{deadline=clock()+capMs;}catch{terminal('failed','receipt-clock-invalid');return done;}wholeTimer=setTimeout(()=>terminal('failed','deadline'),capMs);void work(deadline).catch(error=>{if(!active)return;const allowed=new Set(['invalid-fixture-config','worker-closed','initialization-failed','process-contract-invalid','dispose-contract-invalid','assets-stop-contract-invalid','receipt-clock-invalid','deadline']);terminal('failed',allowed.has(error?.message)?error.message:state.phase==='closing'?'dispose-or-assets-failed':'runtime-failed');});return done;},
  retire(){terminal('retired','retired');return done;}
 });
}
