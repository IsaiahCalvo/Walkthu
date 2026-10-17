/** MIT. Actual tracker + explicitly public320 port only. No bootstrap/PnP/pose API. */
import {readFileSync,openSync,writeSync,fsyncSync,closeSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {packetLayout,admitHeader,PUBLIC320_PORT_PROTOCOL} from './packet.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const [planPath,expected,out]=process.argv.slice(2),raw=readFileSync(planPath);
if(sha(raw)!==expected)throw Error('exact-public320-plan');
const plan=JSON.parse(raw);
if(!plan.frontend_runtime_admission)throw Error('public320-frontend-runtime-held');
const layout=packetLayout(plan.resolution);
for(const item of plan.source_inputs)if(sha(readFileSync(item.path))!==item.sha256)throw Error('source-guard');
const {VisualFeatureTracker}=await import(pathToFileURL(plan.tracker_path).href);
const {FeatureObservationAdapter}=await import(pathToFileURL(plan.observation_adapter_path).href);
const {createLocalFeaturePort}=await import('./local-feature-port.cjs');
const cases=[];let outputTotal=0;
function durable(fd,bytes){for(let p=0;p<bytes.length;){const n=writeSync(fd,bytes,p,bytes.length-p);if(n<=0)throw Error('durable-progress');p+=n;}fsyncSync(fd);}
for(const c of plan.cases){
 const child=spawn(plan.python,['-B',plan.producer_path,planPath,expected,c.name],{stdio:['pipe','pipe','pipe'],env:{...process.env,PYTHONDONTWRITEBYTECODE:'1',TMPDIR:out,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1'}});
 const errFd=openSync(out+'/'+c.name+'.producer.stderr','wx');let buffer=Buffer.alloc(0),done=false,failure=null,stderrBytes=0;const waiters=[];
 const wake=()=>{for(const f of waiters.splice(0))f();};
 child.stdout.on('data',chunk=>{buffer=Buffer.concat([buffer,chunk]);if(buffer.length>layout.packetBytes){failure=Error('one-public320-packet-bound');child.kill('SIGTERM');}wake();});
 child.stderr.on('data',chunk=>{stderrBytes+=chunk.length;if(stderrBytes<=16384)writeSync(errFd,chunk);if(stderrBytes>16384){failure=Error('producer-stderr-cap');child.kill('SIGTERM');}});
 child.on('error',e=>{failure=e;done=true;wake();});child.stdout.on('end',()=>{done=true;wake();});
 const exit=new Promise(resolve=>child.on('close',(code,signal)=>resolve({code,signal})));
 const read=async n=>{while(buffer.length<n){if(failure)throw failure;if(done)throw Error('producer-partial-packet');await new Promise(resolve=>waiters.push(resolve));}const b=buffer.subarray(0,n);buffer=buffer.subarray(n);return b;};
 const epoch='public-room1-320-'+c.name,imageFrameId=epoch+':virtual-pinhole-320x240',tracker=new VisualFeatureTracker();let received=null;
 const port=createLocalFeaturePort({epoch,ObservationAdapter:FeatureObservationAdapter,onFeatures:value=>{received=value;}});
 const fd=openSync(out+'/'+c.name+'.jsonl','wx'),rows=[],normalizedRows=[],counts={},states={},reasons={};let bytesWritten=0;
 try{
  for(let i=0;i<c.count;i++){
   const size=(await read(4)).readUInt32LE();if(size<1||size>layout.headerBytes)throw Error('header-cap');
   const h=JSON.parse((await read(size)).toString('utf8')),pixels=await read(layout.pixelBytes);admitHeader(plan,c.name,i,h,sha(pixels));
   const feature=tracker.accept({width:layout.width,height:layout.height,stride:layout.stride,format:'rgba8',data:new Uint8Array(pixels),frameId:imageFrameId,epoch,imageTransformId:plan.pixel_transform_id,callbackFrameId:`${epoch}:read-attempt-${i}`,callbackSequence:i,nativeFrameId:null,captureClock:null,presentationClock:null,mediaClock:null,receiptClock:{id:'expo-js-performance',epoch,value:h.receiptAfterMs,unit:'ms',semantics:'receipt-only',acquisitionQualified:false}});
   received=null;if(!port.deliver(feature,{readOrdinal:i,imageFrameId,pixelTransformId:plan.pixel_transform_id,width:layout.width,height:layout.height,beforeMs:h.receiptBeforeMs,afterMs:h.receiptAfterMs})||!received||received.protocol!==PUBLIC320_PORT_PROTOCOL)throw Error('actual-public320-port-delivery');
   if(['empty','frozen'].includes(c.name)&&received.features.length!==0)throw Error('negative-produced-feature-observations');
   const row={providedSource:h,frontend:{state:feature.state,reason:feature.reason,quality:feature.quality},localPort:received},encoded=Buffer.from(JSON.stringify(row)+'\n');bytesWritten+=encoded.length;outputTotal+=encoded.length;
   if(encoded.length>65536||bytesWritten>8*1024*1024||outputTotal>16*1024*1024)throw Error('research-output-cap');durable(fd,encoded);
   rows.push(sha(encoded));normalizedRows.push(sha(JSON.stringify({...row,providedSource:{...h,case:'causal-positive-prefix'}},(_k,v)=>typeof v==='string'&&(v===epoch||v.startsWith(epoch+':'))?'public-room1-320-normalized-world'+v.slice(epoch.length):v)));
   const n=received.features.length;counts[n]=(counts[n]??0)+1;states[received.state]=(states[received.state]??0)+1;reasons[feature.reason]=(reasons[feature.reason]??0)+1;child.stdin.write('A');
  }
  child.stdin.end();const result=await exit;if(result.code!==0||failure||buffer.length)throw Error('producer-terminal-failure');cases.push({name:c.name,transactions:rows.length,rowsSha256:rows,normalizedRowsSha256:normalizedRows,featureCountHistogram:counts,portStates:states,frontendReasons:reasons,producerExit:result,stderrBytes});
 }finally{port.close();tracker.reset();closeSync(fd);if(child.exitCode===null)child.kill('SIGTERM');await exit;closeSync(errFd);}
}
const nominal=cases.find(c=>c.name==='nominal'),prefix=cases.find(c=>c.name==='prefix');
if(JSON.stringify(nominal.normalizedRowsSha256.slice(0,prefix.transactions))!==JSON.stringify(prefix.normalizedRowsSha256))throw Error('fresh-causal-prefix-mismatch');
const summary={status:'frontend-worker-complete-not-whole-proof',transactions:cases.reduce((n,c)=>n+c.transactions,0),causalPrefix:true,cases,bootstrap_or_PnP_or_pose_executed:false,physical_or_Expo_capture_qualified:false};
const fd=openSync(out+'/summary.json','wx');try{durable(fd,Buffer.from(JSON.stringify(summary)+'\n'));}finally{closeSync(fd);}
console.log(JSON.stringify({status:summary.status,transactions:summary.transactions,causalPrefix:true,cases:cases.map(({rowsSha256,normalizedRowsSha256,...rest})=>rest),bootstrap_or_PnP_or_pose_executed:false}));
