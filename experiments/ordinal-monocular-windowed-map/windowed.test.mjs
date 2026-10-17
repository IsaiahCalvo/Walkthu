import assert from 'node:assert/strict';import test from 'node:test';
import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {createWindowedCameraTracker} from './backend/ordinal-monocular-streaming-tracking/tracker.mjs';
import {createStreamingCameraTracker} from '../ordinal-monocular-streaming-tracking/tracker.mjs';
import {STREAM_CONFIG,packet,scene} from '../ordinal-monocular-streaming-bootstrap/fixtures.mjs';
const I=[1,0,0,0,1,0,0,0,1],R=scene().R,old=[],fresh=[];
for(let row=0;row<6;row++)for(let col=0;col<10;col++){
 if(col===4||col===5)continue;
 old.push({id:row*10+col,X:[(col-4.5)*.45,(row-2.5)*.45,4+((col*7+row*3)%11)*.32]});
}
for(let row=0;row<4;row++)for(let col=0;col<8;col++)fresh.push({id:100+row*8+col,X:[(col-3.5)*.55+.03,(row-1.5)*.7+.02,4.13+((col*7+row*3)%11)*.32]});
function values(i,{falseBirth=false,withholdCheck=false}={}){
 const points=i<2?old:withholdCheck&&i===6?fresh:i>=9?fresh:[...old,...fresh];
 const rotation=i===0?I:R,t=i===0?[0,0,0]:[.7-(i-1)*.03,.04,.03];
 return points.map(({id,X})=>{const q=[0,1,2].map(j=>rotation.slice(j*3,j*3+3).reduce((v,x,k)=>v+x*X[k],t[j]));
  return {id,point:[400*q[0]/q[2]+320+(falseBirth&&i===5&&id>=100?-5:0),410*q[1]/q[2]+240]};});
}
function walk(factory,n=10,options={}){const tracker=factory(STREAM_CONFIG),rows=[];for(let i=0;i<n;i++)rows.push(tracker.accept(packet(tracker.modelKey,values(i,options),i+1)));return {tracker,rows};}
test('slow accepted motion accumulates baseline, verifies later, and replaces all old map points',()=>{
 const adjacent=walk(createStreamingCameraTracker),windowed=walk(createWindowedCameraTracker);
 assert.equal(adjacent.rows[1].phase,'provisional-seed');assert.equal(windowed.rows[1].phase,'provisional-seed');
 for(const r of adjacent.rows.slice(2,9)){assert.equal(r.phase,'tracking',r.reason);assert.equal(r.mapMaintenance.inserted,0);assert.equal(r.mapMaintenance.createdPending,0);}
 assert.equal(adjacent.rows[9].phase,'lost');
 for(const r of windowed.rows.slice(2))assert.equal(r.phase,'tracking',r.reason);
 assert.equal(windowed.rows[9].landmarks,32);assert.equal(windowed.rows[9].insertedLandmarks,32);assert.equal(windowed.rows[9].prunedAbsentLandmarks,48);
 const firstBirth=windowed.rows.findIndex(r=>(r.mapMaintenance?.createdPending??0)>0);
 const firstInsertion=windowed.rows.findIndex(r=>(r.mapMaintenance?.inserted??0)>0);
 assert.ok(firstBirth>=5);assert.ok(firstInsertion>firstBirth);
 assert.equal(windowed.rows[firstBirth].mapMaintenance.inserted,0);
 assert.equal(windowed.rows[firstInsertion].counts.mappedMatches,48);
 assert.equal(windowed.rows[firstInsertion].mapMaintenance.insertionAfterCurrentPnP,true);
 for(let i=2;i<windowed.rows.length;i++)for(const past of windowed.rows[i].mapMaintenance.birthHistoryReadOrdinals)assert.ok(past>=2&&past<i);
});
test('seed is not accepted PnP history and the history never exceeds eight frames',()=>{
 const {rows}=walk(createWindowedCameraTracker,9);
 assert.equal(rows[1].acceptedPoseHistory,0);assert.equal(rows[2].acceptedPoseHistory,1);assert.equal(rows[2].mapMaintenance.createdPending,0);
 const tracker=createWindowedCameraTracker(STREAM_CONFIG);
 for(let i=0;i<18;i++){
  const f=i<2?values(i):values(2).filter(p=>p.id<100);
  const r=tracker.accept(packet(tracker.modelKey,f,i+1));assert.ok(r.acceptedPoseHistory<=8);
  if(i>=2)assert.equal(r.acceptedPoseHistory,Math.min(i-1,8));
 }
});
test('false birth geometry cannot authorize its own pose or survive an independent later check',()=>{
 const {rows}=walk(createWindowedCameraTracker,7,{falseBirth:true});
 for(const r of rows.slice(2))assert.equal(r.phase,'tracking',r.reason);
 assert.ok(rows[5].mapMaintenance.createdPending>0);assert.equal(rows[5].mapMaintenance.inserted,0);
 assert.equal(rows[6].mapMaintenance.inserted,0);assert.ok(rows[6].mapMaintenance.rejected['third-view-reprojection']>0);
 assert.equal(rows[6].counts.mappedMatches,48);
});
test('pending candidates cannot rescue a check pose when old map support is withheld',()=>{
 const {tracker,rows}=walk(createWindowedCameraTracker,7,{withholdCheck:true});
 assert.ok(rows[5].mapMaintenance.createdPending>0);
 assert.equal(rows[6].phase,'lost');assert.equal(rows[6].pose,null);assert.equal(rows[6].insertedLandmarks,0);
 assert.equal(rows[6].acceptedPoseHistory,0);assert.equal(rows[6].pendingLandmarks,0);
 assert.equal(tracker.accept(packet(tracker.modelKey,values(7),8)).phase,'lost');
});
test('foreign source, receipt rollback and repeated request identity fail closed',()=>{
 for(const mode of ['epoch','owner','model','processing','pixel','clock','repeat']){
  const tracker=createWindowedCameraTracker(STREAM_CONFIG);for(let i=0;i<3;i++)tracker.accept(packet(tracker.modelKey,values(i),i+1));
  const f=packet(tracker.modelKey,values(3),4);
  if(mode==='epoch')f.epoch='foreign';if(mode==='owner')f.ownerEpoch='foreign';if(mode==='model')f.modelKey='foreign';
  if(mode==='processing')f.processingImplementationSha256='b'.repeat(64);if(mode==='pixel')f.pixelTransformId='foreign';
  if(mode==='clock')f.receipt.beforeMs=0;if(mode==='repeat'){f.requestSequence=3;f.requestId=STREAM_CONFIG.ownerEpoch+':request:3';}
  const r=tracker.accept(f);assert.equal(r.phase,'failed',mode);assert.equal(r.pose,null);assert.equal(r.acceptedPoseHistory,0);
 }
});
test('history cannot resurrect old IDs or expose caller map/pose authority',()=>{
 const {tracker}=walk(createWindowedCameraTracker);const f=values(10);f.push(values(10-1)[0]);
 // An actual retired old ID, rather than duplicating a fresh current ID.
 f[f.length-1]={id:0,point:values(2)[0].point};
 const r=tracker.accept(packet(tracker.modelKey,f,11));assert.equal(r.phase,'failed');assert.equal(r.pose,null);
 assert.equal(tracker.snapshot().pose,null);assert.equal(tracker.close().acceptedPoseHistory,0);
 assert.throws(()=>createWindowedCameraTracker({...STREAM_CONFIG,seedPose:{}}));
});
test('derived history code has exact inverse; all numerical geometry bodies are unchanged',()=>{
 const dir=new URL('./',import.meta.url),d=JSON.parse(readFileSync(new URL('derivation.json',dir))),h=b=>createHash('sha256').update(b).digest('hex');
 for(const e of d.entries){let t=readFileSync(new URL(e.path,dir),'utf8');assert.equal(h(t),e.derived_sha256);
  for(const edit of [...e.edits].reverse())t=t.replaceAll(edit.after,edit.before);
  assert.equal(h(t),e.original_sha256);assert.equal(t,readFileSync(new URL('../../'+e.original_path,dir),'utf8'));
 }
 assert.equal(d.geometry_thresholds_changed,false);
});
