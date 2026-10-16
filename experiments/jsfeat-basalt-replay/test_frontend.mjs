import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {frame,run} from './frontend.mjs';
function texture(dx=0){const a=new Uint8Array(19200);for(let y=0;y<120;y++)for(let x=0;x<160;x++)a[y*160+x]=((Math.floor((x-dx)/5)*73856093^Math.floor(y/5)*19349663)>>>0)%220+15;return a;}
test('source ns retain precision; envelopes explicitly synthetic without native IDs',()=>{
 const x=frame(texture(),'1500000000125000001','1500000000000000001',1);
 assert.equal(x.receiptClock.value,126);assert.match(x.receiptClock.semantics,/synthetic.*not-acquisition/);assert.equal(x.nativeFrameId,null);assert.equal(x.captureClock,null);
});
test('actual unchanged tracker and identity adapter emit current IDs, repeated/empty controls abstain',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jsfeat-authored-'));
 try{const rows=[0,1,2].map(i=>({source_ns:String(1500000000000000001n+125000000n*BigInt(i)),source_camera_index:i,file:`${i}.png`}));
 fs.writeFileSync(`${dir}/camera.jsonl`,rows.map(JSON.stringify).join('\n')+'\n');fs.writeFileSync(`${dir}/images.gray8`,Buffer.concat([0,2,4].map(x=>Buffer.from(texture(x)))));
 const nominal=run(dir,'nominal',`${dir}/nominal.jsonl`),empty=run(dir,'empty',`${dir}/empty.jsonl`),frozen=run(dir,'frozen',`${dir}/frozen.jsonl`);
 assert.ok(nominal.observed_packets>0);assert.ok(nominal.max_current_ids<=80);assert.equal(empty.observed_packets,0);assert.equal(frozen.observed_packets,0);
 const packets=fs.readFileSync(`${dir}/nominal.jsonl`,'utf8').trim().split('\n').map(JSON.parse);
 assert.equal(packets[0].observations.length,0);const a=new Set(packets[1].observations.map(p=>p[0]));assert.ok(packets[2].observations.some(p=>a.has(p[0])));assert.equal(packets[0].source_ns,rows[0].source_ns);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
