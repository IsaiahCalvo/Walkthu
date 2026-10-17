// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateHeadingBaseline,opticalHeading,rotate,POLICY,type Row,type Quat,type MapRow,type Fix,type Scope} from './heading';
import {evaluateTwoPositionFixes,PAGE,type SourceRow} from '/workspace/scratch/indoor-runtime/experiments/native-basalt-gnu-position-fix-v1/position-fix';
const I:Quat=[1,0,0,0],RY:Quat=[Math.SQRT1_2,0,Math.SQRT1_2,0];
const rz=(a:number):Quat=>[Math.cos(a/2),0,0,Math.sin(a/2)];
const scope:Scope={owner:'authored-owner',sourceClock:'authored-ns',clockEpoch:'authored-epoch',frameEpoch:'authored-world'};
const fixes:Fix[]=[{index:33,referenceX:0,referenceY:0},{index:173,referenceX:1,referenceY:0}];
function rows():Row[]{return Array.from({length:601},(_,i)=>({...scope,index:i,sourceNs:String(i*50000000),eligible:i>=33,position:i>=33?[(i-33)*.5/140,0,0]:null,quaternionWxyz:i>=33?I:null}));}
function maps(r:readonly Row[],f=fixes):MapRow[]{
 const src:SourceRow[]=r.map(v=>({index:v.index,sourceNs:v.sourceNs,owner:v.owner,eligible:v.eligible,position:v.position}));
 const result=evaluateTwoPositionFixes(src,.5,f,{kind:'configured-gravity-model-experiment'});
 return result.records.map(v=>({index:v.index,xy:v.pageEstimate?[(v.pageEstimate.xPct-PAGE.centrePct)*PAGE.metres,(PAGE.centrePct-v.pageEstimate.yPct)*PAGE.metres]:null}));
}
const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-10);
test('camera optical+Z rotates camera-to-IMU then IMU-to-world',()=>{const h=opticalHeading(I,RY);assert.equal(h.status,'available');close(h.yawRad!,0);close(h.horizontalNorm!,1);});
test('body yaw rotates the optical axis in world, not inverse',()=>{close(opticalHeading(rz(Math.PI/2),RY).yawRad!,Math.PI/2);});
test('extrinsic direction is active camera-to-IMU',()=>{const q:Quat=[Math.SQRT1_2,Math.SQRT1_2,0,0];close(opticalHeading(I,q).yawRad!,-Math.PI/2);assert.equal(rotate(I,[0,0,1])![2],1);});
test('quaternion signs cannot alter projected heading or integrated map',()=>{const r=rows(),m=maps(r),neg=r.map(v=>({...v,quaternionWxyz:v.quaternionWxyz?[-v.quaternionWxyz[0],-v.quaternionWxyz[1],-v.quaternionWxyz[2],-v.quaternionWxyz[3]]as const:null}));assert.deepEqual(evaluateHeadingBaseline(r,m,fixes,RY,scope),evaluateHeadingBaseline(neg,m,fixes,RY.map(x=>-x)as unknown as Quat,scope));});
test('nonfinite and nonunit source quaternion cannot become a heading',()=>{assert.equal(opticalHeading([2,0,0,0],RY).status,'failed');assert.equal(opticalHeading([NaN,0,0,0],RY).status,'failed');});
test('model-vertical optical projection is unknown, never zero yaw',()=>{const h=opticalHeading(I,I);assert.equal(h.status,'unknown');assert.equal(h.yawRad,null);});
test('projection epsilon is predeclared and does not renormalize a vertical axis to horizontal',()=>{assert.equal(POLICY.horizontalProjectionMinimum,.1);const theta=Math.asin(.09);assert.equal(opticalHeading(I,[Math.cos(theta/2),0,Math.sin(theta/2),0]).status,'unknown');});
test('actual shipped two-fix map supplies same-distance steps at fixed scale',()=>{const r=rows(),m=maps(r),b=evaluateHeadingBaseline(r,m,fixes,RY,scope);close(b[174].twoFixScale!,2);close(b[174].stepMapM!,b[174].stepSourceScaledM!);close(b[600].xy![0],m[600].xy![0]);assert.equal(b.filter(v=>v.xy).length,428);});
test('in-place camera turning fabricates no translation',()=>{const r=rows().map((v,i)=>i>173?{...v,position:[.5,0,0]as const,quaternionWxyz:rz((i-173)*.01)}:v),m=maps(r),b=evaluateHeadingBaseline(r,m,fixes,RY,scope);close(b[600].xy![0],1);close(b[600].xy![1],0);assert.equal(b[600].stepMapM,0);});
test('walking while camera pans exposes camera direction versus travel direction',()=>{const r=rows().map((v,i)=>i>173?{...v,quaternionWxyz:rz(Math.PI/2)}:v),m=maps(r),b=evaluateHeadingBaseline(r,m,fixes,RY,scope);close(b[600].xy![0],1);assert.ok(b[600].xy![1]>1);close(m[600].xy![1],0);});
test('future source/camera changes cannot alter sealed-prefix records',()=>{const r=rows(),m=maps(r),tail=r.map((v,i)=>i>=400?{...v,quaternionWxyz:rz(1)}:v);assert.deepEqual(evaluateHeadingBaseline(r,m,fixes,RY,scope).slice(0,300),evaluateHeadingBaseline(tail,m,fixes,RY,scope).slice(0,300));for(const n of [1,8,32,128,300])assert.deepEqual(evaluateHeadingBaseline(r.slice(0,n),m.slice(0,n),fixes,RY,scope),evaluateHeadingBaseline(r,m,fixes,RY,scope).slice(0,n));});
test('missing current orientation loses all later baseline coverage without rejoining',()=>{const r=rows(),m=maps(r);r[200]={...r[200],quaternionWxyz:null};const b=evaluateHeadingBaseline(r,m,fixes,RY,scope);assert.ok(b.slice(200).every(v=>v.xy===null&&v.status==='unknown'));assert.ok(m[600].xy);});
test('stale source target is terminal and preserves earlier records',()=>{const r=rows(),m=maps(r);r[200]={...r[200],sourceNs:r[199].sourceNs};const b=evaluateHeadingBaseline(r,m,fixes,RY,scope);assert.equal(b[199].status,'conditional');assert.equal(b[200].reason,'source-clock-stale-or-gap');assert.equal(b[600].xy,null);});
test('changed source clock/frame/owner cannot silently rebase',()=>{for(const key of ['owner','sourceClock','clockEpoch','frameEpoch']as const){const r=rows(),m=maps(r);r[200]={...r[200],[key]:'foreign'};const b=evaluateHeadingBaseline(r,m,fixes,RY,scope);assert.equal(b[200].reason,'source-owner-or-frame-clock-changed');assert.equal(b[600].xy,null);}});
test('missing VIO interval is unknown rather than zero-distance or skip',()=>{const r=rows(),m=maps(r);m[200]={index:200,xy:null};const b=evaluateHeadingBaseline(r,m,fixes,RY,scope);assert.equal(b[200].reason,'source-or-VIO-map-interval-missing');assert.equal(b[600].xy,null);});
test('map/source scaled distance disagreement cannot be laundered into heading drift',()=>{const r=rows(),m=maps(r);m[200]={index:200,xy:[m[200].xy![0]+.01,0]};const b=evaluateHeadingBaseline(r,m,fixes,RY,scope);assert.equal(b[200].reason,'actual-map-distance-not-source-distance-times-fixed-scale');assert.equal(b[600].xy,null);});
test('unknown optical projection at second fix never activates the baseline',()=>{const r=rows(),m=maps(r);r[173]={...r[173],quaternionWxyz:[Math.SQRT1_2,0,-Math.SQRT1_2,0]};const b=evaluateHeadingBaseline(r,m,fixes,RY,scope);assert.equal(b[173].xy,null);assert.equal(b[600].xy,null);});
test('the shipped engine still rejects added oracle orientation fields',()=>{const r=rows();assert.throws(()=>evaluateTwoPositionFixes(r,.5,[fixes[0],{...fixes[1],orientation:0}]as unknown as Fix[],{kind:'configured-gravity-model-experiment'}));});
