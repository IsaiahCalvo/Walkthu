// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const plan=JSON.parse(readFileSync(process.env.WALKTHU_FRONTEND_PLAN,'utf8'));
const out=process.env.WALKTHU_FRONTEND_OUTPUT;
const {FeatureObservationAdapter:Base}=await import(pathToFileURL(plan.adapter));
const {createLocalFeaturePort}=await import(pathToFileURL(plan.port));
const q=(state)=>state==='tracked'?{seeded:0,previous:8,forwardAccepted:8,retained:8,retainedRatio:1}:state==='seeded'?{seeded:8,previous:0,forwardAccepted:0,retained:0,retainedRatio:null}:{seeded:0,previous:8,forwardAccepted:2,retained:2,retainedRatio:.25};
function packet(i,state){
 const epoch='authored-observer-owner',frameId=epoch+':frame',imageTransformId='authored-grid';
 const tracks=state==='tracked'?Array.from({length:8},(_,j)=>({from:{x:40+j*20+i-1,y:60+j*3},to:{x:40+j*20+i,y:60+j*3},forwardBackwardErrorPx:.1})):[];
 return {protocol:'visual-feature-frontend-v1',state,reason:state==='tracked'?'pixel-correspondences-only':state==='seeded'?'features-reseeded':'insufficient-consistent-tracks',readAttempt:i,coordinateUnit:'pixels',tracks,quality:q(state),
 provenance:{epoch,frameId,imageTransformId,width:320,height:240,format:'rgba8',stride:1280,nativeFrameId:null,callbackSequence:i,callbackFrameId:epoch+':read-attempt-'+i,receiptClock:{id:'expo-js-performance',epoch,unit:'ms',value:i*50+1,semantics:'receipt-only',acquisitionQualified:false},presentationClock:null,mediaClock:null,captureClock:null},
 acquisitionQualification:'unknown',nativeFrameIdentity:'unknown',metricPose:null,walkingHeadingRad:null,walkingState:'unknown'};
}
function result(i=0,reset='source-unknown'){
 return {inputReadAttempt:i,state:'unknown',reason:'source-unknown',inputState:'unknown',inputReason:'authored-absence',quality:q('unknown'),observations:[],retiredFeatureIds:[],continuityResetReasons:[reset]};
}
async function fresh(name){
 process.env.WALKTHU_PUBLIC_FRONTEND_DIAGNOSTICS=out+'/'+name+'.jsonl';
 return await import(pathToFileURL(plan.observer).href+'?owner='+name);
}
test('actual port/adapter DTOs remain deep-exact through seed, tracked, loss and reseed',async()=>{
 const observer=await fresh('port-parity'),wrapped=observer.wrapObservationAdapter(Base),epoch='authored-observer-owner';
 let expected,actual;
 const baseline=createLocalFeaturePort({epoch,ObservationAdapter:Base,onFeatures:v=>{expected=v;}});
 const observed=createLocalFeaturePort({epoch,ObservationAdapter:wrapped,onFeatures:v=>{actual=v;}});
 const states=['seeded','tracked','tracked','unknown','seeded','tracked'];let oldIds;
 try{for(let i=0;i<states.length;i++){
  const input=packet(i,states[i]),before=structuredClone(input);
  const metadata={readOrdinal:i,imageFrameId:epoch+':frame',pixelTransformId:'authored-grid',width:320,height:240,beforeMs:i*50,afterMs:i*50+1};
  assert.equal(baseline.deliver(input,metadata),true);observer.observeFrontend('nominal',i,input);
  assert.equal(observed.deliver(input,metadata),true);assert.deepEqual(actual,expected);assert.deepEqual(input,before);
  if(i===2)oldIds=actual.features.map(f=>f.id);
  if(i===3)assert.deepEqual(actual.features,[]);
  if(i===5)assert.ok(actual.features.every(f=>f.id>Math.max(...oldIds)));
 }}finally{baseline.close();observed.close();}
 assert.equal(observer.finishObserver(6).records,6);
 const rows=readFileSync(out+'/port-parity.jsonl','utf8').trimEnd().split('\n').map(JSON.parse);
 assert.equal(rows[3].frontend.reason,'insufficient-consistent-tracks');assert.equal(rows[3].adapter.retiredCount,8);
 assert.equal(rows[4].frontend.quality.seeded,8);assert.equal(rows[4].adapter.observationCount,0);
});
test('wrapper delegates once and returns the same actual result without exporting coordinates',async()=>{
 const observer=await fresh('identity');let count=0,captured;
 class Witness extends Base{accept(input){count++;captured=super.accept(input);return captured;}}
 const observed=new (observer.wrapObservationAdapter(Witness))({streamId:'authored-observer-owner'});
 const input=packet(0,'tracked');observer.observeFrontend('nominal',0,input);
 assert.equal(observed.accept(input),captured);assert.equal(count,1);observer.finishObserver(1);
 const row=JSON.parse(readFileSync(out+'/identity.jsonl','utf8'));
 const forbidden=new Set(['tracks','observations','featureId','x','y','from','to','point','provenance']);
 const check=value=>{if(value&&typeof value==='object')for(const [key,child]of Object.entries(value)){assert.ok(!forbidden.has(key));check(child);}};check(row);
});
test('wrong joins, overlapping reads and incomplete finalization fail permanently',async()=>{
 for(const kind of ['wrong-join','overlap','incomplete']){
  const observer=await fresh(kind);observer.observeFrontend('nominal',0,packet(0,'unknown'));
  if(kind==='wrong-join')assert.throws(()=>observer.observeAdapter(result(1)),/diagnostic-current-adapter-join/);
  if(kind==='overlap')assert.throws(()=>observer.observeFrontend('nominal',1,packet(1,'unknown')),/diagnostic-current-frontend-join/);
  if(kind==='incomplete')assert.throws(()=>observer.finishObserver(0),/diagnostic-incomplete-journal/);
  assert.throws(()=>observer.observeAdapter(result()),/diagnostic-owner-failed/);
 }
});
test('fresh-path ownership refuses existing files without overwriting evidence',async()=>{
 const path=out+'/collision.jsonl';writeFileSync(path,'preserved',{flag:'wx'});
 process.env.WALKTHU_PUBLIC_FRONTEND_DIAGNOSTICS=path;
 await assert.rejects(import(pathToFileURL(plan.observer).href+'?owner=collision'),error=>error.code==='EEXIST');
 assert.equal(readFileSync(path,'utf8'),'preserved');
});
test('real kernel file-size failure cannot yield a completed diagnostic',()=>{
 const path=out+'/actual-fsize.jsonl';
 const code="import os,resource,signal,sys;resource.setrlimit(resource.RLIMIT_FSIZE,(0,0));signal.signal(signal.SIGXFSZ,signal.SIG_IGN);os.execv(sys.argv[1],sys.argv[1:])";
 const child=spawnSync(plan.python,['-B','-c',code,plan.node,'--max-old-space-size=64',plan.controlChild],{encoding:'utf8',timeout:5000,env:{...process.env,WALKTHU_PUBLIC_FRONTEND_DIAGNOSTICS:path,WALKTHU_CONTROL_OBSERVER:plan.observer}});
 assert.equal(child.status,0,child.stderr);assert.equal(child.signal,null);assert.match(child.stdout,/actual-kernel-EFBIG-and-sticky-failure/);assert.equal(statSync(path).size,0);
});
test('the 906th source record fails before writing and cannot continue',async()=>{
 const observer=await fresh('records');
 for(let i=0;i<905;i++){observer.observeFrontend('nominal',i,packet(i,'unknown'));observer.observeAdapter(result(i));}
 observer.observeFrontend('nominal',905,packet(905,'unknown'));assert.throws(()=>observer.observeAdapter(result(905)),/diagnostic-record-bound/);
 assert.throws(()=>observer.finishObserver(905),/diagnostic-owner-failed/);
 assert.equal(readFileSync(out+'/records.jsonl','utf8').trimEnd().split('\n').length,905);
});
test('oversized records are refused before any partial diagnostic is written',async()=>{
 const observer=await fresh('oversize');observer.observeFrontend('nominal',0,packet(0,'unknown'));
 assert.throws(()=>observer.observeAdapter(result(0,'X'.repeat(2048))),/diagnostic-record-bound/);
 assert.equal(statSync(out+'/oversize.jsonl').size,0);assert.throws(()=>observer.finishObserver(0),/diagnostic-owner-failed/);
});
test('the aggregate byte budget fails before the record-count budget',async()=>{
 const observer=await fresh('bytes');let completed=0;
 for(let i=0;i<905;i++){
  observer.observeFrontend('nominal',i,packet(i,'unknown'));
  try{observer.observeAdapter(result(i,'X'.repeat(1200)));completed++;}catch(error){assert.match(error.message,/diagnostic-record-bound/);break;}
 }
 assert.ok(completed>0&&completed<905);assert.ok(statSync(out+'/bytes.jsonl').size<=1024*1024);
 assert.throws(()=>observer.finishObserver(completed),/diagnostic-owner-failed/);
});
