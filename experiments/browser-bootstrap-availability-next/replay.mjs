// SPDX-License-Identifier: MIT
// Existing sealed development streams only; no images, truth or fit selection.
import {readFileSync,writeFileSync,openSync,fsyncSync,closeSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {configure,setContext,seal} from './observer.mjs';
const sha=body=>createHash('sha256').update(body).digest('hex');
const plan=JSON.parse(readFileSync(process.env.WALKTHU_AVAILABILITY_PLAN,'utf8'));
const output=process.env.WALKTHU_AVAILABILITY_OUTPUT;
const originalPlanBody=readFileSync(plan.publicPlan.path);
if(sha(originalPlanBody)!==plan.publicPlan.sha256)throw Error('public-plan-body');
const oldPlan=JSON.parse(originalPlanBody);
const {createPublicOrdinalInput}=await import(pathToFileURL(plan.inputAdapter));
const original=await import(pathToFileURL(plan.originalManager));
const observed=await import(pathToFileURL(plan.observedManager));
const {normalizeSegmentedJSON}=await import(pathToFileURL(plan.normalizer));
const prefix=[],summaries=[];let parity=0;
configure(output+'/cohorts.jsonl');
for(const c of plan.cases){
 const body=readFileSync(c.path);if(body.length!==c.bytes||sha(body)!==c.sha256)throw Error('sealed-public-journal');
 const lines=body.toString('utf8').trimEnd().split('\n');if(lines.length!==c.count)throw Error('complete-fixed-case-count');
 const binding=createPublicOrdinalInput(oldPlan,c.name),baseline=original.createSegmentedReplay(binding.options,'adjacent'),
  tapped=observed.createSegmentedReplay(binding.options,'adjacent');
 let prefixEqual=0,poses=0;const reasons={},anchors={};
 try{for(let i=0;i<c.count;i++){
  const old=JSON.parse(lines[i]),input=binding.accept(old.providedSource,old.localPort);
  if(!isDeepStrictEqual(input,old.input))throw Error('original-input-exact');
  const expected=baseline.accept(input),context={case:c.name,readIndex:i};setContext(context);
  const actual=tapped.accept(input);if(!isDeepStrictEqual(actual,expected))throw Error('observer-changed-original-result');parity++;
  if(actual.state==='failed'||actual.state==='retired')throw Error('source-owner-failure');
  if(actual.trackerOutput.pose)poses++;reasons[actual.reason]=(reasons[actual.reason]??0)+1;
  if(context.bootstrap){const age=String(context.bootstrap.anchorReadAge);anchors[age]=(anchors[age]??0)+1;}
  const normalized=sha(normalizeSegmentedJSON({...actual,case:'common-prefix'},binding));
  if(c.name==='nominal'&&i<301)prefix.push(normalized);
  if(c.name==='prefix'){if(normalized!==prefix[i])throw Error('independent-fresh-prefix');prefixEqual++;}
 } }finally{baseline.close();tapped.close();binding.close();}
 if(['empty','frozen'].includes(c.name)&&poses)throw Error('negative-produced-pose');
 summaries.push({case:c.name,transactions:c.count,poses,reasons,anchorReadAgeCounts:anchors,prefixEqual});
}
const observedProof=seal(),cohortBody=readFileSync(output+'/cohorts.jsonl');
if(parity!==905||observedProof.events.length!==4||summaries.find(c=>c.case==='prefix').prefixEqual!==301)throw Error('exact-public-universe');
const proof={schema:'walkthu-fixed-public-observer-seal/v1',baselineParityTransactions:parity,cases:summaries,
 ...observedProof,cohortsSha256:sha(cohortBody),cohortsBytes:cohortBody.length,
 inputsKnownDevelopment:true,imagesRead:false,truthRead:false,providerAuthority:false};
writeFileSync(output+'/cohort-seal.json',JSON.stringify(proof,null,2)+'\n',{flag:'wx'});
const fd=openSync(output+'/cohort-seal.json','r');fsyncSync(fd);closeSync(fd);
console.log(JSON.stringify({baselineParityTransactions:parity,cohorts:observedProof.events.length,freshPrefix:301,providerAuthority:false}));
