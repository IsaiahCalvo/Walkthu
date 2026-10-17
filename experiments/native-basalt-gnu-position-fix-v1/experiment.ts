// SPDX-License-Identifier: MIT
// Only sealed source rows plus two already selected position values enter this
// process. No reference file, quaternion or estimator interface is available.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {selectSourceFixes,evaluateTwoPositionFixes,actualPositionOnly,replayEventPrefix,EXPERIMENT_PLANE,PAGE,type SourceRow,type Fix} from './position-fix';
const digest=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
function need(v:unknown,r:string):asserts v{if(!v)throw Error(r);}
async function main(){
 const[mode,inputFile,inputSha,outFile]=process.argv.slice(2);need(mode==='select'||mode==='engine','exact-independent-phase');
 const bytes=fs.readFileSync(inputFile);need(digest(bytes)===inputSha,'phase-input-byte-seal');const p=JSON.parse(bytes.toString());
 need(p.schema==='walkthu-GNU-position-fix-source-input/v1'&&Array.isArray(p.rows)&&p.rows.length===601&&p.referenceOrientationUsed===false,'fixed-source-only-input');
 const rows=p.rows as SourceRow[],sourceRowsSha256=digest(JSON.stringify(rows.map(r=>[r.index,r.sourceNs,r.owner,r.eligible,r.position]))),selections=([.5,1]as const).map(chord=>selectSourceFixes(rows,chord));
 if(mode==='select'){
  const refusal=await Promise.all(([.5,1]as const).map(chord=>actualPositionOnly(rows,chord,async()=>{throw Error('unknown-plane-oracle-must-not-run');})));
  const result={schema:'walkthu-GNU-position-fix-selection-seal/v1',sourceInputSha256:inputSha,sourceRowsSha256,queries:601,selections,strictUnknownPlane:refusal,GTRead:false,referenceOrientationUsed:false,page:PAGE};
  fs.writeFileSync(outFile,JSON.stringify(result)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify({status:'source-selections-sealed-before-truth',queries:601,selections:selections.map(v=>({chordM:v.chordM,complete:v.complete})),sha256:digest(fs.readFileSync(outFile))}));return;
 }
 need(p.oracleFixes&&Object.keys(p.oracleFixes).sort().join('|')==='0.5|1'&&p.selectionSeal&&p.selectionSha256,'sealed-oracle-input-required');
 const selectionBytes=fs.readFileSync(p.selectionSeal);need(digest(selectionBytes)===p.selectionSha256,'original-pretruth-selection-seal');const selected=JSON.parse(selectionBytes.toString());
 need(selected.sourceRowsSha256===sourceRowsSha256&&JSON.stringify(selected.selections)===JSON.stringify(selections),'oracle-cannot-change-source-selection');
 const cases=[];
 for(const chord of [.5,1]as const){
  const fixes=p.oracleFixes[String(chord)]as Fix[];
  if(!selections.find(v=>v.chordM===chord)!.complete||fixes===null){cases.push({chordM:chord,status:'UNKNOWN-two-source-fixes-or-reference-brackets-unavailable',queries:601});continue;}
  const unknown=evaluateTwoPositionFixes(rows,chord,fixes,{kind:'unknown'});
  const variants:Record<string,any>={unknown};
  for(const variant of ['normal','missing-second','late-second','coincident-second','wrong-second']as const){try{variants[variant]=evaluateTwoPositionFixes(rows,chord,fixes,{kind:'configured-gravity-model-experiment'},variant);}catch(e){if(variant!=='wrong-second')throw e;variants[variant]={status:'UNKNOWN-predeclared-wrong-fix-outside-fixed-page',queries:601};}}
  const prefixChecks=[];for(const[name,value]of Object.entries(variants)){if(!value.records)continue;for(const limit of [1,8,32,128,300]){const prefix=replayEventPrefix(rows,value.eventLog,limit,value.records.map((r:any)=>r.queryAtSessionMs));need(JSON.stringify(prefix)===JSON.stringify(value.records.slice(0,limit)),'forward-only-prefix-equality');prefixChecks.push({mode:name,limit,identical:true});}}
  cases.push({chordM:chord,status:'executed-shipped-engine-under-explicit-assumptions',variants,prefixChecks});
 }
 const result={schema:'walkthu-GNU-position-fix-engine-output/v1',sourceInputSha256:p.sourceInputSha256,engineInputSha256:inputSha,selectionSha256:p.selectionSha256,queries:601,cases,GTOrientationUsed:false,GTInputToEstimator:false,additionalPhysicalFloorFacts:false,experimentPlaneIdentifier:EXPERIMENT_PLANE,physicalUp:'unknown',physicalFloor:'unknown',postPredictionMetricAccessStillForbiddenUntilSeal:true};
 fs.writeFileSync(outFile,JSON.stringify(result)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify({status:'engine-predictions-sealed-before-metric-truth',queries:601,sha256:digest(fs.readFileSync(outFile))}));
}
main().catch(e=>{console.error(e instanceof Error?e.message:'position-only-experiment-failed');process.exitCode=1;});
