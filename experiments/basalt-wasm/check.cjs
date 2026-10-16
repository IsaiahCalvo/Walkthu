/* Actual original Basalt component WASM execution on authored values, not VIO/device evidence. */
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const external=process.argv[2];if(!external)throw Error('Supply external build prefix');
const wasmBytes=fs.readFileSync(external+'/component.wasm');if(wasmBytes.length>16*1024*1024)throw Error('WASM artifact cap');
const native=JSON.parse(fs.readFileSync(external+'/native-results.json','utf8'));
async function exercise(exports){
 const memory=exports.memory;const base=exports.bp_scratch();const encoder=new TextEncoder(),decoder=new TextDecoder();
 const put=(text,offset)=>{const bytes=encoder.encode(text);if(bytes.length>=64)throw Error('Authored string budget');const a=new Uint8Array(memory.buffer,base+offset,64);a.fill(0);a.set(bytes);return base+offset};
 const text=ptr=>{if(!ptr)return null;const bytes=new Uint8Array(memory.buffer,ptr,32);let n=0;while(n<32&&bytes[n])n++;return decoder.decode(bytes.subarray(0,n))};
 const reset=value=>exports.bp_reset(put(value,0));
 const accept=(time,ax=0,gx=0,frame='authored-body',epoch='authored-nanoseconds')=>exports.bp_accept(put(time,0),ax,0,9.81,gx,0,0,put(frame,64),put(epoch,128));
 let assertions=0,maxAnalyticError=0,maxNativeDifference=0;const check=ok=>{assertions++;if(!ok)throw Error('Authored WASM check '+assertions+' failed')};const motions=[];
 for(let which=0;which<2;which++){
  check(reset('1234567890123456789')===0);check(Number.isNaN(exports.bp_value(0)));
  for(let i=1;i<=200;i++)check(accept(String(1234567890123456789n+BigInt(i)*5000000n),which*2)===0);
  check(Number.isNaN(exports.bp_value(0)));check(exports.bp_predict()===0);const values=Array.from({length:6},(_,i)=>exports.bp_value(i));
  check(text(exports.bp_watermark_decimal())==='1234567891123456789');
  values.forEach((value,j)=>{const expected=j===0?which:j===3?which*2:0;maxAnalyticError=Math.max(maxAnalyticError,Math.abs(value-expected));maxNativeDifference=Math.max(maxNativeDifference,Math.abs(value-native.motion_cases[which].values[j]));check(Number.isFinite(value)&&Math.abs(value-expected)<1e-9&&Math.abs(value-native.motion_cases[which].values[j])<1e-9)});
  motions.push({xAcceleration:which*2,passed:true,exactWatermarkRoundtrip:true});
 }
 let guardCases=0;
 for(const bad of ['5000000','4000000','200000000','-1','01','1.5','9223372036854775808','','12345678901234567890']){
  check(reset('0')===0);check(accept('5000000')===0);check(accept(bad)===(guardCases<3?2:1));check(exports.bp_predict()!==0);check(exports.bp_watermark_decimal()===0);check(Number.isNaN(exports.bp_value(0)));check(accept('10000000')===6);guardCases++;
 }
 for(let which=0;which<4;which++){
  check(reset('0')===0);check(accept('5000000',which===0?NaN:0,which===1?Infinity:0,which===2?'wrong':'authored-body',which===3?'wrong':'authored-nanoseconds')===(which<2?4:3));check(exports.bp_predict()!==0);check(exports.bp_watermark_decimal()===0);check(Number.isNaN(exports.bp_value(0)));guardCases++;
 }
 check(JSON.stringify(native.guard_codes)===JSON.stringify([2,2,2,1,1,1,1,1,1,4,4,3,3]));
 return {assertions,guardCases,motions,maxAnalyticError,maxNativeDifference,fullVio:false,physicalPhoneMetricQualification:false};
}
(async()=>{
 const {WASI}=require('node:wasi');const wasi=new WASI({version:'preview1',args:[],env:{},preopens:{}});const module=await WebAssembly.compile(wasmBytes),imports=WebAssembly.Module.imports(module);
 const instance=await WebAssembly.instantiate(module,{wasi_snapshot_preview1:wasi.wasiImport});wasi.initialize(instance);
 const node=await exercise(instance.exports);
 const {chromium}=require('/workspace/Survey/node_modules/playwright');let browser;const before=performance.now();let browserResult;
 try{
  browser=await chromium.launch({headless:true});const context=await browser.newContext({offline:true,serviceWorkers:'block'});const page=await context.newPage();await page.setContent('<!doctype html><title>Authored Basalt component WASM</title>');
  browserResult=await page.evaluate(async({bytes,exerciseSource,nativeReference})=>{
   let memory;const calls={};const unsupported=[];
   const write=(address,value)=>new DataView(memory.buffer).setUint32(address,value,true);
   const implementations={args_sizes_get:(a,b)=>{write(a,0);write(b,0);return 0},args_get:()=>0,environ_sizes_get:(a,b)=>{write(a,0);write(b,0);return 0},environ_get:()=>0,
    fd_write:(fd,iovs,count,written)=>{if(fd!==1&&fd!==2)return 8;let total=0;const view=new DataView(memory.buffer);for(let i=0;i<count;i++)total+=view.getUint32(iovs+i*8+4,true);write(written,total);return 0},
    fd_close:fd=>fd===1||fd===2?0:8,fd_seek:()=>29,proc_exit:code=>{throw Error('Unexpected WASI process exit:'+code)}};
   const host=new Proxy({}, {get:(_target,name)=>(...args)=>{calls[name]=(calls[name]||0)+1;if(!implementations[name]){unsupported.push(String(name));throw Error('Unsupported WASI host call:'+String(name))}return implementations[name](...args)}});
   const {instance}=await WebAssembly.instantiate(new Uint8Array(bytes),{wasi_snapshot_preview1:host});memory=instance.exports.memory;instance.exports._initialize();
   const native=nativeReference;const run=new Function('native','return ('+exerciseSource+')')(native);const result=await run(instance.exports);
   return {result,hostCalls:calls,unsupportedHostCalls:unsupported,wasmMemoryBytes:memory.buffer.byteLength,hardware:'cloud-browser-only',crossOriginIsolated,sharedArrayBuffer:typeof SharedArrayBuffer};
  },{bytes:Array.from(wasmBytes),exerciseSource:exercise.toString(),nativeReference:native});
 }finally{if(browser)await browser.close()}
 const result={evidence:'actual compiled unchanged Basalt preintegration; authored input only; Node WASI and offline cloud Chromium, no Go/camera/full VIO',node,browser:browserResult,browserDurationMs:performance.now()-before,imports,wasmBytes:wasmBytes.length,wasmSha256:crypto.createHash('sha256').update(wasmBytes).digest('hex')};fs.writeFileSync(external+'/execution.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
})().catch(e=>{fs.writeFileSync(external+'/execution-failure.json',JSON.stringify({state:'failed',evidence:'authored component only',error:String(e)},null,2)+'\n');console.error(e);process.exitCode=1});
