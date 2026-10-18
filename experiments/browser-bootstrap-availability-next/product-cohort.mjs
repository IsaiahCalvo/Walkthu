// SPDX-License-Identifier: MIT
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const plan=JSON.parse(readFileSync(process.env.WALKTHU_AVAILABILITY_PLAN,'utf8')),out=process.env.WALKTHU_AVAILABILITY_OUTPUT;
const source=plan.sealedDiagnostic,sha=body=>createHash('sha256').update(body).digest('hex');
const body=readFileSync(source+'/cohorts.jsonl'),seal=JSON.parse(readFileSync(source+'/cohort-seal.json','utf8'));
assert.equal(sha(body),seal.cohortsSha256);assert.equal(seal.baselineParityTransactions,905);
const candidateBody=readFileSync(source+'/candidate-results.json'),candidateSeal=JSON.parse(readFileSync(source+'/candidate-seal.json','utf8'));
assert.equal(sha(candidateBody),candidateSeal.candidateResultsSha256);
const expected=JSON.parse(candidateBody),rows=body.toString('utf8').trimEnd().split('\n').map(JSON.parse);
assert.equal(rows.length,4);assert.equal(expected.length,4);
const {solveFixedMapPnP,PNP_POLICY}=await import(pathToFileURL(plan.pnp)),results=[];
for(let i=0;i<rows.length;i++){
 const row=rows[i],result=solveFixedMapPnP(row.pairs,row.model,row.seed);
 assert.deepEqual(result,expected[i].result,'product must exactly reproduce sealed candidate numerical outcome');
 if(result.accepted){assert.equal(result.checks.refinement.converged,true);assert.ok(result.checks.inliers>=24&&result.checks.inliers/row.pairs.length>=.7);}
 results.push({case:row.case,readIndex:row.readIndex,matches:row.pairs.length,accepted:result.accepted,reason:result.reason,
  initialInliers:result.checks.initialInliers??null,finalInliers:result.checks.inliers??null,
  refinement:result.checks.refinement??null,sealedCandidateExact:true});
}
assert.equal(results.filter(r=>r.accepted&&r.matches===47).length,2);
writeFileSync(out+'/product-cohort-safe.json',JSON.stringify({protocol:PNP_POLICY.protocol,results,
 uniqueInformativeKnownDevelopmentCohorts:1,duplicateFromFreshPrefix:true,cohortsSha256:sha(body),providerAuthority:false},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({fixedCohorts:4,sealedCandidateExact:true,uniqueInformativeKnownDevelopmentCohorts:1}));
