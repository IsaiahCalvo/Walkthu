// SPDX-License-Identifier: MIT
// Diagnostic side effects only; original solver inputs/results remain untouched.
import {openSync,writeSync,fsyncSync,closeSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const plan=JSON.parse(readFileSync(process.env.WALKTHU_AVAILABILITY_PLAN,'utf8'));
const bootstrap=await import(pathToFileURL(plan.originalBootstrap));
let fd=null,bytes=0,context=null,active=null;
const events=[],cohorts=[],bootstrapCounts={};
export function setContext(value){context=value;}
export function configure(path){if(fd!==null)throw Error('one-diagnostic-output');fd=openSync(path,'wx');}
export function recordSupport(stage,count,denominator,pose=null,indices=null){
 if(!active)throw Error('support-hook-without-owned-call');
 active.stages.push({stage,count,denominator,hypothesisSha256:pose&&indices?
  createHash('sha256').update(JSON.stringify({pose,indices})).digest('hex'):null});
}
export function beginPnP(){if(active)throw Error('reentrant-diagnostic-pnp');active={stages:[]};}
export function measureCandidate(callback){beginPnP();try{return{result:callback(),stages:active.stages};}finally{active=null;}}
export function finishPnP(pairs,model,seed,result){
 if(!active||!context||fd===null)throw Error('missing-diagnostic-context');
 const row={case:context.case,readIndex:context.readIndex,pairs,model,seed,portable:result,stages:active.stages};
 const body=Buffer.from(JSON.stringify(row)+'\n');bytes+=body.length;
 if(body.length>98304||bytes>2097152)throw Error('private-cohort-output-bound');
 for(let i=0;i<body.length;){const n=writeSync(fd,body,i,body.length-i);if(n<=0)throw Error('write-progress');i+=n;}
 events.push({case:context.case,readIndex:context.readIndex,reason:result.reason,accepted:result.accepted,
  matches:pairs.length,stages:active.stages,initialInliers:result.checks.initialInliers??null,
  hypotheses:result.checks.projectiveSignHypothesesScored??null});
 cohorts.push(createHash('sha256').update(JSON.stringify({pairs,model,seed})).digest('hex'));active=null;
}
export function abandonPnP(){active=null;}
export function createStreamingMonocularBootstrap(options){
 const original=bootstrap.createStreamingMonocularBootstrap(options);
 return Object.freeze({...original,accept(raw){
  const result=original.accept(raw),key=result.reason;
  bootstrapCounts[key]=(bootstrapCounts[key]??0)+1;
  const pair=result.attemptedPair,checks=result.checks;
  if(pair&&pair.anchor.epoch!==pair.current.epoch)throw Error('cross-context-anchor-diagnostic');
  // No clock origin, feature ID, pixel, pose or map point leaves this summary.
  if(context&&pair)context.bootstrap={commonFeatures:pair.commonFeatures,
   anchorReadAge:pair.current.readOrdinal-pair.anchor.readOrdinal,
   rotationCheckObserved:typeof checks?.rotationSupport==='number'&&typeof checks?.rotationMedianPx==='number',
   homographyCheckObserved:typeof checks?.homographyInliers==='number',
   essentialCheckObserved:typeof checks?.essentialInliers==='number'};
  return result;
 }});
}
export function seal(){
 if(active||fd===null)throw Error('unfinished-diagnostic');fsyncSync(fd);closeSync(fd);fd=null;
 return {events,cohortHashes:cohorts,bootstrapCounts,privateBytes:bytes};
}
