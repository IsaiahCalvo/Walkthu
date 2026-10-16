// Original MIT. Authored transport-port control only; no estimator, Worker or camera.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createOriginalFlowBridgeBinding,createNativeFlowBridgeFactory} from '/workspace/scratch/indoor-go-webview-vio-bridge/experiments/basalt-frontend-pipeline/native-worker-host/bridge-factory.mjs';
import {installOriginalFlowWebViewHost} from '/workspace/scratch/indoor-go-webview-vio-bridge/experiments/basalt-frontend-pipeline/native-worker-host/webview-host.mjs';
const dir='/workspace/scratch/indoor-go-webview-vio-bridge/experiments/basalt-frontend-pipeline/native-worker-host/';
const hash=path=>createHash('sha256').update(readFileSync(dir+path)).digest('hex');
const before=Object.fromEntries(['bridge-factory.mjs','webview-host.mjs','telemetry.mjs'].map(p=>[p,hash(p)]));
const handlers=new Map(),documents=new Map();let binding,progress=0,processes=0,disposed=0,lastState;
const host={location:{origin:'http://127.0.0.1:1234'},Worker:class{},WebAssembly:{compile(){},Exception:class{}},crypto:{subtle:{digest(){}}},fetch(){},BigInt,performance,ReactNativeWebView:{postMessage:text=>binding.receive(text)},addEventListener:(k,v)=>handlers.set(k,v),removeEventListener:k=>handlers.delete(k),document:{addEventListener:(k,v)=>documents.set(k,v),removeEventListener:k=>documents.delete(k)}};
const page=installOriginalFlowWebViewHost(host,{factoryFactory:()=>({create:async()=>({process:async packet=>{processes++;return {sequence:packet.sequence};},dispose:async()=>{disposed++;return {disposed:true,workerTerminationRequested:true};}})})});
binding=createOriginalFlowBridgeBinding({context:'authored-progress-lifetime',onProgress:()=>progress++,onState:s=>lastState=s});
await binding.attach(text=>{void handlers.get('message')?.({data:text});});
const port=await createNativeFlowBridgeFactory(binding).create({});
let completed=0,failure=null;
try{for(let sequence=0;sequence<130;sequence++){await port.process({sequence});completed++;}}
catch(error){failure=error.message;}
const retirement=await page.retire();
const unchanged=Object.entries(before).every(([p,d])=>hash(p)===d);
assert(unchanged);assert.equal(completed,101);assert.equal(progress,512);assert.equal(binding.snapshot().closed,true);assert.match(failure,/progress-context-or-cap/);
console.log(JSON.stringify({control:'valid-sequential-progress-lifetime',intendedFrames:130,completed,actualInjectedProcessCalls:processes,observedProgress:progress,failure,lastState,disposals:disposed,retirement,sourceSha256:before,inputsUnchanged:unchanged,scope:'Actual exported string bridge and WebView receive/retirement; explicitly injected session; no estimator/Worker/native camera/runtime proof'},null,2));
