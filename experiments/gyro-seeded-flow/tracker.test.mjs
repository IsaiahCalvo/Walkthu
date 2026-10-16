// Original MIT deterministic authored rasters; software geometry, never hardware evidence.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {VisualFeatureTracker} from '../visual-features/tracker.js';
import {FeatureObservationAdapter} from '../visual-features/feature-observations.js';
import {GyroSeededFeatureTracker} from './tracker.mjs';
import {expRotation,transpose,projectDS,unprojectDS} from './rotation-seed.mjs';
const width=320,height=240,origin=1500000000000000000n,I=[1,0,0,0,1,0,0,0,1];
const camera={fx:150,fy:150,cx:159.5,cy:119.5,xi:0,alpha:0};
const scope={calibrationId:'authored-pinhole-as-DS',cameraFrame:'authored-camera',clockEpoch:'authored-source1',clockId:'authored-ns',imuFrame:'authored-imu',imageTransformId:'authored320x240'};
const profile={scope,camera,imageWidth:width,imageHeight:height,rotationImuFromCamera:I,biasPrior:{kind:'declared-zero-residual-bias',vector:[0,0,0]}};
function texture(x,y){return((Math.floor(x/5)*73856093^Math.floor(y/5)*19349663)>>>0)%220+15;}
function translated(dx=0){const a=new Uint8Array(width*height);for(let y=0;y<height;y++)for(let x=0;x<width;x++)a[y*width+x]=texture(x-dx,y);return a;}
const apply=(a,v)=>[0,1,2].map(r=>a[3*r]*v[0]+a[3*r+1]*v[1]+a[3*r+2]*v[2]);
function rotated(r){const back=transpose(r),a=new Uint8Array(width*height);for(let y=0;y<height;y++)for(let x=0;x<width;x++){const ray=unprojectDS(camera,[x,y]),p=projectDS(camera,apply(back,ray));a[y*width+x]=p?texture(...p):0;}return a;}
function frame(i,data=translated(i*2)){return{frameId:scope.cameraFrame,epoch:'authored-source1',imageTransformId:scope.imageTransformId,width,height,format:'gray8',stride:width,data,nativeFrameId:null,callbackFrameId:'authored-'+i,callbackSequence:i,receiptClock:{id:'authored-receipt',epoch:'epoch1',unit:'ms',value:i*50+1},presentationClock:null,mediaClock:null,captureClock:null};}
function motion(i,w=[0,0,0]){const samples=[];for(let ms=Math.max(0,(i-1)*50);ms<=i*50+5;ms+=5)samples.push({source_ns:String(origin+BigInt(ms)*1000000n),gyro:[...w],gyro_unit:'rad/s',source_vector_frame:scope.imuFrame});return{frameId:scope.cameraFrame,frameEpoch:'authored-source1',imageTransformId:scope.imageTransformId,callbackFrameId:'authored-'+i,callbackSequence:i,currentNs:String(origin+BigInt(i)*50000000n),scope:{...scope},samples};}
const xy=r=>r.tracks.map(t=>t.to);

test('disabled fork retains byte-identical original packets across translated/occluded/reseeded streams',()=>{
 const a=new VisualFeatureTracker(),b=new GyroSeededFeatureTracker();
 for(let i=0;i<10;i++){const f=frame(i);if(i===3)for(let y=0;y<height;y++)f.data.fill(0,y*width,y*width+120);if(i===6)f.data.fill(0);assert.equal(JSON.stringify(b.accept(f)),JSON.stringify(a.accept(f)));}
});
test('zero rotation matches original flow without silently changing pixels/coordinates/IDs',()=>{
 const a=new VisualFeatureTracker(),b=new GyroSeededFeatureTracker(profile),aa=new FeatureObservationAdapter({streamId:'same'}),bb=new FeatureObservationAdapter({streamId:'same'});
 for(let i=0;i<5;i++){const f=frame(i),data=f.data.slice(),x=a.accept(f),y=b.accept(f,motion(i));assert.deepEqual(y,x);assert.deepEqual(aa.accept(x),bb.accept(y));assert.deepEqual(f.data,data);if(i>0){assert.equal(b.lastGyroSeed.state,'available');assert.ok(b.lastGyroSeed.forwardUsed>0);}}
});
test('known signed camera rotation runs real forward/inverse-seeded LK and retains authored geometric matches',()=>{
 const r=expRotation([0,-.08,0]),t=new GyroSeededFeatureTracker(profile);assert.equal(t.accept(frame(0,translated()),motion(0)).state,'seeded');
 const result=t.accept(frame(1,rotated(r)),motion(1,[0,1.6,0]));assert.equal(t.lastGyroSeed.state,'available');assert.ok(t.lastGyroSeed.forwardUsed>=30);assert.ok(t.lastGyroSeed.backwardUsed>=30);assert.equal(result.state,'tracked');assert.ok(result.tracks.length>=30);
 const errors=result.tracks.map(track=>{const expected=projectDS(camera,apply(r,unprojectDS(camera,[track.from.x,track.from.y])));return Math.hypot(expected[0]-track.to.x,expected[1]-track.to.y);}).sort((a,b)=>a-b);
 assert.ok(errors[Math.floor(errors.length/2)]<1,'authored raster correspondence median<1px; no physical camera claim');assert.ok(result.tracks.every(v=>v.forwardBackwardErrorPx<=1));assert.equal(result.metricPose,null);assert.equal(result.walkingHeadingRad,null);
});
test('future rate values do not affect current real LK or consumed seed metadata',()=>{
 const a=new GyroSeededFeatureTracker(profile),b=new GyroSeededFeatureTracker(profile);a.accept(frame(0),motion(0));b.accept(frame(0),motion(0));
 const one=motion(1),two=structuredClone(one);two.samples.at(-1).gyro=[99,-99,30];assert.deepEqual(a.accept(frame(1),one),b.accept(frame(1),two));assert.deepEqual(a.lastGyroSeed,b.lastGyroSeed);
});
test('unknown/mismatched owner cannot seed or backfill a prior frame; rollback remains retired until explicit reset',()=>{
 const t=new GyroSeededFeatureTracker(profile);t.accept(frame(0),motion(0));const wrong=motion(1);wrong.scope.clockEpoch='other';t.accept(frame(1),wrong);assert.equal(t.lastGyroSeed.state,'unavailable');
 t.accept(frame(2),motion(2));assert.equal(t.lastGyroSeed.state,'unavailable');t.accept(frame(3),motion(3));assert.equal(t.lastGyroSeed.state,'available');
 const back=motion(4);back.currentNs=String(origin+100000000n);t.accept(frame(4),back);assert.equal(t.lastGyroSeed.state,'unavailable');t.accept(frame(5),motion(5));assert.equal(t.lastGyroSeed.state,'unavailable');t.reset();t.accept(frame(6),motion(6));t.accept(frame(7),motion(7));assert.equal(t.lastGyroSeed.state,'available');
});
test('blank/repeated/gap frames never become observations through a rotation guess',()=>{
 for(const kind of ['blank','repeated','gap']){const t=new GyroSeededFeatureTracker(profile),adapter=new FeatureObservationAdapter({streamId:kind});adapter.accept(t.accept(frame(0),motion(0)));let f=frame(kind==='gap'?20:1);if(kind==='blank')f.data.fill(0);if(kind==='repeated')f.data=translated();const result=t.accept(f,motion(kind==='gap'?20:1));assert.equal(result.state,'unknown');assert.equal(adapter.accept(result).observations.length,0);assert.equal(t.previous,null);assert.equal(result.metricPose,null);}
});
test('local licensed LK source differs solely by optional coarsest initial-flow branch',()=>{
 const vendor=fs.readFileSync(new URL('../visual-features/vendor/jsfeat-selected.cjs',import.meta.url),'utf8').replaceAll('\r\n','\n');const start=vendor.indexOf('        // short link to shar deriv',vendor.indexOf('var optical_flow_lk =')),end=vendor.indexOf('    })();',start),original=vendor.slice(start,end);
 const expected=original.replace('min_eigen_threshold) {','min_eigen_threshold, initial_xy = null) {').replace('                            next_x = prev_x;\n                            next_y = prev_y;','                            next_x = initial_xy === null ? prev_x : initial_xy[i]*lev_sc;\n                            next_y = initial_xy === null ? prev_y : initial_xy[j]*lev_sc;');
 const fork=fs.readFileSync(new URL('./seeded-lk.mjs',import.meta.url),'utf8');assert.equal(fork.slice(fork.indexOf('        // short link to shar deriv'),-2),expected);assert.ok(xy({tracks:[]}).length===0);
});
