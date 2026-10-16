// MIT. Actual native controls: old320 and prior240 affine parity plus native240/experimental480 repeats.
import fs from'node:fs';import crypto from'node:crypto';import path from'node:path';import assert from'node:assert/strict';import{spawnSync}from'node:child_process';
import {calibration}from'./profiles.mjs';import{calibration as rasterCalibration}from'../basalt-original-native-profile/profiles.mjs';import{openNativePeer}from'./native-peer.mjs';
const[binary,provided,config40,output,reference]=process.argv.slice(2),original=JSON.parse(fs.readFileSync(provided));
const scope={source_clock:'authored-native-control-ns',clock_epoch:'authored-epoch-1',frame_epoch:'authored-coordinate-frame-1'};
const header=i=>({source_ns:String(1000000000n+BigInt(i)*50000000n),source_camera_index:i});
function pixels(width,height,shift,empty=false){const data=Buffer.alloc(width*height);for(let y=0;y<height;y++)for(let x=0;x<width;x++){const seed=(Math.imul(Math.floor((x+320-shift)/5),73856093)^Math.imul(Math.floor(y/5),19349663))>>>0;data[y*width+x]=empty?0:seed%220+15;}return data;}
function encode(stamp,rows){const bytes=[],prefix=Buffer.alloc(16);prefix.writeBigInt64LE(BigInt(stamp));prefix.writeBigUInt64LE(BigInt(rows.length),8);bytes.push(prefix);for(const[id,a]of rows){const item=Buffer.alloc(32);item.writeBigUInt64LE(BigInt(id));for(let j=0;j<6;j++)item.writeFloatLE(a[j],8+j*4);bytes.push(item);}return Buffer.concat(bytes);}
const summary={status:'pending',successful_packets:0,negative_warmup_frames:0,terminal_negatives:0,profiles:{},backend_executed:false,native_qualified:false};
const save=()=>fs.writeFileSync(path.join(output,'native-check-summary.json'),JSON.stringify(summary,null,2)+'\n');save();
try{for(const[name,width,height,config,runs]of [['reference320',320,240,config40,1],['tracking240',240,240,config40,2],['exploratory480',480,480,config40,2]]){
 const file=path.join(output,name+'-authored-calibration.json');fs.writeFileSync(file,JSON.stringify(name==='reference320'?rasterCalibration(original,'reference320'):calibration(original,name)));const streams=[];summary.profiles[name]={};
 for(let run=0;run<runs;run++){
  const packets=[];
  for(const kind of ['nominal','empty','frozen']){
   const peer=await openNativePeer(binary,file,config,path.join(output,name+'-'+run+'-'+kind+'.log'),[width,height]);
   try{for(let i=0;i<16;i++){const r=await peer.accept(pixels(width,height,kind==='nominal'?i:0,kind==='empty'),header(i),scope);assert.equal(r.features.length,r.affines.length);if(kind==='empty')assert.equal(r.features.length,0);if(kind==='nominal'&&i===0){assert.ok(r.affines.length>0);assert.ok(r.affines.some(([id])=>id===0));summary.profiles[name].id_zero_preserved=true;}packets.push(encode(header(i).source_ns,r.affines));summary.successful_packets++;}assert.equal((await peer.finish()).frames,16);}catch(e){await peer.retire();throw e;}
  }
  const stream=Buffer.concat(packets);streams.push(stream);fs.writeFileSync(path.join(output,name+'-'+run+'-affines.bin'),stream);
 }
 summary.profiles[name].stream_sha256=streams.map(b=>crypto.createHash('sha256').update(b).digest('hex'));
 if(name==='reference320'){assert.deepEqual(streams[0],fs.readFileSync(reference));summary.profiles[name].original_full_affine_byte_parity_packets=48;}
 else{
  assert.deepEqual(streams[0],streams[1]);summary.profiles[name].deterministic_affine_packets=48;if(name==='tracking240'){assert.equal(summary.profiles[name].stream_sha256[0],'618bd50d9293d168ab062e980fd123a363d0fded94fdbc64f3f05f8750a10d67');summary.profiles[name].prior_native240_exact48=true;}
  for(const bad of ['rollback','scope-reset']){const p=await openNativePeer(binary,file,config,path.join(output,name+'-'+bad+'.log'),[width,height]);try{await p.accept(pixels(width,height,0),header(0),scope);summary.negative_warmup_frames++;await assert.rejects(()=>p.accept(pixels(width,height,1),bad==='rollback'?header(0):header(1),bad==='scope-reset'?{...scope,clock_epoch:'foreign'}:scope));summary.terminal_negatives++;}finally{assert.equal((await p.retire()).code,1);}}
 }
 save();
}
const bad=JSON.parse(fs.readFileSync(config40));bad.value0['config.optical_flow_detection_grid_size']=20;const badFile=path.join(output,'rejected-grid20.json');fs.writeFileSync(badFile,JSON.stringify(bad));const rejected=spawnSync(binary,[path.join(output,'tracking240-authored-calibration.json'),badFile],{timeout:5000,maxBuffer:65536,encoding:'utf8'});assert.equal(rejected.error,undefined);assert.equal(rejected.signal,null);assert.equal(rejected.status,1);assert.match(rejected.stderr,/original-frontend-configuration/);summary.undeclared_grid20_rejected=true;
summary.status='passed';assert.equal(summary.successful_packets,240);assert.equal(summary.negative_warmup_frames,4);assert.equal(summary.terminal_negatives,4);}finally{save();}
console.log(JSON.stringify(summary));
