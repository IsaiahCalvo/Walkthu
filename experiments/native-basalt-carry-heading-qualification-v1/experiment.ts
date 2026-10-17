// SPDX-License-Identifier: MIT
// No reference reader. Oracle positions arrive only after the source-selection seal.
import fs from 'node:fs';
import {createHash}from 'node:crypto';
import {evaluateHeadingBaseline,opticalHeading,POLICY,type Row,type Fix,type Quat,type Scope}from './heading';
import {selectSourceFixes,evaluateTwoPositionFixes,replayEventPrefix,PAGE}from '/workspace/scratch/indoor-runtime/experiments/native-basalt-gnu-position-fix-v1/position-fix';
const hash=(v:string|Buffer)=>createHash('sha256').update(v).digest('hex');
function need(v:unknown,s:string):asserts v{if(!v)throw Error(s);}
async function main(){
 const[mode,inputFile,inputSha,outFile]=process.argv.slice(2);need(mode==='select'||mode==='engine','exact-heading-phase');
 const raw=fs.readFileSync(inputFile);need(hash(raw)===inputSha,'exact-owned-phase-input');const p=JSON.parse(raw.toString());
 const rows=p.rows as Row[];need(p.schema==='walkthu-carry-heading-source-input/v1'&&rows.length===601&&p.GTOrientationUsed===false,'fixed601-source-only-heading-input');
 const selected=selectSourceFixes(rows,.5);need(selected.complete&&selected.first===33&&selected.second===173,'unchanged-causal-source-first33-second173');
 const sourceRowsSha256=hash(JSON.stringify(rows));
 if(mode==='select'){
  fs.writeFileSync(outFile,JSON.stringify({schema:'walkthu-carry-heading-selection-seal/v1',inputSha256:inputSha,sourceRowsSha256,selection:selected,policy:POLICY,GTRead:false})+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify({status:'source-heading-selection-sealed',queries:601,sha256:hash(fs.readFileSync(outFile))}));return;
 }
 const sealBytes=fs.readFileSync(p.selection.path);need(hash(sealBytes)===p.selection.sha256,'pre-reference-source-seal-required');const seal=JSON.parse(sealBytes.toString());
 need(seal.sourceRowsSha256===sourceRowsSha256&&JSON.stringify(seal.selection)===JSON.stringify(selected),'no-oracle-selection-change');
 const fixes=p.fixes as Fix[];need(fixes.length===2,'exactly-two-position-fixes');
 const scope=p.scope as Scope,extrinsic=p.imuFromCameraWxyz as Quat;
 const vio=evaluateTwoPositionFixes(rows,.5,fixes,{kind:'configured-gravity-model-experiment'});
 const maps=vio.records.map(r=>({index:r.index,xy:r.pageEstimate?[(r.pageEstimate.xPct-PAGE.centrePct)*PAGE.metres,(PAGE.centrePct-r.pageEstimate.yPct)*PAGE.metres]as const:null}));
 const baseline=evaluateHeadingBaseline(rows,maps,fixes,extrinsic,scope),prefixChecks=[];
 for(const limit of [1,8,32,128,300]){
  need(JSON.stringify(replayEventPrefix(rows,vio.eventLog,limit,vio.records.map(r=>r.queryAtSessionMs)))===JSON.stringify(vio.records.slice(0,limit)),'unchanged-shipped-engine-prefix');
  need(JSON.stringify(evaluateHeadingBaseline(rows.slice(0,limit),maps.slice(0,limit),fixes,extrinsic,scope))===JSON.stringify(baseline.slice(0,limit)),'causal-heading-prefix');
  prefixChecks.push({limit,vioIdentical:true,baselineIdentical:true});
 }
 // Native camera axis versus native net translation, neither is human heading.
 const discrepancy=rows.map((r,i)=>{
  const prior=rows[i-1],h=r.quaternionWxyz&&r.eligible?opticalHeading(r.quaternionWxyz,extrinsic):null;
  if(!prior?.eligible||!r.eligible||!prior.position||!r.position||h?.status!=='available')return{index:i,status:'unknown',angleRad:null,sourceDistanceM:null};
  const dx=r.position[0]-prior.position[0],dy=r.position[1]-prior.position[1],distance=Math.hypot(dx,dy);
  if(distance===0)return{index:i,status:'unknown-zero-net-translation',angleRad:null,sourceDistanceM:0};
  const a=h.yawRad-Math.atan2(dy,dx);return{index:i,status:'declared-rig-axis-comparison',angleRad:Math.abs(Math.atan2(Math.sin(a),Math.cos(a))),sourceDistanceM:distance};
 });
 fs.writeFileSync(outFile,JSON.stringify({schema:'walkthu-carry-heading-predictions/v1',queries:601,sourceRowsSha256,selectionSha256:p.selection.sha256,
  policy:POLICY,vio,maps,baseline,discrepancy,prefixChecks,referenceOrientationUsed:false,futureMetricReferenceNotRead:true})+'\n',{flag:'wx',mode:0o600});
 console.log(JSON.stringify({status:'both-map-predictions-sealed-before-future-reference',queries:601,sha256:hash(fs.readFileSync(outFile))}));
}
main().catch(e=>{console.error(e instanceof Error?e.message:'heading-source-phase-failed');process.exitCode=1;});
