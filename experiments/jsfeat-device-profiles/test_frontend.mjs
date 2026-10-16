import test from 'node:test';import assert from 'node:assert/strict';import {Readable} from 'node:stream';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';
import {frame,consume,Reader,run,appendPacket} from './frontend.mjs';import {VisualFeatureTracker} from '../visual-features/tracker.js';import {FeatureObservationAdapter} from '../visual-features/feature-observations.js';
function texture(width,height,dx=0){const a=new Uint8Array(width*height);for(let y=0;y<height;y++)for(let x=0;x<width;x++)a[y*width+x]=((Math.floor((x-dx)/5)*73856093^Math.floor(y/5)*19349663)>>>0)%220+15;return a;}
test('actual canonical frontend/identities work at all three declared dimensions',()=>{
 for(const [width,height] of [[160,120],[320,240],[512,384]]){
  const tracker=new VisualFeatureTracker(),adapter=new FeatureObservationAdapter({streamId:`authored-${width}`}),origin='1500000000000000001';let previous;
  for(let i=0;i<3;i++){
   const header={width,height,source_ns:String(BigInt(origin)+BigInt(i)*50000000n)};const {result,packet}=consume(tracker,adapter,texture(width,height,i*2),header,origin,i);
   assert.equal(result.nativeFrameIdentity,'unknown');assert.equal(result.metricPose,null);
   if(i){assert.equal(packet.state,'observed');assert.ok(packet.observations.length<=80);if(previous){const ids=new Set(previous.map(p=>p.featureId));assert.ok(packet.observations.some(p=>ids.has(p.featureId)));}previous=packet.observations;}
  }
 }
});
test('authored512x512 is explicitly rejected by unchanged canonical height limit',()=>{
 const tracker=new VisualFeatureTracker(),adapter=new FeatureObservationAdapter({streamId:'authored-invalid-512'});const {result,packet}=consume(tracker,adapter,new Uint8Array(512*512),{width:512,height:512,source_ns:'1500000000000000001'},'1500000000000000001',0);assert.equal(result.reason,'invalid-image-dimensions-or-format');assert.equal(result.state,'unknown');assert.equal(packet.observations.length,0);assert.equal(packet.provenance,null);
});
test('raw source ns stays exact while receipt/presentation are synthetic elapsedms',()=>{const f=frame(texture(160,120),'1500000000050000001','1500000000000000001',1,160,120);assert.equal(f.receiptClock.value,51);assert.match(f.presentationClock.semantics,/synthetic.*not-acquisition/);assert.equal(f.nativeFrameId,null);assert.equal(f.captureClock,null);});
test('bounded framed reader handles split reads and rejects truncation/oversized requests',async()=>{const r=new Reader(Readable.from([Buffer.from([1]),Buffer.from([2,3,4])]));assert.deepEqual([...await r.exact(3)],[1,2,3]);assert.deepEqual([...await r.exact(1)],[4]);await assert.rejects(()=>r.exact(1),/Truncated/);await assert.rejects(()=>r.exact(512*512+1),/cap/);});

test('actual framed producer→canonical frontend ACK pipeline stays bounded and frozen pixels abstain',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'jsfeat-profile-authored-')),python='/workspace/scratch/rgbd-odometry-venv/bin/python';
 try{
  const script='import sys,cv2,numpy as np\nfrom pathlib import Path\nr=Path(sys.argv[1]);p=r/"mav0/cam0/data";p.mkdir(parents=True)\ny,x=np.indices((512,512));v=(((x//5)*73856093^(y//5)*19349663)%220+15).astype(np.uint16)*256;cv2.imwrite(str(p/"a.png"),v)\n(r/"mav0/cam0/data.csv").write_text("".join(str(1500000000000000001+i*50000000)+",a.png\\n" for i in range(121)))';
  const prepared=spawnSync(python,['-c',script,root],{encoding:'utf8'});assert.equal(prepared.status,0,prepared.stderr);
  const summary=await run(python,root,320,240,'frozen',`${root}/features.jsonl`,`${root}/producer.log`);assert.equal(summary.software_ingestion_acks,121);assert.equal(summary.observed_packets,0);assert.equal(summary.repeated_transformed_frames,120);assert.ok(summary.maximum_ipc_buffer_bytes<=512*512+65536);assert.equal(summary.backend_consumption_claimed,false);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('partial feature append cannot authorize the next decode ACK',()=>{assert.throws(()=>appendPacket(0,{authored:true},()=>1),/ACK forbidden/);});
