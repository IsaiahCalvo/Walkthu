/** MIT. Exact sealed601 features, explicit segmented camera gauges; no images or GT. */
import {readFileSync,openSync,writeSync,fsyncSync,closeSync} from 'node:fs';
import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';import {isDeepStrictEqual} from 'node:util';
import {createSegmentedReplay} from './public-manager.mjs';import {normalizeSegmentedJSON} from './compare.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const [planPath,expected,out]=process.argv.slice(2),raw=readFileSync(planPath);
if(sha(raw)!==expected)throw Error('exact-segmented-plan');const plan=JSON.parse(raw);
if(plan.schema!=='walkthu-sealed-canonical601-segmented-pair/v1')throw Error('fixed-segmented1810');
const oldPlanRaw=readFileSync(plan.original_plan.path);if(sha(oldPlanRaw)!==plan.original_plan.sha256)throw Error('sealed-original-plan');
const oldPlan=JSON.parse(oldPlanRaw),{createPublicOrdinalInput}=await import(pathToFileURL(plan.input_adapter_path));
let bytes=0;const summaries=[],prefixHashes={};
function durable(fd,value){const b=Buffer.from(JSON.stringify(value)+'\n');bytes+=b.length;
 if(b.length>98304||bytes>plan.limits.output_bytes)throw Error('segmented-output-cap');
 for(let offset=0;offset<b.length;){const n=writeSync(fd,b,offset,b.length-offset);if(n<=0)throw Error('write-progress');offset+=n;}fsyncSync(fd);}
for(const profile of ['adjacent','windowed']){
 prefixHashes[profile]=[];
 for(const c of plan.cases){
  const pin=plan.journals[c.name],body=readFileSync(pin.path);if(body.length!==pin.bytes||sha(body)!==pin.sha256)throw Error('sealed-canonical905-journal');
  const lines=body.toString('utf8').trimEnd().split('\n');if(lines.length!==c.count)throw Error('fixed-case-count');
  const binding=createPublicOrdinalInput(oldPlan,c.name),manager=createSegmentedReplay(binding.options,profile);
  const fd=openSync(out+'/'+profile+'-'+c.name+'.jsonl','wx');
  let poses=0,prefixEqual=0,firstSegmentExact=0,maxPending=0,maxHistory=0,totalInserted=0,totalPruned=0,pnpCalls=0;
  const segments=[],phases={},reasons={},poseReads=[];
  try{for(let i=0;i<c.count;i++){
   const old=JSON.parse(lines[i]);const input=binding.accept(old.providedSource,old.localPort);
   if(!isDeepStrictEqual(input,old.input))throw Error('full-original-raw-input-exact');
   const result=manager.accept(input);if(result.state==='failed'||result.state==='retired'||result.originalInput===null)throw Error('segmented-source-fatal:'+result.reason);
   const output=result.trackerOutput;
   if(!isDeepStrictEqual(result.originalInput,input))throw Error('original-input-sidecar-mutated');
   const original={...input},bound={...result.boundInput};
   for(const k of ['ownerEpoch','requestId','requestSequence','skippedReadAttempts']){delete original[k];delete bound[k];}
   if(!isDeepStrictEqual(original,bound))throw Error('only-four-software-binding-fields-may-differ');
   if(result.segment.generation===0){
    if(profile==='adjacent'&&!isDeepStrictEqual(output,old.output))throw Error('original-canonical-first-segment-exact');
    if(output.phase!==old.output.phase||!isDeepStrictEqual(output.pose,old.output.pose))throw Error('first-segment-phase-pose-exact');
    firstSegmentExact++;
   }
   if(output.pose!==null){poses++;poseReads.push(i);if(result.cameraPose.gaugeId!==result.segment.gaugeId)throw Error('camera-pose-gauge-conflict');}
   if(result.segment.registrationToPrevious!=='unknown'||result.segment.buildingRegistration!=='unknown'||result.positionM!==null||result.physicalUp!==null||result.floor!==null)throw Error('invented-physical-gauge-registration');
   const generation=result.segment.generation;
   if(!segments[generation])segments[generation]={generation,firstRead:i,lastRead:i,previousLossRead:result.segment.previousLossOriginalReadOrdinal,
    poses:0,pnpCalls:0,inserted:0,pruned:0,maxPending:0,maxHistory:0,seed:null,endPhase:output.phase,endReason:output.reason};
   const segment=segments[generation];segment.lastRead=i;segment.poses+=output.pose!==null?1:0;segment.endPhase=output.phase;segment.endReason=output.reason;
   segment.pnpCalls=output.actualPnPCalls;segment.inserted=output.insertedLandmarks;segment.pruned=output.prunedAbsentLandmarks;
   segment.maxPending=Math.max(segment.maxPending,output.pendingLandmarks);segment.maxHistory=Math.max(segment.maxHistory,output.acceptedPoseHistory??0);
   if(output.seed)segment.seed={anchorReadOrdinal:output.seed.anchorReadOrdinal,currentReadOrdinal:output.seed.currentReadOrdinal,landmarks:output.seed.landmarks};
   maxPending=Math.max(maxPending,segment.maxPending);maxHistory=Math.max(maxHistory,segment.maxHistory);
   phases[output.phase]=(phases[output.phase]??0)+1;reasons[output.reason]=(reasons[output.reason]??0)+1;
   const row={providedSource:old.providedSource,localPort:old.localPort,result,geometryOnly:true,originalRawInputExact:true};
   const comparable=sha(normalizeSegmentedJSON({...row,providedSource:{...row.providedSource,case:'held-causal-prefix'}},binding));
   if(c.name==='nominal'&&i<301)prefixHashes[profile].push(comparable);
   if(c.name==='prefix'){if(comparable!==prefixHashes[profile][i])throw Error('fresh301-segmented-prefix');prefixEqual++;}
   durable(fd,row);
  }
  if(['empty','frozen'].includes(c.name)&&poses!==0)throw Error('negative-produced-pose');
  for(const s of segments){totalInserted+=s.inserted;totalPruned+=s.pruned;pnpCalls+=s.pnpCalls;}
  summaries.push({profile,case:c.name,transactions:c.count,poses,poseReads,prefixEqual,firstSegmentExact,phases,reasons,
   mapSegments:segments.length,segments,totalInserted,totalPruned,pnpCalls,maxPending,maxHistory,
   gaugesRegistered:false,buildingPositionQualified:false});
  }finally{manager.close();binding.close();closeSync(fd);}
 }
}
const fd=openSync(out+'/summary.json','wx');try{durable(fd,{schema:'walkthu-segmented-canonical1810-safe-counts/v1',status:'worker-complete-not-whole-proof',
 transactions:summaries.reduce((n,c)=>n+c.transactions,0),cases:summaries,imageDecodeExecuted:false,frontendRerun:false,GTUsed:false,
 sourceCaptureEpochAndAbsoluteOrdinalsPreserved:true,originalRawInputsExact:true,onlyLogicalOwnerRequestBindingDerived:true,
 cameraGaugesUnregistered:true,physicalOrPhoneQualification:false,journalBytes:bytes});}finally{closeSync(fd);}
