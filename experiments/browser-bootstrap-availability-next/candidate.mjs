// SPDX-License-Identifier: MIT
// A distinct experimental algorithm; never a fallback acceptance or provider.
import {readFileSync,writeFileSync,openSync,fsyncSync,closeSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {measureCandidate} from './observer.mjs';
const plan=JSON.parse(readFileSync(process.env.WALKTHU_AVAILABILITY_PLAN,'utf8')),out=process.env.WALKTHU_AVAILABILITY_OUTPUT;
const seal=JSON.parse(readFileSync(out+'/cohort-seal.json','utf8')),body=readFileSync(out+'/cohorts.jsonl');
if(createHash('sha256').update(body).digest('hex')!==seal.cohortsSha256||seal.baselineParityTransactions!==905)throw Error('feature-cohort-seal-required');
const {solveFixedMapPnP}=await import(pathToFileURL(plan.candidatePnP));
const rows=body.toString('utf8').trimEnd().split('\n').map(JSON.parse),results=[];
if(rows.length!==4)throw Error('whole-fixed-cohort-universe');
for(const row of rows){
 const measured=measureCandidate(()=>solveFixedMapPnP(row.pairs,row.model,row.seed)),result=measured.result;
 const originalInitial=row.stages.find(s=>s.stage==='initial'),candidateInitial=measured.stages.find(s=>s.stage==='initial');
 if(JSON.stringify(originalInitial)!==JSON.stringify(candidateInitial))throw Error('changed-initial-ransac-hypothesis');
 if(result.accepted&&(!result.checks.refinement?.converged||result.checks.inliers<24||result.checks.inliers/row.pairs.length<.7))throw Error('candidate-skipped-original-final-gates');
 results.push({case:row.case,readIndex:row.readIndex,result,stages:measured.stages,initialHypothesisExact:true,
  algorithm:'unchanged-refine-starting-from-valid-ransac-best-without-full-cohort-DLT-reinitialization',providerAuthority:false});
}
writeFileSync(out+'/candidate-results.json',JSON.stringify(results)+'\n',{flag:'wx'});
for(const name of ['candidate-results.json']){const fd=openSync(out+'/'+name,'r');fsyncSync(fd);closeSync(fd);}
const predictionSeal={schema:'walkthu-fixed-candidate-prediction-seal/v1',cohortsSha256:seal.cohortsSha256,
 candidateResultsSha256:createHash('sha256').update(readFileSync(out+'/candidate-results.json')).digest('hex'),
 cohorts:results.length,initialHypothesesExact:true,referenceNotRun:true};
writeFileSync(out+'/candidate-seal.json',JSON.stringify(predictionSeal)+'\n',{flag:'wx'});
const sealFd=openSync(out+'/candidate-seal.json','r');fsyncSync(sealFd);closeSync(sealFd);
console.log(JSON.stringify({fixedCohorts:results.length,accepted:results.filter(r=>r.result.accepted).length,initialHypothesesExact:true,providerAuthority:false}));
