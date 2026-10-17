/** MIT. Real tracker/port plus separately provenance-admitted original numerical bodies.
 * This worker is not a supervisor. A root-reviewed owner must bound source/tool/child/RSS/cleanup.
 */
import {readFileSync,openSync,writeSync,fsyncSync,closeSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createPublicOrdinalInput} from './adapter.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const [planPath,expected,out]=process.argv.slice(2),raw=readFileSync(planPath);
if(sha(raw)!==expected)throw Error('exact-plan');
const plan=JSON.parse(raw);
if(!plan.runtime_admission||Object.values(plan.prerequisites).some(value=>value===null))throw Error('runtime-held-independent-controls-comparison-and-lease-missing');
for(const item of plan.source_inputs)if(sha(readFileSync(item.path))!==item.sha256)throw Error('source-guard');
const {VisualFeatureTracker}=await import(pathToFileURL(plan.tracker_path).href);
const {FeatureObservationAdapter}=await import(pathToFileURL(plan.observation_adapter_path).href);
const {createLocalFeaturePort}=await import(pathToFileURL(plan.local_port_path).href);
const {createFixedMapOrdinalTracker}=await import(pathToFileURL(plan.public_backend_path).href);
const cases=[];
for(const c of plan.cases){
 const child=spawn(plan.python,['-B',plan.producer_path,planPath,expected,c.name],{stdio:['pipe','pipe','pipe'],env:{...process.env,PYTHONDONTWRITEBYTECODE:'1',TMPDIR:out,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1'}});
 const errFd=openSync(out+'/'+c.name+'.producer.stderr','wx');
 let buffer=Buffer.alloc(0),done=false,failure=null,stderrBytes=0;const waiters=[];
 const wake=()=>{for(const f of waiters.splice(0))f();};
 child.stdout.on('data',chunk=>{buffer=Buffer.concat([buffer,chunk]);if(buffer.length>100000){failure=Error('one-packet-bound');child.kill('SIGTERM');}wake();});
 child.stderr.on('data',chunk=>{stderrBytes+=chunk.length;if(stderrBytes<=16384)writeSync(errFd,chunk);if(stderrBytes>16384){failure=Error('producer-stderr-cap');child.kill('SIGTERM');}});
 child.on('error',e=>{failure=e;done=true;wake();});child.stdout.on('end',()=>{done=true;wake();});
 const exit=new Promise(resolve=>child.on('close',(code,signal)=>resolve({code,signal})));
 const read=async n=>{while(buffer.length<n){if(failure)throw failure;if(done)throw Error('producer-partial-packet');await new Promise(resolve=>waiters.push(resolve));}const b=buffer.subarray(0,n);buffer=buffer.subarray(n);return b;};
 const binding=createPublicOrdinalInput(plan,c.name),{epoch,imageFrameId}=binding;
 const tracker=new VisualFeatureTracker();let received=null;const consumer=createFixedMapOrdinalTracker(binding.options),rows=[],normalizedRows=[];const phases={},reasons={};let poses=0;
 const port=createLocalFeaturePort({epoch,ObservationAdapter:FeatureObservationAdapter,onFeatures:value=>{received=value;}});
 const fd=openSync(out+'/'+c.name+'.jsonl','wx');let totalBytes=0;
 try{
  for(let i=0;i<c.count;i++){
   const size=(await read(4)).readUInt32LE();if(size<1||size>4096)throw Error('header-cap');
   const h=JSON.parse((await read(size)).toString('utf8')),pixels=await read(76800),frame=plan.frames[i];
   if(h.readOrdinal!==i||h.sourceIndex!==i||h.sourceNs!==frame.sourceNs||h.width!==160||h.height!==120||h.pixelTransformId!==plan.pixel_transform_id||h.processingSha256!==plan.processing_sha256||sha(pixels)!==h.pixelsSha256||h.providedCalibrationSha256!==plan.calibration.sha256)throw Error('source-pixel-current-join');
   if(JSON.stringify(h.K)!==JSON.stringify(plan.virtual_K))throw Error('independently-held-virtual-K');
   const feature=tracker.accept({width:160,height:120,stride:640,format:'rgba8',data:new Uint8Array(pixels),frameId:imageFrameId,epoch,imageTransformId:plan.pixel_transform_id,callbackFrameId:`${epoch}:read-attempt-${i}`,callbackSequence:i,nativeFrameId:null,captureClock:null,presentationClock:null,mediaClock:null,receiptClock:{id:'expo-js-performance',epoch,value:h.receiptAfterMs,unit:'ms',semantics:'receipt-only',acquisitionQualified:false}});
   received=null;const delivered=port.deliver(feature,{readOrdinal:i,imageFrameId,pixelTransformId:plan.pixel_transform_id,width:160,height:120,beforeMs:h.receiptBeforeMs,afterMs:h.receiptAfterMs});if(!delivered||!received)throw Error('actual-local-port-delivery');
   const input=binding.accept(h,received);
   const output=consumer.accept(input),row={input,output,providedSource:h,localPort:received};const encoded=Buffer.from(JSON.stringify(row)+'\n');totalBytes+=encoded.length;if(encoded.length>65536||totalBytes>8*1024*1024)throw Error('research-output-cap');for(let offset=0;offset<encoded.length;){const n=writeSync(fd,encoded,offset,encoded.length-offset);if(n<=0)throw Error('durable-write-progress');offset+=n;}fsyncSync(fd);rows.push(sha(encoded));const normalized={...row,providedSource:{...h,case:'causal-positive-prefix'}};normalizedRows.push(sha(JSON.stringify(normalized,(_k,v)=>typeof v==='string'&&(v===epoch||v.startsWith(epoch+':'))?'public-room1-normalized-world'+v.slice(epoch.length):v)));phases[output.phase]=(phases[output.phase]??0)+1;reasons[output.reason]=(reasons[output.reason]??0)+1;if(output.pose!==null)poses++;child.stdin.write('A');
  }
  child.stdin.end();const result=await exit;if(result.code!==0||failure||buffer.length)throw Error('producer-terminal-failure');
  if(['empty','frozen'].includes(c.name)&&poses!==0)throw Error('negative-produced-pose');cases.push({name:c.name,transactions:rows.length,rowsSha256:rows,normalizedRowsSha256:normalizedRows,poses,phases,reasons,producerExit:result,stderrBytes,snapshot:consumer.snapshot()});
 }finally{port.close();tracker.reset();consumer.close();binding.close();closeSync(fd);if(child.exitCode===null)child.kill('SIGTERM');await exit;closeSync(errFd);}
}
const nominal=cases.find(c=>c.name==='nominal'),prefix=cases.find(c=>c.name==='prefix');
if(!prefix||!nominal||JSON.stringify(nominal.normalizedRowsSha256.slice(0,prefix.transactions))!==JSON.stringify(prefix.normalizedRowsSha256))throw Error('fresh-causal-prefix-mismatch');
// OS ownership/process absence and source/tool postverification remain supervisor responsibilities.
const summary={status:'worker-complete-not-whole-proof',transactions:cases.reduce((n,c)=>n+c.transactions,0),causalPrefix:true,cases};
const summaryFd=openSync(out+'/summary.json','wx');try{const b=Buffer.from(JSON.stringify(summary)+'\n');for(let offset=0;offset<b.length;){const n=writeSync(summaryFd,b,offset,b.length-offset);if(n<=0)throw Error('summary-write-progress');offset+=n;}fsyncSync(summaryFd);}finally{closeSync(summaryFd);}
console.log(JSON.stringify({status:summary.status,transactions:summary.transactions,causalPrefix:true,cases:cases.map(({rowsSha256,normalizedRowsSha256,...rest})=>rest)}));
