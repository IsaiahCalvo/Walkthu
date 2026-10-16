// MIT. Fixed48 native-reference packet comparison; actual new frontend module only.
import fs from'node:fs';import path from'node:path';import vm from'node:vm';import assert from'node:assert/strict';import crypto from'node:crypto';
import{BasaltFrontendClient}from'./client.mjs';import{calibration}from'../case.mjs';
const [moduleFile,folder,provided,config,reference]=process.argv.slice(2),here=path.dirname(new URL(import.meta.url).pathname),moduleBytes=fs.readFileSync(moduleFile),host=fs.readFileSync(path.join(here,'host.js'),'utf8');
const files={'calibration.json':JSON.stringify(calibration(JSON.parse(fs.readFileSync(provided)))),'config.json':fs.readFileSync(config,'utf8')};
const bounds={translationAbsolutePx:0.0001,linearAffineAbsolute:0.000001};
const expected=fs.readFileSync(reference),raw=fs.openSync(path.join(folder,'wasi-authored.jsonl'),'wx');let at=0,packets=0,zeroSeen=false,exact=true,maxTranslation=0,maxLinear=0;const records=[],phases=[];
const summary={status:'pending',passed:false,expectedParityPackets:48,successfulPackets:0,clientTerminalRejections:0,geometryInlierVerification:null,nativeQualified:false,GTRead:false,toleranceFrozenBeforeOutputs:bounds};
const save=()=>fs.writeFileSync(path.join(folder,'frontend-check-summary.json'),JSON.stringify(summary,null,2)+'\n');save();
function pixels(shift,empty=false){
 const result=Buffer.alloc(76800);
 for(let y=0;y<240;y++)for(let x=0;x<320;x++){
  const seed=(Math.imul(Math.floor((x+320-shift)/5),73856093)^Math.imul(Math.floor(y/5),19349663))>>>0;
  result[y*320+x]=empty?0:(seed%220)+15;
 }
 return result;
}
async function create(kind){globalThis.self=globalThis;globalThis.WalkthuBasaltFrontendClient=BasaltFrontendClient;vm.runInThisContext(host,{filename:'exact-derived-frontend-host.js'});const session=await globalThis.WalkthuBasaltFrontendHost.create({module:moduleBytes,files},stage=>{phases.push({kind,stage,monotonicMs:performance.now(),realm:'target-check-node'});fs.writeFileSync(path.join(folder,'target-init-phases.json'),JSON.stringify(phases,null,2)+'\n');});assert.equal(session.call({action:'create'}).status,'ready');return session;}
const frame=(i,stamp=1000000000n+BigInt(i)*50000000n)=>({action:'frame',source_ns:String(stamp),ordinal:i,width:320,height:240,bytes:76800,capture_id:'authored-'+i,source_clock:'authored-target-control-ns',clock_epoch:'authored1',frame_epoch:'authored-coordinate-frame'});
try{
 for(const kind of ['nominal','empty','frozen']){
  const session=await create(kind);
  try{
   for(let i=0;i<16;i++){
    const reply=session.call(frame(i),pixels(kind==='nominal'?i:0,kind==='empty'));
    // The generic host call below intentionally forwards pixels through the
    // frontend-specific client API (host derivation is mechanically pinned).
    assert.equal(reply.source_ns,frame(i).source_ns);const count=Number(expected.readBigUInt64LE(at+8));assert.equal(expected.readBigInt64LE(at),BigInt(reply.source_ns));assert.equal(reply.affines.length,count);at+=16;
    const prefix=Buffer.alloc(16);prefix.writeBigInt64LE(BigInt(reply.source_ns));prefix.writeBigUInt64LE(BigInt(count),8);records.push(prefix);
    for(const [id,affine]of reply.affines){assert.equal(BigInt(id),expected.readBigUInt64LE(at));at+=8;const item=Buffer.alloc(32);item.writeBigUInt64LE(BigInt(id));for(let j=0;j<6;j++){const original=expected.readFloatLE(at);at+=4;const diff=Math.abs(original-affine[j]);if(j<4){maxLinear=Math.max(maxLinear,diff);assert.ok(diff<=bounds.linearAffineAbsolute,'linear-affine-native-target-parity');}else{maxTranslation=Math.max(maxTranslation,diff);assert.ok(diff<=bounds.translationAbsolutePx,'translation-native-target-parity');}item.writeFloatLE(affine[j],8+j*4);}records.push(item);zeroSeen ||= id===0;}
    if(kind==='empty')assert.equal(count,0);fs.writeSync(raw,JSON.stringify({kind,index:i,...reply})+'\n');packets++;summary.successfulPackets=packets;save();
   }
   assert.equal(session.call({action:'finish'}).frames,16);
  }finally{session.dispose();assert.equal(session.snapshot().state,'disposed');}
 }
 assert.equal(at,expected.length);const actual=Buffer.concat(records);fs.writeFileSync(path.join(folder,'wasi-native-reference.bin'),actual);exact=actual.equals(expected);assert.equal(packets,48);assert.equal(zeroSeen,true);
 const high=await create('int64-boundaries');
 try{const first=high.call(frame(0,9223372036854775806n),pixels(0));assert.equal(first.source_ns,'9223372036854775806');assert.equal(high.call(frame(1,9223372036854775807n),pixels(1)).source_ns,'9223372036854775807');assert.throws(()=>high.call(frame(2,9223372036854775805n),pixels(2)),/source-clock-order/);assert.equal(high.snapshot().state,'poisoned');summary.clientTerminalRejections++;}finally{high.dispose();}
 const scope=await create('scope-change');try{scope.call(frame(0),pixels(0));assert.throws(()=>scope.call({...frame(1),clock_epoch:'changed'},pixels(1)),/scope-reset/);assert.equal(scope.snapshot().state,'poisoned');summary.clientTerminalRejections++;}finally{scope.dispose();}
 summary.status='passed';summary.passed=true;Object.assign(summary,{nativeReferenceBytes:expected.length,fullOrderedIdsAndCountsExact:true,sourceNsExact:true,zeroIdPreserved:true,all48FloatBytesExact:exact,maximumTranslationErrorPx:maxTranslation,maximumLinearAffineError:maxLinear,referenceSha256:crypto.createHash('sha256').update(expected).digest('hex'),realHighNsPackets:2,negativeScopeSeedPackets:1});
}catch(error){summary.status='failed';summary.error=String(error.message).slice(0,256);throw error;}finally{fs.closeSync(raw);save();}
console.log(JSON.stringify(summary));
