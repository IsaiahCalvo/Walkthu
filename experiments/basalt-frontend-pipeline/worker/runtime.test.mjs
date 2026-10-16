// MIT. Authored transport/lifetime controls, not numerical frontend proof.
import test from'node:test';import assert from'node:assert/strict';import crypto from'node:crypto';
import{installFlowWorker}from'./runtime.mjs';
const bytes=new Uint8Array([0,97,115,109]);const sha=crypto.createHash('sha256').update(bytes).digest('hex');
function setup(options={}){
 const sent=[],scope={location:{origin:'http://127.0.0.1:1234'},postMessage:v=>sent.push(v)};
 const calls=[];const pipeline={process:async(h,p)=>{calls.push([h,p.byteLength]);return{processed:true};},dispose:()=>({disposed:true})};
 const fetcher=async()=>new Response(bytes,{status:200,headers:{'content-type':'application/wasm','content-length':String(bytes.length)}});
 const owner=installFlowWorker(scope,{artifacts:{frontend:{bytes:4,sha256:sha},backend:{bytes:4,sha256:sha}},files:{},ports:{},fetcher,createPipeline:async()=>pipeline,...options});
 return{sent,scope,owner,calls,send:async(id,action,more={})=>scope.onmessage({data:{id,action,...more}})};
}
test('real bounded fetch and one-frame result/trace transport',async()=>{const x=setup();await x.send(1,'init');assert.equal(x.sent[0].result.ready,true);await x.send(2,'frame',{header:{source_ns:'100'},pixels:new ArrayBuffer(76800)});assert.equal(x.calls.length,1);assert.equal(x.sent[1].trace.at(-1).stage,'rpc-end');assert.ok(x.sent[1].trace.every(v=>Number.isFinite(v.monotonicMs)));});
test('frame before init is terminal',async()=>{const x=setup();await x.send(1,'frame',{pixels:new ArrayBuffer(76800),header:{}});assert.equal(x.sent[0].status,'error');assert.equal(x.owner.snapshot().retired,true);assert.equal(x.calls.length,0);});
test('dispose witnesses retirement and rejects later input',async()=>{const x=setup();await x.send(1,'init');await x.send(2,'dispose');assert.equal(x.sent[1].result.disposed,true);await x.send(3,'frame');assert.equal(x.sent[2].status,'error');assert.equal(x.calls.length,0);});
test('oversize pixel or header never reaches pipeline',async()=>{for(const more of [{header:{},pixels:new ArrayBuffer(76801)},{header:{padding:'a'.repeat(17000)},pixels:new ArrayBuffer(76800)}]){const x=setup();await x.send(1,'init');await x.send(2,'frame',more);assert.equal(x.sent[1].status,'error');assert.equal(x.calls.length,0);}});
test('one-flight violation terminally retires pending init',async()=>{let release;const x=setup({createPipeline:()=>new Promise(r=>{release=r;})});const pending=x.send(1,'init');while(!release)await new Promise(r=>setImmediate(r));await x.send(2,'init');release({dispose:()=>({disposed:true})});await pending;assert.equal(x.owner.snapshot().retired,true);assert.ok(x.sent.every(v=>v.status==='error'));});
test('source hash mismatch fails before pipeline creation',async()=>{let created=false;const x=setup({fetcher:async()=>new Response(new Uint8Array([1,2,3,4]),{status:200,headers:{'content-type':'application/wasm','content-length':'4'}}),createPipeline:async()=>{created=true;}});await x.send(1,'init');assert.equal(created,false);assert.equal(x.sent[0].status,'error');});
test('trace overflow retires without a successful incomplete journal',async()=>{const x=setup({createPipeline:async(p,ports,a,trace)=>{for(let i=0;i<260;i++)trace('authored');return{dispose:()=>({disposed:true})};}});await x.send(1,'init');assert.equal(x.sent[0].status,'error');assert.ok(x.sent[0].traceDropped>0);assert.equal(x.sent[0].trace.length,256);});
