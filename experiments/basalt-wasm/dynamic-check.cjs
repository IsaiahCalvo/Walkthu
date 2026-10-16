/* Original authored nonzero-gyro checks, actual upstream WASM, no device claim. */
'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const root=process.argv[2];if(!root)throw Error('External run directory required');
const bytes=fs.readFileSync(root+'/dynamic.wasm');if(bytes.length>16*1024*1024)throw Error('Artifact cap');
const native=JSON.parse(fs.readFileSync(root+'/dynamic-native-results.json','utf8'));
async function exercise(exports,native){
 let assertions=0,maxParityError=0,maxPvAnalyticError=0,maxRotationError=0,maxOrthogonalityError=0,maxDeterminantError=0;
 const check=(ok)=>{assertions++;if(!ok)throw Error('Dynamic WASM assertion '+assertions+' failed')};
 const memory=exports.memory,base=exports.bp_scratch(),encoder=new TextEncoder();
 const put=(text,offset)=>{const b=encoder.encode(text);if(b.length>=64)throw Error('String cap');const view=new Uint8Array(memory.buffer,base+offset,64);view.fill(0);view.set(b);return base+offset};
 const string=ptr=>{if(!ptr)return null;const b=new Uint8Array(memory.buffer,ptr,32);return new TextDecoder().decode(b.subarray(0,b.indexOf(0)))};
 const w=Math.PI/2,matrices=[[0,-1,0,1,0,0,0,0,1],[0,1,0,-1,0,0,0,0,1],[1,0,0,0,0,-1,0,1,0],[0,0,1,1,0,0,0,1,0],[0,-1,0,1,0,0,0,0,1]];
 for(let which=0;which<5;which++){
  check(exports.bp_reset(put('1234567890123456789',0))===0);check(Number.isNaN(exports.bp_rotation_value(0)));
  for(let i=1;i<=200;i++){
   const gx=which===2?w:which===3&&i<=100?Math.PI:0,gy=which===3&&i>100?Math.PI:0,gz=which===0||which===4?w:which===1?-w:0;
   check(exports.bp_accept(put(String(1234567890123456789n+BigInt(i)*5000000n),0),which===4?2:0,0,which===2||which===3?0:9.81,gx,gy,gz,put('authored-body',64),put('authored-nanoseconds',128))===0);
  }
  check(Number.isNaN(exports.bp_rotation_value(0)));check(exports.bp_dynamic_predict()===0);
  check(string(exports.bp_watermark_decimal())==='1234567891123456789');
  const pv=[which===4?2/(w*w):0,which===4?2*(1/w-1/(w*w)):0,which===2||which===3?-4.905:0,which===4?2/w:0,which===4?2/w:0,which===2||which===3?-9.81:0];
  const values=Array.from({length:15},(_,i)=>i<6?exports.bp_value(i):exports.bp_rotation_value(i-6));
  values.forEach((value,i)=>{const error=Math.abs(value-(i<6?pv[i]:matrices[which][i-6])),parity=Math.abs(value-native.cases[which].values[i]);check(Number.isFinite(value)&&error<(i<6?(which===4?2e-5:1e-9):1e-10)&&parity<1e-10);maxParityError=Math.max(maxParityError,parity);if(i<6)maxPvAnalyticError=Math.max(maxPvAnalyticError,error);else maxRotationError=Math.max(maxRotationError,error)});
  const R=values.slice(6);
  for(let a=0;a<3;a++)for(let b=0;b<3;b++){let dot=0;for(let k=0;k<3;k++)dot+=R[k*3+a]*R[k*3+b];const error=Math.abs(dot-(a===b?1:0));maxOrthogonalityError=Math.max(maxOrthogonalityError,error);check(error<1e-10)}
  const det=R[0]*(R[4]*R[8]-R[5]*R[7])-R[1]*(R[3]*R[8]-R[5]*R[6])+R[2]*(R[3]*R[7]-R[4]*R[6]);maxDeterminantError=Math.max(maxDeterminantError,Math.abs(det-1));check(Math.abs(det-1)<1e-10);
  check(Number.isNaN(exports.bp_rotation_value(-1)));check(Number.isNaN(exports.bp_rotation_value(9)));
  check(exports.bp_accept(put('1234567891128456789',0),0,0,9.81,0,0,0,put('authored-body',64),put('authored-nanoseconds',128))===0);check(Number.isNaN(exports.bp_rotation_value(0)));
  check(exports.bp_accept(put('1234567891128456789',0),0,0,9.81,0,0,0,put('authored-body',64),put('authored-nanoseconds',128))===2);check(Number.isNaN(exports.bp_rotation_value(0)));check(exports.bp_dynamic_predict()===6);
 }
 return {assertions,cases:5,maxParityError,maxPvAnalyticError,maxRotationError,maxOrthogonalityError,maxDeterminantError,qualification:'authored angular component only; no carry, physical camera/IMU, Go or VIO'};
}
(async()=>{
 const {WASI}=require('node:wasi'),wasi=new WASI({version:'preview1',args:[],env:{},preopens:{}});
 const module=await WebAssembly.compile(bytes),instance=await WebAssembly.instantiate(module,{wasi_snapshot_preview1:wasi.wasiImport});wasi.initialize(instance);const node=await exercise(instance.exports,native);
 const {chromium}=require('/workspace/Survey/node_modules/playwright');const before=performance.now();let browser,result;
 try{
  browser=await chromium.launch({headless:true});const context=await browser.newContext({offline:true,serviceWorkers:'block'}),page=await context.newPage();await page.setContent('<!doctype html><title>Authored angular Basalt component</title>');
  result=await page.evaluate(async({base64,source,native})=>{
   let calls=0;const host=new Proxy({},{get:()=>()=>{calls++;throw Error('Unexpected WASI host call')}});
   const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));const {instance}=await WebAssembly.instantiate(bytes,{wasi_snapshot_preview1:host});instance.exports._initialize();
   const run=new Function('return ('+source+')')();return {result:await run(instance.exports,native),hostCalls:calls,memoryBytes:instance.exports.memory.buffer.byteLength,crossOriginIsolated,sharedArrayBuffer:typeof SharedArrayBuffer};
  },{base64:bytes.toString('base64'),source:exercise.toString(),native});
 }finally{if(browser)await browser.close()}
 const out={scope:'actual upstream angular preintegration WASM, authored only',node,browser:result,browserDurationMs:performance.now()-before,wasmBytes:bytes.length,wasmSha256:crypto.createHash('sha256').update(bytes).digest('hex')};
 fs.writeFileSync(root+'/dynamic-execution.json',JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify(out));
})().catch(error=>{console.error(error);process.exitCode=1});
