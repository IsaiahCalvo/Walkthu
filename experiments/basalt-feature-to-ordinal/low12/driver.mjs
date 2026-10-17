// SPDX-License-Identifier: MIT
// Cross-component ablation: exact sealed original-SE2 inputs -> EXISTING support12.
import fs from 'node:fs';import {createHash}from'node:crypto';import {pathToFileURL}from'node:url';
import {createBasaltOrdinalBinding}from'../binding.mjs';
import {normalizeCausalSourceJSON}from'/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/normalize.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex'),[planFile,expected,out]=process.argv.slice(2),raw=fs.readFileSync(planFile);if(sha(raw)!==expected)throw Error('exact-cross-plan');const plan=JSON.parse(raw);
if(plan.schema!=='walkthu-SE2-existing12-sealed305/v1'||plan.counts.nominal!==201||plan.counts.prefix!==101||plan.counts.empty!==1||plan.counts.frozen!==2||plan.featureOrImageChanges!==false||plan.newNumericalChanges!==false)throw Error('fixed-existing-policy-cross');
const {createStreamingCameraTracker}=await import(pathToFileURL(plan.public_backend_path));
const nominal=[],summaries=[];let bytes=0;
function write(fd,value){const b=Buffer.from(JSON.stringify(value)+'\n');bytes+=b.length;if(b.length>131072||bytes>24*1024**2)throw Error('output-cap');for(let i=0;i<b.length;){const n=fs.writeSync(fd,b,i,b.length-i);if(n<=0)throw Error('write-progress');i+=n;}fs.fsyncSync(fd);}
function normalizePolicy(out){const{fixedMapSupportExperiment,supportObservation,...v}=out;if(v.protocol!=='walkthu-causal-camera-map/experimental-support12-v1')throw Error('held-support-protocol');v.protocol='walkthu-causal-streaming-camera-map/v1';if(v.pose!==null){if(v.pose.protocol!=='walkthu-conditional-camera-pose/experimental-support12-v1')throw Error('held-support-pose-protocol');v.pose={...v.pose,protocol:'walkthu-conditional-streaming-camera-pose/v1'};}return v;}
for(const c of plan.cases){
 const file=plan.journals[c.name],b=fs.readFileSync(file.path);if(b.length!==file.bytes||sha(b)!==file.sha256)throw Error('exact-sealed305-journal');const lines=b.toString().trimEnd().split('\n');if(lines.length!==c.count)throw Error('fixed-case-count');
 const binding=createBasaltOrdinalBinding(plan,c.name),tracker=createStreamingCameraTracker(binding.options),fd=fs.openSync(out+'/'+c.name+'.geometry.jsonl','wx');
 let poses=0,firstPose=null,prefixEqual=0,belowCanonicalPoses=0,unaffectedPrefix=0;const phases={},reasons={},selected=[];
 try{
  for(let i=0;i<c.count;i++){
   const row=JSON.parse(lines[i]);if(row.providedSource.readOrdinal!==i||row.frontend.readOrdinal!==i)throw Error('sealed-ordinal');const input=binding.accept(row.providedSource,row.frontend);if(JSON.stringify(input)!==JSON.stringify(row.input))throw Error('all-sealed-input-fields-exact');
   const output=tracker.accept(input);
   if(c.name==='nominal'&&i<133){if(JSON.stringify(normalizePolicy(output))!==JSON.stringify(row.output))throw Error('unaffected-canonical-prefix-exact');unaffectedPrefix++;}
   const next={providedSource:row.providedSource,frontend:row.frontend,input,output};
   const comparable=normalizeCausalSourceJSON({...next,providedSource:{...row.providedSource,case:'normalized-control'}},binding);
   if(c.name==='nominal'&&i<101)nominal.push(comparable);if(c.name==='prefix'){if(comparable!==nominal[i])throw Error('full-causal-prefix-exact');prefixEqual++;}
   phases[output.phase]=(phases[output.phase]??0)+1;reasons[output.reason]=(reasons[output.reason]??0)+1;if(output.pose!==null){poses++;if(firstPose===null)firstPose=i;if(output.supportObservation?.belowCanonicalSupportCount)belowCanonicalPoses++;}
   if([0,1,2,130,131,132,133,134,135,136,137,138,139,140,145,150,155,160,165,170,175,180,185,190,195,196,197,198,199,200].includes(i))selected.push({readOrdinal:i,features:input.features.length,phase:output.phase,reason:output.reason,poseAvailable:output.pose!==null,counts:output.counts??null,checks:output.checks??null,mapMaintenance:output.mapMaintenance??null,support:output.supportObservation});
   write(fd,next);
  }
  if(['empty','frozen'].includes(c.name)&&poses!==0)throw Error('negative-pose');const s=tracker.snapshot(),counters=Object.fromEntries(['phase','reason','receivedCalls','acceptedRequests','actualPnPCalls','successfulPnPFrames','landmarks','pendingLandmarks','insertedLandmarks','prunedAbsentLandmarks'].map(k=>[k,s[k]]));
  summaries.push({case:c.name,transactions:c.count,sourceInputParity:c.count,poses,firstPose,belowCanonicalPoses,unaffectedCanonicalPrefix:unaffectedPrefix,freshPrefixEqual:prefixEqual,phases,reasons,counters,selected});
 }finally{tracker.close();binding.close();fs.closeSync(fd);}
}
const fd=fs.openSync(out+'/summary.json','wx');try{write(fd,{schema:'walkthu-SE2-existing12-sealed305-result/v1',status:'worker-complete-not-whole-proof',transactions:305,cases:summaries,geometryExecuted:true,imageDecodeExecuted:false,frontendExecuted:false,newNumericalChanges:false,experimentalSupport12:true,coherentWrongAssociationsKnownToPass:true,nativeOrPhysicalQualified:false,journalBytes:bytes});}finally{fs.closeSync(fd);}
