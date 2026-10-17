// SPDX-License-Identifier: MIT
// SAME first201 virtual pixels -> actual compiled original SE2 -> unchanged JS geometry.
import fs from 'node:fs';import {spawn} from 'node:child_process';import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
import {createBasaltFeatureOwner} from './frontend-owner.mjs';import {openFrontend} from './session.mjs';import {createBasaltOrdinalBinding} from './binding.mjs';
import {normalizeCausalSourceJSON} from '/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/normalize.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const [planFile,expected,out]=process.argv.slice(2),body=fs.readFileSync(planFile);if(sha(body)!==expected)throw Error('exact-plan');const plan=JSON.parse(body);
const COUNTS={nominal:201,prefix:101,empty:1,frozen:2};if(plan.schema!=='walkthu-basalt-SE2-first201/v1'||plan.frames.length!==201||JSON.stringify(plan.cases.map(c=>[c.name,c.count]))!==JSON.stringify(Object.entries(COUNTS))||plan.geometryNumericalChanges!==false)throw Error('fixed305-current-geometry');
const {createStreamingCameraTracker}=await import(pathToFileURL(plan.public_backend_path));
const nominal=[],summaries=[];let bytes=0;
function durable(fd,value){const b=Buffer.from(JSON.stringify(value)+'\n');bytes+=b.length;if(b.length>131072||bytes>24*1024**2)throw Error('output-cap');for(let offset=0;offset<b.length;){const n=fs.writeSync(fd,b,offset,b.length-offset);if(n<=0)throw Error('write-progress');offset+=n;}fs.fsyncSync(fd);}
for(const[kind,count]of Object.entries(COUNTS)){
 // All fallible setup precedes producer creation.
 const baseline=fs.readFileSync(plan.baselines[kind].path,'utf8').trimEnd().split('\n');
 if(baseline.length!==plan.baselines[kind].rows)throw Error('baseline-count');
 const binding=createBasaltOrdinalBinding(plan,kind),geometry=createStreamingCameraTracker(binding.options);
 const session=await openFrontend(plan),scope={source_clock:plan.source_clock,clock_epoch:binding.epoch+':provided-clock',frame_epoch:binding.epoch+':provided-pixels'};
 const owner=createBasaltFeatureOwner({session,scope});let fd=null,err=null,child=null,exit=null,failure=null,buffer=Buffer.alloc(0),done=false,stderrBytes=0;
 const wakeups=[],wake=()=>{for(const f of wakeups.splice(0))f();};const interrupt=()=>{failure=Error('driver-interrupted');child?.kill('SIGTERM');wake();};
 let poses=0,firstPose=null,prefixEqual=0,pixelEqual=0,sourceNsEqual=0;const phases={},reasons={},states={},selected=[];
 try{
  fd=fs.openSync(out+'/'+kind+'.jsonl','wx');err=fs.openSync(out+'/'+kind+'.producer.stderr','wx');
  child=spawn(plan.python,['-B',plan.producer_path,planFile,expected,kind],{stdio:['pipe','pipe','pipe'],env:{...process.env,PYTHONDONTWRITEBYTECODE:'1',TMPDIR:out,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1'}});
  exit=new Promise(resolve=>child.on('close',(code,signal)=>resolve({code,signal})));
  child.stdout.on('data',chunk=>{buffer=Buffer.concat([buffer,chunk]);if(buffer.length>311300){failure=Error('packet-cap');child.kill('SIGTERM');}wake();});
  child.stderr.on('data',chunk=>{try{stderrBytes+=chunk.length;if(stderrBytes>16384)throw Error('stderr-cap');fs.writeSync(err,chunk);}catch(e){failure=e;child.kill('SIGTERM');}wake();});
  child.on('error',e=>{failure=e;done=true;wake();});child.stdout.on('end',()=>{done=true;wake();});child.stdin.on('error',e=>{failure=e;child.kill('SIGTERM');wake();});process.once('SIGTERM',interrupt);process.once('SIGINT',interrupt);
  const read=async n=>{if(failure)throw failure;while(buffer.length<n){if(failure)throw failure;if(done)throw Error('partial-packet');await new Promise(resolve=>wakeups.push(resolve));}const r=buffer.subarray(0,n);buffer=buffer.subarray(n);return r;};
  for(let i=0;i<count;i++){
   const size=(await read(4)).readUInt32LE();if(size<1||size>4096)throw Error('header-cap');const h=JSON.parse((await read(size)).toString()),rgba=await read(307200),old=JSON.parse(baseline[i]);
   if(sha(rgba)!==h.pixelsSha256)throw Error('pixel-checksum');const {processingSha256:currentProcessing,...a}=h,{processingSha256:oldProcessing,...b}=old.providedSource;
   if(currentProcessing!==plan.processing_sha256||oldProcessing!==plan.baseline_processing_sha256||JSON.stringify(a)!==JSON.stringify(b))throw Error('original-pixel-K-header-parity');pixelEqual++;
   const gray=new Uint8Array(76800);for(let j=0;j<gray.length;j++){const k=j*4;if(rgba[k]!==rgba[k+1]||rgba[k]!==rgba[k+2]||rgba[k+3]!==255)throw Error('exact-gray8-rgba-inverse');gray[j]=rgba[k];}
   const frontend=owner.accept({readOrdinal:i,sourceNs:h.sourceNs,pixels:gray});if(frontend.sourceNs!==plan.frames[i].sourceNs)throw Error('raw-source-ns-sidecar');sourceNsEqual++;
   const input=binding.accept(h,frontend),output=geometry.accept(input);
   phases[output.phase]=(phases[output.phase]??0)+1;reasons[output.reason]=(reasons[output.reason]??0)+1;states[frontend.state]=(states[frontend.state]??0)+1;if(output.pose!==null){poses++;if(firstPose===null)firstPose=i;}
   const causal=normalizeCausalSourceJSON({providedSource:{...h,case:'normalized-control'},frontend,input,output},binding);
   if(kind==='nominal'&&i<101)nominal.push(causal);if(kind==='prefix'){if(causal!==nominal[i])throw Error('full-feature-geometry-prefix-not-causal');prefixEqual++;}
   if([0,1,2,158,159,171,172,173,174,175,176,191,192,196,197,198,199,200].includes(i))selected.push({readOrdinal:i,state:frontend.state,reason:frontend.reason,counts:frontend.counts??null,features:frontend.features.length,phase:output.phase,geometryReason:output.reason,poseAvailable:output.pose!==null,mapCounts:output.counts??null,checks:output.checks??null,mapMaintenance:output.mapMaintenance??null});
   durable(fd,{providedSource:h,frontend,input,output});child.stdin.write('A');
  }
  child.stdin.end();const terminal=await exit;if(terminal.code!==0||terminal.signal!==null||failure||buffer.length||stderrBytes)throw Error('producer-terminal');
  if(['empty','frozen'].includes(kind)&&poses)throw Error('negative-pose');if(kind==='frozen'&&(states.seeded!==1||states.unknown!==1))throw Error('frozen-observation');if(kind==='empty'&&states.unknown!==1)throw Error('empty-observation');
  const snapshot=geometry.snapshot(),counters=Object.fromEntries(['phase','reason','receivedCalls','acceptedRequests','actualPnPCalls','successfulPnPFrames','landmarks','pendingLandmarks','insertedLandmarks','prunedAbsentLandmarks'].map(k=>[k,snapshot[k]]));
  summaries.push({case:kind,transactions:count,sourceInputParity:pixelEqual,rawNsParity:sourceNsEqual,poses,firstPose,phases,reasons,states,freshPrefixEqual:prefixEqual,counters,selected,producer:terminal});
 }finally{
  if(child){if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');await exit;}
  process.removeListener('SIGTERM',interrupt);process.removeListener('SIGINT',interrupt);
  try{owner.close();geometry.close();binding.close();session.dispose();}finally{if(fd!==null)fs.closeSync(fd);if(err!==null)fs.closeSync(err);}
 }
}
const fd=fs.openSync(out+'/summary.json','wx');try{durable(fd,{schema:'walkthu-basalt-SE2-ordinal305/v1',status:'worker-complete-not-whole-proof',transactions:305,cases:summaries,geometryExecuted:true,frontendExecuted:true,publicImagesDecoded:true,GTRead:false,geometryNumericalChanges:false,nativeNumericalParity:'failed-original-criteria',nativeOrPhysicalQualified:false,journalBytes:bytes});}finally{fs.closeSync(fd);}
