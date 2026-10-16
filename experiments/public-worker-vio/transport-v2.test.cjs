// Authored UNRUN. No source rows/images/browser/WASM; explicit version compatibility controls.
const test=require('node:test'),assert=require('node:assert/strict');
const imu=require('../go-vio-runtime/contract.cjs'),bridge=require('../go-webview-vio-bridge/bridge.cjs');
const clock=t=>({id:'raw',epoch:'e',value:String(t),unit:'ns',semantics:'acquisition',mappedSessionMs:null,mappingErrorMs:null});
const receipt=()=>({...clock(0),value:0,unit:'ms',semantics:'receipt-only'});
function packet(version,n){return{kind:'go-vio-frame-imu-v'+version,sessionId:'s',epoch:'e',sequence:0,
 frame:{ordinal:0,readbackId:'d0',sourceFrameId:null,frameEpoch:'f',width:2,height:2,format:'gray8',base64:'AAECAw==',sourceClock:clock(9007199254740993n),receiptClock:receipt(),pixelTransform:null,calibration:null,captureQualification:'unknown'},
 imu:{kind:'vio-imu-input-v'+version,sessionId:'s',epoch:'e',sequence:0,records:Array.from({length:n},(_,i)=>({ordinal:i,signal:i%2?'gyroscope':'acceleration',sourceFrameId:null,sourceClock:clock(9007199254740993n+BigInt(Math.floor(i/2))*5000000n),receiptClock:receipt(),vector:[0,0,i%2?0:9.81],unit:i%2?'rad/s':'m/s2',gravityIncluded:i%2?null:true,nativeBuildId:null}))}}}
test('v1 retains16/32KiB; v2 explicitly64/128KiB; neither accepts other wire version',()=>{
 assert.equal(imu.LIMITS.records,16);assert.equal(imu.LIMITS.textChars,32768);assert.equal(imu.v2.LIMITS.records,64);assert.equal(imu.v2.LIMITS.textChars,131072);
 bridge.encode(packet(1,16));assert.throws(()=>bridge.encode(packet(1,17)));bridge.v2.encode(packet(2,64));assert.throws(()=>bridge.v2.encode(packet(2,65)));
 assert.throws(()=>bridge.decode(bridge.v2.encode(packet(2,20))));assert.throws(()=>bridge.v2.decode(bridge.encode(packet(1,16))));
});
test('20/40/64 signal records preserve exact raw64bit source scopes without truncation',()=>{
 for(const n of[20,40,64]){const p=packet(2,n);assert.deepEqual(bridge.v2.decode(bridge.v2.encode(p)),p);assert.equal(p.imu.records.length,n)}
});
test('64 records and maximum frame stay independently under finite packet cap',()=>{
 const p=packet(2,64);Object.assign(p.frame,{width:512,height:480,base64:'AAAA'.repeat(81920)});
 assert.ok(bridge.v2.encode(p).length<524288);assert.ok(imu.v2.encode(p.imu).length<131072);
});
test('v2 receipt does not release frame; actual subset and unknown partition remain separate',async()=>{
 let text,release;const b=bridge.v2;
 const sender=b.createSender({sessionId:'s',epoch:'e',postText:v=>text=v,nowMs:()=>1});
 const receiver=b.createReceiver({sessionId:'s',epoch:'e',nowReceiptClock:receipt,postReceipt:v=>sender.acknowledge(v),process:()=>new Promise(r=>release=r)});
 sender.send(packet(2,64));const work=receiver.receive(text);assert.throws(()=>sender.send(packet(2,64)),/backpressure/);
 release({frontendProcessed:true,consumedImuOrdinals:[0,1]});const c=sender.complete(await work);
 assert.equal(c.kind,'go-vio-bridge-completion-v2');assert.deepEqual(c.consumedImuOrdinals,[0,1]);assert.equal(c.consumptionUnknownOrdinals.length,62);assert.equal(c.metricPose,null);sender.close();receiver.close();
});
test('v2 keeps sparse/clock-reset/forged-calibration contract guards',()=>{
 for(const edit of[p=>p.imu.records=Array(20),p=>p.imu.records[0].sourceClock.value=9007199254740993,p=>p.frame.calibration={}]){const p=packet(2,20);edit(p);assert.throws(()=>bridge.v2.encode(p))}
});
