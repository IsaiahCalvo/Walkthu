// MIT. Bounded source-replay transport, importing canonical frontend unchanged.
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {ReplenishingFeatureTracker as VisualFeatureTracker} from './tracker.mjs';
import {FeatureObservationAdapter} from '../visual-features/feature-observations.js';
const dimensions=new Set(['320x240']);
export function frame(data,sourceNs,originNs,ordinal,width,height){
 const value=Number(BigInt(sourceNs)-BigInt(originNs))/1e6+1;
 const clock=name=>({id:`synthetic-profile-replay-${name}`,epoch:'room1-profile-replay-1',unit:'ms',value,semantics:'synthetic-source-replay-plumbing-not-acquisition'});
 return {frameId:'tumvi-camera0-profile-scope',epoch:'room1-profile-replay-1',imageTransformId:`512u16-area-${width}x${height}-floor-div256-pixel-center-v1`,width,height,format:'gray8',stride:width,data,nativeFrameId:null,callbackFrameId:`synthetic-callback-${ordinal}`,callbackSequence:ordinal,receiptClock:clock('receipt'),presentationClock:clock('presentation'),mediaClock:null,captureClock:null};
}
export class Reader{
 constructor(stream){this.iterator=stream[Symbol.asyncIterator]();this.buffer=Buffer.alloc(0);this.maximumBuffered=0;}
 async exact(n){
  if(!Number.isInteger(n)||n<1||n>512*512)throw Error('Read-size cap');
  while(this.buffer.length<n){const next=await this.iterator.next();if(next.done)throw Error('Truncated producer stream');this.buffer=Buffer.concat([this.buffer,next.value]);this.maximumBuffered=Math.max(this.maximumBuffered,this.buffer.length);if(this.buffer.length>512*512+65536)throw Error('IPC buffer cap');}
  const result=this.buffer.subarray(0,n);this.buffer=this.buffer.subarray(n);return result;
 }
}
export function consume(tracker,adapter,data,header,originNs,ordinal){
 const result=tracker.accept(frame(data,header.source_ns,originNs,ordinal,header.width,header.height));const packet=adapter.accept(result);
 return {result,packet};
}
export function appendPacket(fd,record,write=fs.writeSync){
 const serialized=JSON.stringify(record)+'\n';if(write(fd,serialized)!==Buffer.byteLength(serialized))throw Error('Incomplete feature append; ACK forbidden');
}
export async function run(python,dataset,width,height,control,output,producerLog){
 width=Number(width);height=Number(height);const count=control==='nominal'?1201:121;
 if(!dimensions.has(`${width}x${height}`)||!['nominal','empty','frozen'].includes(control)||control!=='nominal'&&`${width}x${height}`!=='320x240')throw Error('Unfrozen profile request');
 const errorFd=fs.openSync(producerLog,'wx'),target=fs.openSync(output,'wx');
 const child=spawn(python,[new URL('../jsfeat-device-profiles/producer.py',import.meta.url).pathname,dataset,String(width),String(height),String(count),control],{stdio:['pipe','pipe',errorFd]});
 const closed=new Promise(resolve=>{child.once('error',error=>resolve({error}));child.once('close',(code,signal)=>resolve({code,signal}));});
 let ackFailure;child.stdin.on('error',error=>{ackFailure=error;child.kill('SIGTERM');});
 const reader=new Reader(child.stdout),tracker=new VisualFeatureTracker(),adapter=new FeatureObservationAdapter({streamId:`replenishment-${width}x${height}-${control}-1`});
 const digest=createHash('sha256'),reasons={};let origin,previous,previousNs=-1n,observed=0,maxCurrent=0,acked=0,repeatCount=0,emptyCount=0;
 try{
  for(let ordinal=0;ordinal<count;ordinal++){
   const length=(await reader.exact(4)).readUInt32LE();if(length<1||length>1024)throw Error('Header cap');const header=JSON.parse((await reader.exact(length)).toString('utf8'));
   if(typeof header.source_ns!=='string'||!/^(0|[1-9][0-9]*)$/.test(header.source_ns)||BigInt(header.source_ns)>9223372036854775807n||BigInt(header.source_ns)<=previousNs||header.source_camera_index!==ordinal||header.width!==width||header.height!==height||header.format!=='gray8'||header.data_bytes!==width*height||header.control!==control)throw Error('Invalid source frame envelope');
   previousNs=BigInt(header.source_ns);origin??=header.source_ns;const data=await reader.exact(width*height);
   const repeat=previous!==undefined&&data.every((v,i)=>v===previous[i]),empty=data.every(v=>v===0);previous=Uint8Array.from(data);repeatCount+=Number(repeat);emptyCount+=Number(empty);
   digest.update(header.source_ns);digest.update(data);
   const {result,packet}=consume(tracker,adapter,data,header,origin,ordinal);reasons[result.reason]=(reasons[result.reason]??0)+1;observed+=Number(packet.observations.length>0);maxCurrent=Math.max(maxCurrent,packet.observations.length);
   appendPacket(target,{source_ns:header.source_ns,source_camera_index:ordinal,width,height,image_transform_id:result.provenance?.imageTransformId??null,synthetic_receipt_presentation:true,native_acquisition_qualified:false,adapter_ingestion_read_attempt:packet.consumedWatermark?.inputReadAttempt??null,frontend_state:result.state,frontend_reason:result.reason,adapter_state:packet.state,source_valid:packet.provenance!==null,repeat,empty,observations:packet.observations.map(p=>[p.featureId,p.x,p.y])});
   // This ACK acknowledges only completed software ingestion/persistence above.
   if(ackFailure)throw Error('Producer ACK channel failed');
   if(!child.stdin.write('A'))await new Promise((resolve,reject)=>{child.stdin.once('drain',resolve);child.stdin.once('error',reject);});acked++;
  }
  child.stdin.end();const trailing=await reader.iterator.next();if(reader.buffer.length||!trailing.done)throw Error('Unexpected producer bytes');const status=await closed;if(status.code!==0||status.error)throw Error('Producer exited unsuccessfully');if(reader.buffer.length)throw Error('Unexpected producer bytes');
  return {width,height,control,selected_queries:count,software_ingestion_acks:acked,maximum_ipc_buffer_bytes:reader.maximumBuffered,observed_packets:observed,max_current_ids:maxCurrent,frontend_reasons:reasons,repeated_transformed_frames:repeatCount,empty_transformed_frames:emptyCount,transformed_input_sha256:digest.digest('hex'),native_qualified_positions:0,backend_consumption_claimed:false,ground_truth_read:false};
 }finally{
  child.stdin.destroy();if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');const timer=setTimeout(()=>child.kill('SIGKILL'),3000);await closed;clearTimeout(timer);fs.closeSync(errorFd);fs.closeSync(target);
 }
}
if(process.argv[1]===new URL(import.meta.url).pathname){try{console.log(JSON.stringify(await run(...process.argv.slice(2))));}catch(error){console.error(error.message);process.exitCode=1;}}
