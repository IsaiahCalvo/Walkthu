// SPDX-License-Identifier: MIT
// All fixed source transactions. No truth, images, registration or offset search.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const sha=body=>createHash('sha256').update(body).digest('hex');
const plan=JSON.parse(readFileSync(process.env.WALKTHU_AVAILABILITY_PLAN,'utf8')),out=process.env.WALKTHU_AVAILABILITY_OUTPUT;
const planBody=readFileSync(plan.publicPlan.path);assert.equal(sha(planBody),plan.publicPlan.sha256);
const originalPlan=JSON.parse(planBody),{createPublicOrdinalInput}=await import(pathToFileURL(plan.inputAdapter));
const {createSegmentedReplay}=await import(pathToFileURL(plan.manager));
const {normalizeSegmentedJSON}=await import(pathToFileURL(plan.normalizer));
const {PNP_POLICY}=await import(pathToFileURL(plan.pnp));
const prefix=[],cases=[];let transactions=0;
for(const c of plan.cases){
 const body=readFileSync(c.path);assert.equal(body.length,c.bytes);assert.equal(sha(body),c.sha256);
 const lines=body.toString('utf8').trimEnd().split('\n');assert.equal(lines.length,c.count);
 const binding=createPublicOrdinalInput(originalPlan,c.name),manager=createSegmentedReplay(binding.options,'adjacent');
 const reasons={},phases={},losses=[],segments={};let poses=0,prefixEqual=0,longestPoseRun=0,currentPoseRun=0;
 const outputDigest=createHash('sha256');
 try{for(let i=0;i<c.count;i++){
  const old=JSON.parse(lines[i]),input=binding.accept(old.providedSource,old.localPort);assert.deepEqual(input,old.input);
  const actual=manager.accept(input);transactions++;
  assert.ok(!['failed','retired'].includes(actual.state),'contract/ownership failure: '+actual.reason);
  assert.deepEqual(actual.originalInput,input,'unchanged raw ingress identity');
  const source=actual.trackerOutput.sourceCurrent;
  assert.equal(source.epoch,input.epoch);assert.equal(source.readOrdinal,input.readOrdinal);
  assert.equal(source.imageFrameId,input.imageFrameId);assert.equal(source.receipt.beforeMs,input.receipt.beforeMs);
  assert.equal(source.receipt.afterMs,input.receipt.afterMs);
  for(const key of ['positionM','metricScale','physicalUp','walkingHeadingRad','floor','buildingRegistration','segmentRegistration'])assert.equal(actual[key],null);
  const tracking=actual.trackerOutput;
  reasons[actual.reason]=(reasons[actual.reason]??0)+1;phases[actual.state]=(phases[actual.state]??0)+1;
  const generation=String(actual.segment.generation);
  const segment=segments[generation]??={transactions:0,poses:0,reasonCounts:{}};segment.transactions++;
  segment.reasonCounts[actual.reason]=(segment.reasonCounts[actual.reason]??0)+1;
  if(tracking.pose){
   poses++;segment.poses++;currentPoseRun++;longestPoseRun=Math.max(longestPoseRun,currentPoseRun);
   assert.equal(tracking.phase,'tracking');assert.equal(tracking.pose.effectiveReadOrdinal,input.readOrdinal);
   assert.equal(tracking.checks.refinement.converged,true);
   assert.ok(tracking.checks.inliers>=24&&tracking.checks.inliers/tracking.checks.matches>=.7);
  }else currentPoseRun=0;
  if(actual.state==='lost')losses.push({readIndex:i,generation:actual.segment.generation,reason:tracking.reason,
   mappedMatches:tracking.counts?.mappedMatches??null,initialInliers:tracking.checks?.initialInliers??null,
   finalInliers:tracking.checks?.inliers??null,refinement:tracking.checks?.refinement??null});
  const normalized=normalizeSegmentedJSON({...actual,case:'common-prefix'},binding),digest=sha(normalized);
  outputDigest.update(normalized+'\n');
  if(c.name==='nominal'&&i<301)prefix.push(digest);
  if(c.name==='prefix'){assert.equal(digest,prefix[i],'fresh causal prefix');prefixEqual++;}
 }}finally{manager.close();binding.close();}
 if(['empty','frozen'].includes(c.name))assert.equal(poses,0,'negative must not produce pose');
 cases.push({case:c.name,transactions:c.count,poses,longestPoseRun,prefixEqual,phases,reasons,segments,losses,
  normalizedOutputSha256:outputDigest.digest('hex'),journalSha256:c.sha256});
 console.log(JSON.stringify({case:c.name,transactions:c.count,poses,longestPoseRun,prefixEqual}));
}
assert.equal(transactions,905);assert.equal(cases[1].prefixEqual,301);
writeFileSync(out+'/product-replay-safe.json',JSON.stringify({protocol:PNP_POLICY.protocol,numericalChanges:true,transactions,cases,
 allOriginalInputsExact:true,freshCausalPrefix:301,truthRead:false,imagesRead:false,inputsKnownDevelopment:true,
 phoneAccuracyQualified:false,metricPositionQualified:false,providerAuthority:false},null,2)+'\n',{flag:'wx'});
