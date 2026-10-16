// MIT. Fixed authored real-driver controls; no public images, IMU or backend.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { openNativePeer } from './native-peer.mjs';
import { calibration } from './case.mjs';
const [binary, provided, config, output, reference] = process.argv.slice(2);
const calibrated=path.join(output,'authored-calibration.json');
fs.writeFileSync(calibrated,JSON.stringify(calibration(JSON.parse(fs.readFileSync(provided)))));
const raw=fs.openSync(path.join(output,'native-authored.jsonl'),'wx');
const scope={source_clock:'authored-native-control-ns',clock_epoch:'authored-epoch-1',frame_epoch:'authored-coordinate-frame-1'};
const header=i=>({source_ns:String(1000000000n+BigInt(i)*50000000n),source_camera_index:i});
function pixels(shift,empty=false){
 const result=Buffer.alloc(76800);
 for(let y=0;y<240;y++)for(let x=0;x<320;x++){
  const seed=(Math.imul(Math.floor((x+320-shift)/5),73856093)^Math.imul(Math.floor(y/5),19349663))>>>0;
  result[y*320+x]=empty?0:(seed%220)+15;
 }
 return result;
}
let packets=0,zeroSeen=false;const binaryRecords=[];
try{
 for(const kind of ['nominal','empty','frozen']){
  const peer=await openNativePeer(binary,calibrated,config,path.join(output,'authored-'+kind+'.log'));
  try{
   for(let i=0;i<16;i++){
    const reply=await peer.accept(pixels(kind==='nominal'?i:0,kind==='empty'),header(i),scope);
    if(kind==='empty')assert.equal(reply.features.length,0);
    if(kind==='nominal'&&i===0){assert.ok(reply.features.some(v=>v[0]===0));zeroSeen=true;}
    assert.equal(reply.features.length,reply.affines.length);
    fs.writeSync(raw,JSON.stringify({kind,ordinal:i,...reply})+'\n');packets++;
    const prefix=Buffer.alloc(16);prefix.writeBigInt64LE(BigInt(header(i).source_ns));prefix.writeBigUInt64LE(BigInt(reply.affines.length),8);binaryRecords.push(prefix);
    for(const [id,affine] of reply.affines){const item=Buffer.alloc(32);item.writeBigUInt64LE(BigInt(id));for(let j=0;j<6;j++)item.writeFloatLE(affine[j],8+j*4);binaryRecords.push(item);}
   }
   const end=await peer.finish();assert.equal(end.frames,16);assert.equal(end.exitCode,0);
  }catch(error){await peer.retire();throw error;}
 }
 const actual=Buffer.concat(binaryRecords),expected=fs.readFileSync(reference);fs.writeFileSync(path.join(output,'native-authored-parity.bin'),actual);assert.deepEqual(actual,expected);
 for(const bad of ['rollback','scope-reset']){
  const peer=await openNativePeer(binary,calibrated,config,path.join(output,'authored-'+bad+'.log'));
  try{
   const first=await peer.accept(pixels(0),header(0),scope);fs.writeSync(raw,JSON.stringify({kind:bad,ordinal:0,...first})+'\n');packets++;
   await assert.rejects(()=>peer.accept(pixels(1),bad==='rollback'?header(0):header(1),bad==='scope-reset'?{...scope,clock_epoch:'different'}:scope));
  }finally{const end=await peer.retire();assert.equal(end.code,1);}
 }
 assert.equal(packets,50);assert.equal(zeroSeen,true);
 console.log(JSON.stringify({status:'passed',successful_authored_packets:50,full_ordered_affine_parity_packets:48,expected_terminal_rejections:2,zeroIdPreserved:true,fullAffineRowsRetainedExternal:true,public_sensor_rows:false,backend_executed:false,native_qualified_positions:0}));
}finally{fs.closeSync(raw);}
