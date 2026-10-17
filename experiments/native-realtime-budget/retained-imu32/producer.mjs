// SPDX-License-Identifier: MIT
// Authored JS monotonic contract producer. No native clock/acquisition assertion.
export function createAuthoredLiveProducer({nowNs,onFrame,onImu,onRecord=()=>{},makeFrame,durationMs=5000}){
 const epoch='session',origin=nowNs(),end=origin+BigInt(durationMs)*1000000n;let stopped=false,lastSlot=-1,lastFrame=null,lastDispatch=0n,frameToken=null,imuToken=null,frames=0,batches=0,ordinal=0,buffer=[];
 const timing={accelerometer:{first:null,last:null,min:null,max:0n},gyroscope:{first:null,last:null,min:null,max:0n}};let maxCameraGap=0n;
 const m={scheduledCameraOpportunities:50,observedCameraOpportunities:0,missedCameraSchedulerSlots:0,cameraDroppedForPendingAck:0,cameraCadenceSkipped:0,framesPublished:0,frameAcks:0,frameAckRejected:0,sensorCallbacks:{accelerometer:0,gyroscope:0},rawRecordsGenerated:0,rawRecordsPublished:0,imuBatchesPublished:0,imuAcks:0,imuAckRejected:0,droppedSamples:0,droppedBatchesForUnacknowledgedImu:0,retiredUnpublishedSamples:0,retiredPendingFrame:0,retiredPendingImu:0};
 const record=(kind,value)=>onRecord({kind,...value});
 const stamp=()=>{const n=nowNs();if(n<origin)throw Error('authored-monotonic-rollback');return n;};
 const within=n=>!stopped&&n<end;
 function flush(receipt){if(receipt<lastDispatch)throw Error('authored-imu-dispatch-clock-rollback');if(buffer.length===0||buffer.length<16&&receipt-lastDispatch<25000000n)return;if(imuToken)return;
  if(batches>=256)throw Error('authored-imu-batch-cap');const token=`${epoch}:imu:callback-${++batches}`,samples=buffer;buffer=[];imuToken=token;lastDispatch=receipt;m.imuBatchesPublished++;m.rawRecordsPublished+=samples.length;
  const payload={protocol:'walkthu-android-capture-v1',kind:'imu-candidates',imuTransportPolicy:'retain-pending-32/v1',pendingImuCapacity:32,sessionEpoch:epoch,token,sourceClockId:'android-elapsed-realtime',sourceClockUnit:'ns',samples,requestedPeriodUs:5000,observedCadence:null,droppedSamples:String(m.droppedSamples),droppedBatchesForUnacknowledgedImu:String(m.droppedBatchesForUnacknowledgedImu),cameraImuClockMapping:null,cameraImuExtrinsics:null,metricPose:null,walkingHeadingRad:null,acquisitionQualification:'unknown'};
  record('imu-published',{payload});onImu(payload);
 }
 return Object.freeze({
  sensor(kind){if(!['accelerometer','gyroscope'].includes(kind))throw Error('authored-sensor-kind');const n=stamp();if(!within(n))return;const t=timing[kind];if(t.last!==null){const gap=n-t.last;if(gap<=0n)throw Error('authored-sensor-clock-order');t.min=t.min===null||gap<t.min?gap:t.min;t.max=gap>t.max?gap:t.max;}t.first??=n;t.last=n;m.sensorCallbacks[kind]++;if(m.rawRecordsGenerated>=2048)throw Error('authored-raw-record-cap');m.rawRecordsGenerated++;ordinal++;
   const receipt=stamp();const sample={kind,timestampNs:n.toString(),receiptElapsedRealtimeNs:receipt.toString(),values:kind==='accelerometer'?[0,0,9.81]:[0,0,0],unit:kind==='accelerometer'?'m/s2':'rad/s',gravityIncluded:kind==='accelerometer'?true:null,accuracyRaw:3,coordinateFrame:'android-sensor-device',axisTransform:null,registrationId:`${epoch}:registered-${kind}`,registrationEpoch:`${epoch}:sensor-registrations`,observationOrdinal:ordinal};
   record('sensor-callback',{sample});if(buffer.length>=32)m.droppedSamples++;else buffer.push(sample);flush(receipt);
  },
  camera(){const n=stamp();if(!within(n))return;const slot=Number((n-origin)/100000000n);if(slot===lastSlot)return;if(slot<lastSlot||slot>=50)throw Error('authored-camera-slot');m.missedCameraSchedulerSlots+=slot-lastSlot-1;lastSlot=slot;if(++m.observedCameraOpportunities>55)throw Error('authored-camera-opportunity-cap');
   if(frameToken){m.cameraDroppedForPendingAck++;record('camera-pending-ack-drop',{slot,sourceNs:n.toString()});return;}
   if(lastFrame!==null&&n-lastFrame<100000000n){m.cameraCadenceSkipped++;record('camera-cadence-skip',{slot,sourceNs:n.toString()});return;}
   const token=`${epoch}:frame-transport:callback-${++frames}`;frameToken=token;if(lastFrame!==null&&n-lastFrame>maxCameraGap)maxCameraGap=n-lastFrame;lastFrame=n;m.framesPublished++;
   const payload=makeFrame({slot,ordinal:++ordinal,frameSequence:frames,token,sourceNs:n.toString(),receiptNs:stamp().toString(),droppedForUnacknowledgedFrame:String(m.cameraDroppedForPendingAck)});record('frame-published',{slot,payload});onFrame(payload);
  },
  acknowledgeFrame(token){if(stopped||token!==frameToken||token===null){m.frameAckRejected++;return false;}frameToken=null;m.frameAcks++;record('frame-transport-ack',{token,receiptNs:stamp().toString(),meaning:'transport-receipt-not-backend-consumption'});return true;},
  acknowledgeImu(token){if(stopped||token!==imuToken||token===null){m.imuAckRejected++;return false;}imuToken=null;m.imuAcks++;record('imu-transport-ack',{token,receiptNs:stamp().toString(),meaning:'owned-transport-receipt-not-backend-consumption'});return true;},
  stop(reason){if(stopped)return;stopped=true;m.retiredUnpublishedSamples=buffer.length;buffer=[];m.retiredPendingFrame=frameToken===null?0:1;m.retiredPendingImu=imuToken===null?0:1;record('producer-stop',{reason,sourceNs:stamp().toString()});},
  snapshot(){return{imuTransportPolicy:'retain-pending-32/v1',pendingImuCapacity:32,...m,sensorCallbacks:{...m.sensorCallbacks},stopped,originNs:origin.toString(),endNs:end.toString(),lastCameraSlot:lastSlot,notObservedCameraOpportunities:50-m.observedCameraOpportunities,remainingScheduledAfterLastObservedSlot:49-lastSlot,ownedRawRecords:buffer.length,oneFramePending:frameToken!==null,oneImuPending:imuToken!==null,observedSensorTiming:Object.fromEntries(Object.entries(timing).map(([kind,t])=>{const span=t.last===null||t.first===null?0n:t.last-t.first;return[kind,{callbacks:m.sensorCallbacks[kind],spanNs:span.toString(),minimumIntervalNs:t.min?.toString()??null,maximumIntervalNs:t.max.toString(),observedHz:span>0n?(m.sensorCallbacks[kind]-1)*1e9/Number(span):null}];})),maximumPublishedCameraGapNs:maxCameraGap.toString(),sourceKind:'authored-shared-JS-monotonic-contract-fixture',nativeQualified:false};}
 });
}
