// SPDX-License-Identifier: MIT
// A software cut in unretained history, never a native losslessness attestation.
import {own,copyData,freeze,reported,ns,integer,text,tuple} from '../native-worker-vio/data.mjs';
const LIMIT=9223372036854775807n,KEYS=['droppedSamples','droppedBatchesForUnacknowledgedImu'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function createImuLossAdmission(profile){
 const profileBinding=JSON.stringify(profile);let witness=null,invalid=false,observed=0,admission=null,closed=false,runtimeOwner=null,retainedTail=null,prepared=null,witnessImported=false;
 const fail=reason=>{closed=true;prepared=null;throw Error(reason);};
 function inspect(batch,internalGap){
  if(batch.sessionEpoch!==profile.sessionEpoch||!Array.isArray(batch.samples)||batch.samples.length<1||batch.samples.length>32)throw Error('imu-loss-admission-batch-scope');
  const counters={};for(const key of KEYS){const value=reported(own(own(batch,'nativeDiagnostics'),key),v=>{ns(v);return v;});if(BigInt(value)>=LIMIT)throw Error('imu-loss-counter-saturated');counters[key]=value;}
  let lastOrdinal=0,lastReceiptNs=null;const lastSourceNs={accelerometer:null,gyroscope:null};
  for(const s of batch.samples){const kind=s.kind;if(!Object.prototype.hasOwnProperty.call(lastSourceNs,kind))throw Error('imu-loss-admission-kind');
   const timestamp=ns(s.timestampNs),receipt=ns(s.receiptElapsedRealtimeNs),ordinal=reported(s.observationOrdinal,v=>integer(v,1));
   if(lastReceiptNs!==null&&receipt<BigInt(lastReceiptNs))throw Error('native-imu-receipt-rollback');
   if(timestamp<1n||receipt<timestamp||ordinal<=lastOrdinal||lastSourceNs[kind]!==null&&(timestamp<=BigInt(lastSourceNs[kind])||internalGap&&timestamp-BigInt(lastSourceNs[kind])>20000000n))throw Error('imu-loss-admission-clock-or-order');
   if(reported(s.registrationEpoch,text)!==profile.registration.epoch||reported(s.registrationId,text)!==profile.registration[kind==='accelerometer'?'accelerometerId':'gyroscopeId'])throw Error('imu-loss-admission-registration');
   tuple(s.values,3);integer(s.accuracyRaw,-1,3);if(s.unit!==(kind==='accelerometer'?'m/s2':'rad/s')||s.coordinateFrame!=='android-sensor-device'||s.gravityIncluded!==(kind==='accelerometer'?true:null))throw Error('imu-loss-admission-unit');
   lastOrdinal=ordinal;lastReceiptNs=s.receiptElapsedRealtimeNs;lastSourceNs[kind]=s.timestampNs;
  }
  return {counters,lastOrdinal,lastReceiptNs,lastSourceNs};
 }
 function validateAdvance(current,previous){
  if(KEYS.some(k=>BigInt(current.counters[k])<BigInt(previous.counters[k]))||current.lastOrdinal<=previous.lastOrdinal||BigInt(current.lastReceiptNs)<BigInt(previous.lastReceiptNs))throw Error('imu-startup-witness-rollback');
  for(const kind of ['accelerometer','gyroscope'])if(current.lastSourceNs[kind]!==null&&previous.lastSourceNs[kind]!==null&&BigInt(current.lastSourceNs[kind])<=BigInt(previous.lastSourceNs[kind]))throw Error('imu-startup-witness-clock-rollback');
 }
 function observeStartup(batch){
  if(closed||admission||prepared||witnessImported)return fail('imu-startup-witness-after-retention');
  if(invalid)return null;
  try{const current=inspect(copyData(batch,131072),false);if(witness){validateAdvance(current,witness);for(const row of batch.samples){if(reported(row.observationOrdinal,v=>integer(v,1))<=witness.lastOrdinal||ns(row.receiptElapsedRealtimeNs)<ns(witness.lastReceiptNs)||witness.lastSourceNs[row.kind]!==null&&ns(row.timestampNs)<=ns(witness.lastSourceNs[row.kind]))throw Error('imu-startup-witness-overlap');}for(const kind of ['accelerometer','gyroscope'])current.lastSourceNs[kind]??=witness.lastSourceNs[kind];}observed++;
   if(!Number.isSafeInteger(observed))throw Error('imu-startup-witness-count');
   witness=freeze({protocol:'rn-observed-unadmitted-imu-history/v1',authority:'RN-observed-unadmitted-history/current-profile-not-native-attestation',profileBinding,observedBatches:observed,...current});return witness;
  }catch{invalid=true;witness=null;return null;}
 }
 function importWitness(value){
  if(closed||admission||observed||witness||invalid||prepared||witnessImported)return fail('imu-startup-witness-replacement');
  witnessImported=true;if(value===null)return;
  try{const v=copyData(value,262144),keys=['protocol','authority','profileBinding','observedBatches','counters','lastOrdinal','lastReceiptNs','lastSourceNs'];
   if(!same(Object.keys(v).sort(),keys.sort())||v.protocol!=='rn-observed-unadmitted-imu-history/v1'||v.authority!=='RN-observed-unadmitted-history/current-profile-not-native-attestation'||v.profileBinding!==profileBinding)throw Error('imu-startup-witness-scope');
   integer(v.observedBatches,1);integer(v.lastOrdinal,1);ns(v.lastReceiptNs);
   if(!same(Object.keys(v.counters).sort(),[...KEYS].sort())||!same(Object.keys(v.lastSourceNs).sort(),['accelerometer','gyroscope']))throw Error('imu-startup-witness-shape');
   for(const k of KEYS)if(ns(v.counters[k])>=LIMIT)throw Error('imu-loss-counter-saturated');
   for(const k of ['accelerometer','gyroscope'])if(v.lastSourceNs[k]!==null&&(ns(v.lastSourceNs[k])<1n||ns(v.lastSourceNs[k])>ns(v.lastReceiptNs)))throw Error('imu-startup-witness-clock');
   witness=freeze(v);observed=v.observedBatches;
  }catch(e){return fail(e.message);}
 }
 function prepareTransaction(tail,baseline){const token=Object.freeze(Object.create(null));prepared={token,tail:freeze(tail),baseline};return token;}
 function preview(batch){
  if(closed||invalid)return fail('imu-startup-witness-invalid');if(prepared)return fail('imu-loss-preview-outstanding');
  try{const current=inspect(batch,true);
   if(admission){if(!same(current.counters,admission.rawCounterBaseline))throw Error('native-imu-loss-reset-required');const cursor={...retainedTail.lastSourceNs};for(const row of batch.samples){const prior=cursor[row.kind];if(reported(row.observationOrdinal,v=>integer(v,1))<=retainedTail.lastOrdinal||ns(row.receiptElapsedRealtimeNs)<ns(retainedTail.lastReceiptNs))throw Error('native-imu-retained-order');if(prior!==null&&(ns(row.timestampNs)<=ns(prior)||ns(row.timestampNs)-ns(prior)>20000000n))throw Error('native-imu-retained-clock-gap');cursor[row.kind]=row.timestampNs;}for(const kind of ['accelerometer','gyroscope'])current.lastSourceNs[kind]??=retainedTail.lastSourceNs[kind];return prepareTransaction(current,null);}
   if(witness){if(!same(current.counters,witness.counters))throw Error('native-imu-startup-counter-mismatch');
    // The first retained window starts strictly after every last RN-observed row.
    for(const s of batch.samples){const prior=witness.lastSourceNs[s.kind];if(reported(s.observationOrdinal,v=>integer(v,1))<=witness.lastOrdinal||ns(s.receiptElapsedRealtimeNs)<ns(witness.lastReceiptNs)||prior!==null&&ns(s.timestampNs)<=ns(prior))throw Error('imu-startup-retained-overlap');}
   }else if(KEYS.some(k=>current.counters[k]!=='0'))throw Error('native-imu-loss-reset-required');
   return prepareTransaction(current,freeze({protocol:'native-imu-retained-window-admission/v1',authority:'RN-observed-unadmitted-history/current-profile-not-native-attestation',profileBinding,runtimeOwner,rawCounterBaseline:current.counters,startupWitness:witness,historicalLossUnknown:true,losslessNativeAcquisition:null}));
  }catch(e){return fail(e.message);}
 }
 return Object.freeze({bindRuntimeOwner(value){if(closed||admission||prepared||runtimeOwner!==null)return fail('imu-runtime-owner-replacement');if(value===null||typeof value!=='object'||Array.isArray(value))return fail('imu-runtime-owner-required');runtimeOwner=freeze(copyData(value,65536));},runtimeOwner:()=>runtimeOwner,observeStartup,importWitness,preview,commit(token){if(closed||!prepared||token!==prepared.token)return fail('imu-loss-admission-foreign-or-unprepared');const transaction=prepared;prepared=null;try{if(admission===null)admission=copyData(transaction.baseline,262144);retainedTail=transaction.tail;return admission;}catch(error){return fail(error.message);}},evidence:()=>admission,startupWitness:()=>witness,snapshot:()=>freeze({retained:admission!==null,invalid,observedBatches:observed,transactionOutstanding:prepared!==null}),close(){closed=true;prepared=null;}});
}
export function assertImuLossAdmissionEqual(a,b){if(!a||!b||!same(a,b))throw Error('native-imu-admission-mismatch');}
// The private equality witness may contain model bytes. Viewer provenance uses
// already-checked loader identities, not a second copy of those model files.
export function imuLossEvidenceForViewer(admission,profile){
 if(admission===null)return null;
 if(admission.profileBinding!==JSON.stringify(profile))throw Error('imu-loss-viewer-profile');
 const context=admission.runtimeOwner?.creationContext;if(!context)throw Error('imu-loss-viewer-current-owner');
 const witness=admission.startupWitness;
 return freeze({protocol:'native-imu-retained-window-evidence/v1',authority:admission.authority,scope:{profileId:profile.declarationId,sessionEpoch:profile.sessionEpoch,worldEpoch:profile.worldEpoch,registration:profile.registration},runtimeBinding:Object.fromEntries(['module_instance_token','owner_binding','loader_generation','calibration_sha256','config_sha256','profile_restart_key','processing_implementation_sha256'].map(k=>[k,own(context,k)])),rawCounterBaseline:admission.rawCounterBaseline,startupWitness:witness===null?null:{observedBatches:witness.observedBatches,counters:witness.counters,lastOrdinal:witness.lastOrdinal,lastReceiptNs:witness.lastReceiptNs,lastSourceNs:witness.lastSourceNs},historicalLossUnknown:true,losslessNativeAcquisition:null});
}

// Each layer owns a different immutable baseline. Compare their complete content
// once, then require those exact identities; this is not a shared admission token.
export function createImuLossAdmissionEqualityGuard(){
 let left=null,right=null,failed=false;
 return(a,b)=>{try{if(failed)throw Error('native-imu-admission-comparison-retired');if(left===null){if(a===b)throw Error('native-imu-admission-not-independent');if(!Object.isFrozen(a)||!Object.isFrozen(b))throw Error('native-imu-admission-not-owned');assertImuLossAdmissionEqual(a,b);left=a;right=b;}else if(a!==left||b!==right)throw Error('native-imu-admission-identity-changed');}catch(error){failed=true;throw error;}};
}
