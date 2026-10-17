// Original MIT. Native transport ACK means owned bounded source buffering, never backend consumption.
import { own, text, integer, ns, copyData, freeze, reported, tuple } from '../native-worker-vio/data.mjs';
import {createImuLossAdmission} from './imu-loss-admission.mjs';
import { ownConditionalCandidate } from './candidate.mjs';
import { PIXEL_TRANSFORM, assertNativeFrame } from '../native-worker-vio/frame.mjs';
export function createOriginalFlowInputAdapter({profile,deriveProfile}) {
 if(typeof deriveProfile!=='function')throw Error('per-frame-declared-prior-derivation-required');
 let queued=[],records=0,pending=null,closed=false,sequence=0,lastFrame=null,lastReceipt=null,lastOrdinal=-1,lastImuReceipt=null,lastImu={accelerometer:null,gyroscope:null};
 const lossAdmission=createImuLossAdmission(profile);
 const retire=reason=>{lossAdmission.close();closed=true;queued=[];records=0;pending=null;throw Error(reason);};
 return Object.freeze({
  observeStartupImu:batch=>{if(closed)throw Error('native-adapter-closed');return lossAdmission.observeStartup(batch);},
  imuLossState:()=>lossAdmission.snapshot(),
  bindRuntimeOwner:value=>lossAdmission.bindRuntimeOwner(value),
  imuLossAdmission:()=>lossAdmission.evidence(),
  acceptImu(batch) {
   if(closed)throw Error('native-adapter-closed');
   try{const owned=copyData(batch,131072);if(own(owned,'sessionEpoch')!==profile.sessionEpoch||!Array.isArray(owned.samples)||owned.samples.length<1||owned.samples.length>32||records+owned.samples.length>128)throw Error('bounded-native-imu-buffer-no-drop');
    // Validate identity/loss/order BEFORE an owned-buffer receipt can reach native ACK.
    const proposedAdmission=lossAdmission.preview(owned);
    let ordinal=lastOrdinal,previousReceipt=lastImuReceipt;const next={...lastImu};
    for(const sample of owned.samples){const kind=own(sample,'kind');if(!['accelerometer','gyroscope'].includes(kind))throw Error('native-imu-kind');
     const stamp=ns(own(sample,'timestampNs')),receipt=ns(own(sample,'receiptElapsedRealtimeNs'));if(previousReceipt!==null&&receipt<previousReceipt)throw Error('native-imu-receipt-rollback');previousReceipt=receipt;if(stamp<1n||receipt<stamp||next[kind]!==null&&(stamp<=next[kind]||stamp-next[kind]>20000000n))throw Error('native-imu-clock-gap-or-order');next[kind]=stamp;
     const id=reported(own(sample,'registrationId'),text),epoch=reported(own(sample,'registrationEpoch'),text),index=reported(own(sample,'observationOrdinal'),v=>integer(v,1));
     if(id!==profile.registration[kind==='accelerometer'?'accelerometerId':'gyroscopeId']||epoch!==profile.registration.epoch||index<=ordinal)throw Error('native-imu-registration-reset');ordinal=index;
     tuple(own(sample,'values'),3);integer(own(sample,'accuracyRaw'),-1,3);
     if(sample.unit!==(kind==='accelerometer'?'m/s2':'rad/s')||sample.coordinateFrame!=='android-sensor-device'||sample.gravityIncluded!==(kind==='accelerometer'?true:null))throw Error('native-imu-units-or-axes');
    }
    lossAdmission.commit(proposedAdmission);lastOrdinal=ordinal;lastImuReceipt=previousReceipt;lastImu=next;queued.push(owned);records+=owned.samples.length;return freeze({stage:'bounded-local-buffer-receipt-only',records:owned.samples.length,ownedBatch:owned,backendConsumed:false,metricPose:null});}catch(e){return retire(e.message);}
  },
  inspectFrame(frame) {
   if(closed)throw Error('native-adapter-closed');
   const probe=createOriginalFlowInputAdapter({profile,deriveProfile});
   try{return probe.prepareFrame(frame).frame;}finally{probe.close();}
  },
  prepareFrame(frame) {
   if(closed||pending)throw Error('native-frame-one-flight');
   try {
    // deriveProfile is wired to b41815e's same-frame scoped Camera2 prior, not a saved K snapshot.
    const current=deriveProfile(frame);if(current.protocol!==profile.protocol||current.sessionEpoch!==profile.sessionEpoch||current.worldEpoch!==profile.worldEpoch||current.cameraRestartKey!==profile.cameraRestartKey||JSON.stringify(current.declaration)!==JSON.stringify(profile.declaration)||JSON.stringify(current.files)!==JSON.stringify(profile.files))throw Error('declared-profile-change-requires-fresh-worker');
    if(own(frame,'sessionEpoch')!==profile.sessionEpoch||own(frame,'frameEpoch')!==profile.cameraScope.opticalEpoch||own(frame,'outputWidth')!==profile.resolution[0]||own(frame,'outputHeight')!==profile.resolution[1]||own(frame,'outputRowStride')!==profile.resolution[0]||own(frame,'pixelTransform')!==PIXEL_TRANSFORM)throw Error('native-image-scope-or-sampler');
    const source=copyData(own(frame,'sourceClock')),receipt=copyData(own(frame,'receiptClock'));if(source.id!=='android-camera-imageinfo'||source.epoch!==profile.sessionEpoch||source.unit!=='ns'||source.semantics!=='api-image-timestamp'||source.timestampSource!=='api-reported-realtime'||receipt.id!=='android-elapsed-realtime'||receipt.epoch!==profile.sessionEpoch||receipt.unit!=='ns'||receipt.semantics!=='receipt-only')throw Error('native-raw-clock-evidence');
    const stamp=ns(source.value);if(stamp<1n||lastFrame!==null&&(stamp<=lastFrame||stamp-lastFrame>250000000n)||ns(receipt.value)<stamp||lastReceipt!==null&&ns(receipt.value)<lastReceipt)throw Error('native-frame-clock-order');
    const pixels=own(frame,'pixelsBase64'),length=4*Math.ceil(profile.resolution[0]*profile.resolution[1]/3);if(typeof pixels!=='string'||pixels.length!==length)throw Error('native-pixels-required');
    const packet={kind:'native-worker-frame/v1',sequence,profileId:profile.declarationId,worldEpoch:profile.worldEpoch,frame:{token:text(own(frame,'token'),256),frameId:text(own(frame,'frameId'),256),frameEpoch:frame.frameEpoch,width:profile.resolution[0],height:profile.resolution[1],rowStride:frame.outputRowStride,base64:pixels,sourceClock:source,receiptClock:receipt,pixelTransform:frame.pixelTransform,sourceDimensions:copyData(own(frame,'sourceDimensions')),cropRect:copyData(own(frame,'cropRect')),sourceRowStride:integer(own(frame,'sourceRowStride'),1,1048576),sourcePixelStride:integer(own(frame,'sourcePixelStride'),1,16),rotationDegreesToUpright:integer(own(frame,'rotationDegreesToUpright'),0,270),metadata:copyData(own(frame,'metadataQualification'),65536),cameraRestartKey:current.cameraRestartKey},rawImuBatches:queued,imuStartupWitness:lossAdmission.startupWitness(),imuStartupOwner:lossAdmission.runtimeOwner()};
    assertNativeFrame(profile,packet.frame);const owned=copyData(packet,524288);pending={sequence,records,targetNs:source.value,captureId:packet.frame.token};lastFrame=stamp;lastReceipt=ns(receipt.value);sequence++;queued=[];records=0;return owned;
   }catch(e){return retire(e.message);}
  },
  complete(result) {if(closed||!pending||result.sequence!==pending.sequence||result.nativeQualified!==false||result.metricPose!==null||typeof result.backend?.conditionalEligible!=='boolean'||result.backend?.graphHealth!==null||result.backend?.continuityQualified!==null) return retire('native-worker-result-scope');if(result.backend.conditionalEligible){if(result.backend.providerState!=='conditional')return retire('native-conditional-state');ownConditionalCandidate(result.backend.conditionalCandidate,profile,{...pending,actualConsumedNs:result.backend.actualConsumedNs});}else if(result.backend.conditionalCandidate!=null)return retire('native-unexpected-conditional-candidate');const accepted=pending;pending=null;return freeze({stage:'worker-completion-only',sequence:accepted.sequence,bufferedInputRecords:accepted.records,backend:copyData(result.backend??null),nativeQualified:false,metricPose:null});},
  close(){lossAdmission.close();closed=true;queued=[];records=0;pending=null;},
  snapshot:()=>freeze({closed,queuedRecords:records,inFlightRecords:pending?.records??0,maximumOwnedRecords:256,maximumWireBytes:524288,oneOutstandingFrame:pending!==null})
 });
}
