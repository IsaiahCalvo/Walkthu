// SPDX-License-Identifier: MIT
// Bounded independent authored producer, not an Android/native sensor thread.
import{parentPort,workerData}from'node:worker_threads';import{createAuthoredLiveProducer}from'./producer.mjs';
const latest={},timers=[];let producer=null,closed=false,startNs=null;const send=value=>parentPort.postMessage(value);
function stop(reason){if(closed)return;closed=true;for(const timer of timers)clearTimeout(timer);producer?.stop(reason);send({kind:'stopped',reason,productionNs:startNs===null?'0':(process.hrtime.bigint()-startNs).toString(),snapshot:producer?.snapshot()??null});}
function guarded(fn){if(closed)return;try{fn();}catch(error){send({kind:'producer-error',reason:String(error.message)});stop('authored-producer-failed');}}
parentPort.on('message',message=>{
 try{
  if(message.kind==='start'){
   if(producer)throw Error('authored-producer-already-started');startNs=process.hrtime.bigint();const base=1000000000000000000n,nowNs=()=>base+process.hrtime.bigint()-startNs;
   producer=createAuthoredLiveProducer({nowNs,onRecord:row=>{if(row.kind==='sensor-callback')latest[row.sample.kind]=row.sample;send({kind:'raw-record',row});},onFrame:payload=>send({kind:'frame',payload}),onImu:payload=>send({kind:'imu',payload}),makeFrame:({slot,ordinal,frameSequence,token,sourceNs,receiptNs,droppedForUnacknowledgedFrame})=>{const f=structuredClone(workerData.template);f.token=token;f.observationOrdinal=ordinal;f.sourceClock.value=sourceNs;f.receiptClock.value=receiptNs;f.dispatchElapsedRealtimeNs=receiptNs;f.captureResult.sensorTimestampNs=sourceNs;f.captureResultFrameNumber=String(frameSequence);for(const sensor of f.sensorMetadata.sensors){const sample=latest[sensor.typeRaw===1?'accelerometer':'gyroscope'];sensor.lastVector=sample?.values??null;sensor.lastVectorTimestampNs=sample?.timestampNs??null;sensor.observationState=sample?'observed':'unknown';}f.pixelsBase64=workerData.rasters[slot];f.droppedForUnacknowledgedFrame=droppedForUnacknowledgedFrame;delete f.metadataQualification;delete f.nativeClockRead;return f;}});
   const recurring=(period,fn)=>{const next=()=>{guarded(fn);if(!closed){if(timers.length>=4096){stop('authored-timer-cap');return;}timers.push(setTimeout(next,period));}};next();};
   recurring(5,()=>producer.sensor('accelerometer'));recurring(5,()=>producer.sensor('gyroscope'));recurring(10,()=>producer.camera());timers.push(setTimeout(()=>stop('authored-five-second-production-complete'),5000));return;
  }
  if(message.kind==='stop'){stop(message.reason);return;}
  if(message.kind==='ack-frame'||message.kind==='ack-imu'){send({kind:'reply',id:message.id,value:producer?message.kind==='ack-frame'?producer.acknowledgeFrame(message.token):producer.acknowledgeImu(message.token):false});return;}
  if(message.kind==='snapshot'){send({kind:'reply',id:message.id,value:producer?.snapshot()??null});return;}
  throw Error('authored-producer-message');
 }catch(error){send({kind:'producer-error',reason:String(error.message)});stop('authored-producer-message-failed');}
});
