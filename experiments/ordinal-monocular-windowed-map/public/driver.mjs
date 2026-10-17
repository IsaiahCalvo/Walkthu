/** MIT. Geometry only, sealed exact features; no frontend, images, GT or caller seed. */
import {readFileSync,openSync,writeSync,fsyncSync,closeSync} from 'node:fs';
import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';import {isDeepStrictEqual} from 'node:util';
import {createWindowedCameraTracker} from './backend/ordinal-monocular-streaming-tracking/tracker.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const [planPath,expected,out]=process.argv.slice(2),raw=readFileSync(planPath);
if(sha(raw)!==expected)throw Error('exact-windowed-real-plan');const plan=JSON.parse(raw);
if(plan.schema!=='walkthu-windowed-map-sealed-partial305/v1'||plan.frames.length!==201)throw Error('fixed-windowed305');
const sourcePlanBytes=readFileSync(plan.frontend_plan.path);if(sha(sourcePlanBytes)!==plan.frontend_plan.sha256)throw Error('sealed-source-plan');
const sourcePlan=JSON.parse(sourcePlanBytes),{createPartialOrdinalInput}=await import(pathToFileURL(plan.input_adapter_path));
const {normalizeCausalSourceJSON}=await import(pathToFileURL(plan.normalizer_path));
const prefixHashes=[],summaries=[];let bytes=0;
function durable(fd,value){const b=Buffer.from(JSON.stringify(value)+'\n');bytes+=b.length;
 if(b.length>65536||bytes>24*1024*1024)throw Error('windowed-replay-output-cap');
 for(let offset=0;offset<b.length;){const n=writeSync(fd,b,offset,b.length-offset);if(n<=0)throw Error('write-progress');offset+=n;}fsyncSync(fd);}
for(const c of plan.cases){
 const pin=plan.journals[c.name],body=readFileSync(pin.path);if(body.length!==pin.bytes||sha(body)!==pin.sha256)throw Error('sealed-partial305-journal');
 const rows=body.toString('utf8').trimEnd().split('\n');if(rows.length!==c.count)throw Error('same-case-count');
 const binding=createPartialOrdinalInput(sourcePlan,c.name),tracker=createWindowedCameraTracker(binding.options),fd=openSync(out+'/'+c.name+'.windowed.jsonl','wx');
 let poses=0,prefixEqual=0,maxPending=0,maxBatches=0,maxHistory=0;const phases={},reasons={},selected=[];
 try{for(let i=0;i<c.count;i++){
  const old=JSON.parse(rows[i]);if(old.readOrdinal!==i||old.providedSource.readOrdinal!==i||old.sealedPixelSourceParity!==true)throw Error('sealed-row-source-ordinal');
  const input=binding.accept(old.providedSource,old.localPort);if(!isDeepStrictEqual(input,old.input))throw Error('full-raw-input-exact');
  const output=tracker.accept(input);
  // This short clip cannot check a wider birth174: old-map PnP175 already fails.
  if(output.phase!==old.output.phase||!isDeepStrictEqual(output.pose,old.output.pose))throw Error('expected-short-clip-phase-pose-parity');
  if(output.pose!==null)poses++;phases[output.phase]=(phases[output.phase]??0)+1;reasons[output.reason]=(reasons[output.reason]??0)+1;
  maxPending=Math.max(maxPending,output.pendingLandmarks);maxBatches=Math.max(maxBatches,output.mapMaintenance?.pendingBatches??0);maxHistory=Math.max(maxHistory,output.acceptedPoseHistory);
  const row={input,output,providedSource:old.providedSource,localPort:old.localPort,baselinePhasePoseExact:true,geometryOnly:true};
  const comparable=sha(normalizeCausalSourceJSON({...row,providedSource:{...row.providedSource,case:'held-causal-prefix'}},binding));
  if(c.name==='nominal'&&i<101)prefixHashes.push(comparable);
  if(c.name==='prefix'){if(comparable!==prefixHashes[i])throw Error('fresh101-windowed-prefix');prefixEqual++;}
  if([171,172,173,174,175].includes(i))selected.push({readOrdinal:i,phase:output.phase,poseAvailable:output.pose!==null,
   baselineLandmarks:old.output.landmarks,windowedLandmarks:output.landmarks,baselinePending:old.output.pendingLandmarks,windowedPending:output.pendingLandmarks,
   baselineBirthRejections:old.output.mapMaintenance?.birthRejections??null,windowedBirthRejections:output.mapMaintenance?.birthRejections??null,
   history:output.mapMaintenance?.acceptedHistoryReadOrdinals??null,birthHistory:output.mapMaintenance?.birthHistoryReadOrdinals??null});
  durable(fd,row);
 }
 if(['empty','frozen'].includes(c.name)&&poses!==0)throw Error('negative-produced-pose');
 const s=tracker.snapshot();summaries.push({case:c.name,transactions:c.count,poses,prefixEqual,phases,reasons,maxPending,maxBatches,maxHistory,selected,
  finalCounts:Object.fromEntries(['phase','reason','actualPnPCalls','successfulPnPFrames','landmarks','insertedLandmarks','prunedAbsentLandmarks','pendingLandmarks','acceptedPoseHistory'].map(k=>[k,s[k]]))});
 }finally{tracker.close();binding.close();closeSync(fd);}
}
const fd=openSync(out+'/summary.json','wx');try{durable(fd,{schema:'walkthu-windowed-map-partial305-result/v1',status:'worker-complete-not-whole-proof',transactions:summaries.reduce((n,c)=>n+c.transactions,0),cases:summaries,
 geometryExecuted:true,imageDecodeExecuted:false,frontendRerun:false,GTUsed:false,baselinePhasePoseExact:true,journalBytes:bytes});}finally{closeSync(fd);}
