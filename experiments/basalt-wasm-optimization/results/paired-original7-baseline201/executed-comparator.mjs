// SPDX-License-Identifier: MIT
// Actual paired ABI replay only. No estimator, pose or gate is implemented here.
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const HASH=b=>crypto.createHash('sha256').update(b).digest('hex');
const OMIT=new Set(['emission_steady_ns','receipt_steady_ns','emissionSteadyNs','receiptSteadyNs']);
const ACTIONS=new Set(['create','imu','camera','pump','finish','destroy']);
const MAX_NS=9223372036854775807n;
function bounded(path,max) {
  const fd=fs.openSync(path,'r');
  try {
    const stat=fs.fstatSync(fd);if(!stat.isFile()||stat.size>max)throw Error('bounded-file');
    const data=Buffer.alloc(stat.size);let offset=0;
    while(offset<data.length){const count=fs.readSync(fd,data,offset,data.length-offset,offset);if(count===0)throw Error('truncated-file');offset+=count;}
    if(fs.readSync(fd,Buffer.alloc(1),0,1,offset)!==0)throw Error('growing-file');return data;
  }finally{fs.closeSync(fd);}
}
function readPinned(item,max) {
  if(!item||typeof item.path!=='string'||!/^[a-f0-9]{64}$/.test(item.sha256))throw Error('input-identity');
  const bytes=bounded(item.path,max);if(HASH(bytes)!==item.sha256)throw Error('changed-input');return bytes;
}
function atomic(path,value){const tmp=path+'.pending';fs.writeFileSync(tmp,JSON.stringify(value,null,2)+'\n');fs.renameSync(tmp,path);}
export function difference(a,b,path='') {
  if(typeof a==='number'&&typeof b==='number') {
    if(!Number.isFinite(a)||!Number.isFinite(b))return {path,reason:'nonfinite'};
    let abs=0,rel=0;
    if(/^\/diagnostic_output\/position\/[0-2]$/.test(path)){abs=1e-8;rel=1e-8;}
    if(/^\/diagnostic_output\/quaternion_wxyz\/[0-3]$/.test(path)){abs=1e-10;rel=1e-8;}
    if(/^\/diagnostic_output\/source_support_observer\/linearizations\/\d+\/linearization_error$/.test(path)){abs=1e-8;rel=1e-7;}
    return Math.abs(a-b)<=abs+rel*Math.max(Math.abs(a),Math.abs(b))?null:{path,reason:abs?'float-tolerance':'exact-number'};
  }
  if(a===null||b===null||typeof a!=='object'||typeof b!=='object')return Object.is(a,b)?null:{path,reason:'exact-value-or-type'};
  if(Array.isArray(a)!==Array.isArray(b))return{path,reason:'array-kind'};
  if(Array.isArray(a)) {
    if(a.length!==b.length)return{path,reason:'array-length'};
    for(let i=0;i<a.length;i++){const d=difference(a[i],b[i],path+'/'+i);if(d)return d;}return null;
  }
  const ak=Object.keys(a).filter(k=>!OMIT.has(k)).sort(),bk=Object.keys(b).filter(k=>!OMIT.has(k)).sort();
  if(JSON.stringify(ak)!==JSON.stringify(bk))return{path,reason:'exact-object-keys'};
  for(const k of ak){const d=difference(a[k],b[k],path+'/'+k);if(d)return d;}return null;
}
export function validateCommand(command) {
  if(!command||typeof command!=='object'||Array.isArray(command)||!ACTIONS.has(command.action))throw Error('ABI-action');
  const keys=new Set(['action','handle','source_clock','clock_epoch','frame_epoch',
    ...({create:['mode','qualification'],imu:['source_ns','accel','gyro'],camera:['source_ns','capture_id','observations','source_valid'],pump:[],finish:[],destroy:[]}[command.action])]);
  if(Object.keys(command).some(k=>!keys.has(k)))throw Error('unknown-ABI-input-no-truth');
  if(['imu','camera'].includes(command.action)&&typeof command.source_ns!=='string')throw Error('explicit-source-ns');
  if(command.source_ns!==undefined&&(typeof command.source_ns!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(command.source_ns)||BigInt(command.source_ns)>MAX_NS))throw Error('exact-ns');
  if(command.action==='camera'&&typeof command.source_valid!=='boolean')throw Error('explicit-source-valid-required');
}
function exactKeys(value,keys,label) {
  if(!value||typeof value!=='object'||Array.isArray(value)||JSON.stringify(Object.keys(value).sort())!==JSON.stringify([...keys].sort()))throw Error(label);
}
// This is the wrapper call boundary, not reconstructed C++ request_id input.
// IncrementalClient assigns its own request IDs identically in each fresh host.
export function parseAbiTape(text,expected) {
  if(typeof text!=='string'||Buffer.byteLength(text)>32*1024*1024||!text.endsWith('\n'))throw Error('bounded-complete-tape');
  const lines=text.slice(0,-1).split('\n');
  if(lines.length<3||lines.length>65538||lines.some(line=>Buffer.byteLength(line)>1024*1024))throw Error('bounded-tape-rows');
  const header=JSON.parse(lines[0]),footer=JSON.parse(lines.at(-1));
  exactKeys(header,['kind','format','moduleSha256','hostSha256','files','fileSha256'],'tape-header-keys');
  if(header.kind!=='header'||header.format!=='walkthu-basalt-abi-tape-v1'||header.moduleSha256!==expected.moduleSha256||header.hostSha256!==expected.hostSha256)throw Error('tape-origin-identity');
  for(const object of [header.files,header.fileSha256,expected.files])exactKeys(object,['calibration.json','config.json'],'tape-files');
  for(const name of ['calibration.json','config.json']) {
    if(typeof header.files[name]!=='string'||header.files[name]!==expected.files[name]||header.fileSha256[name]!==HASH(Buffer.from(header.files[name],'utf8')))throw Error('tape-file-bytes');
  }
  exactKeys(footer,['kind','status','callCount','hostRetirement','internalHostDisposeIsNotWrapperCall','completeness'],'tape-footer-keys');
  if(footer.kind!=='footer'||typeof footer.status!=='string'||footer.status.length>128||footer.internalHostDisposeIsNotWrapperCall!==true||footer.completeness!=='wrapper-issued calls only; a terminal footer is required')throw Error('tape-footer');
  if(!Number.isSafeInteger(footer.callCount)||footer.callCount!==lines.length-2||footer.callCount!==expected.expectedCommands)throw Error('command-denominator');
  const commands=[];let cameras=0,scope=null,handle=null,terminal=false;
  for(let ordinal=0;ordinal<footer.callCount;ordinal++) {
    const row=JSON.parse(lines[ordinal+1]);exactKeys(row,['kind','ordinal','input'],'tape-call-keys');
    if(row.kind!=='call'||row.ordinal!==ordinal)throw Error('tape-call-order');
    const command=row.input;validateCommand(command);
    if(terminal)throw Error('tape-call-after-destroy');
    for(const key of ['source_clock','clock_epoch','frame_epoch'])if(typeof command[key]!=='string'||command[key].length<1||command[key].length>256)throw Error('explicit-source-scope');
    const currentScope=JSON.stringify([command.source_clock,command.clock_epoch,command.frame_epoch]);
    if(ordinal===0) {
      if(command.action!=='create'||Object.hasOwn(command,'handle'))throw Error('tape-first-create');
      scope=currentScope;
    }else {
      if(command.action==='create'||currentScope!==scope)throw Error('tape-scope-change');
      if(!Number.isSafeInteger(command.handle)||command.handle<1||command.handle>2147483647)throw Error('tape-handle');
      if(handle===null)handle=command.handle;
      if(command.handle!==handle)throw Error('tape-handle-change');
    }
    if(command.action==='camera')cameras++;
    if(command.action==='destroy')terminal=true;
    commands.push(command);
  }
  if(cameras!==expected.expectedCameras||cameras>601)throw Error('camera-denominator');
  return {commands,header,footer};
}
function percentile(values,q){if(!values.length)return null;const v=[...values].sort((a,b)=>a-b);return v[Math.ceil(q*v.length)-1];}
export function requireNumericalExercise(emitted,optimizerCounts) {
  if(!Number.isSafeInteger(emitted)||emitted<1||!Array.isArray(optimizerCounts)||optimizerCounts.length!==2||optimizerCounts.some(count=>!Number.isSafeInteger(count)||count<1))throw Error('numerical-estimator-not-exercised');
}
async function main(){
  const [manifestPath,output]=process.argv.slice(2);if(!manifestPath||!output||fs.existsSync(output))throw Error('fresh-output-required');
  const started=performance.now(),report={state:'pending',commands:0,cameras:0,emitted:0,parity:false,firstDifference:null,nativeQualified:false,physicalAccuracy:null,liveLatencyQualified:false};
  atomic(output,report);let sessions=[];const times=[[],[]],pumpTimes=[[],[]],optimizerTimes=[[],[]];
  try {
    const meta=bounded(manifestPath,65536);const m=JSON.parse(meta);
    if(m.protocol!=='walkthu-o3-paired-ABI/v1'||!['authored','public-licensed'].includes(m.evidenceClass)||!Number.isSafeInteger(m.expectedCommands)||m.expectedCommands<1||m.expectedCommands>65536||!Number.isSafeInteger(m.expectedCameras)||m.expectedCameras<0||m.expectedCameras>601)throw Error('frozen-replay-shape');
    report.manifestSha256=HASH(meta);report.inputEvidenceClass=m.evidenceClass;
    readPinned({path:fileURLToPath(import.meta.url),sha256:m.comparatorSha256},65536);
    const baseline=readPinned(m.baseline,16*1024*1024),candidate=readPinned(m.candidate,16*1024*1024),host=readPinned(m.host,1024*1024);
    if(HASH(baseline)!=='922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f'||HASH(host)!=='8a409cb4771d51ea11e098576ae8dbd0b59d09a8e594d27302de284c1e93e223')throw Error('fixed-baseline-host');
    const built=JSON.parse(readPinned(m.buildReceipt,1024*1024));
    if(built.state!=='compiled-not-numerically-qualified'||built.output?.sha256!==m.candidate.sha256||built.plan_sha256!==m.buildPlanSha256)throw Error('actual-compiled-candidate-receipt');
    const calibration=readPinned(m.calibration,1024*1024).toString('utf8'),config=readPinned(m.config,65536).toString('utf8');
    if(m.config.sha256!=='3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d'||JSON.parse(config).value0?.['config.vio_max_iterations']!==7)throw Error('original-config7-eight-attempts');
    const tape=readPinned(m.commands,32*1024*1024).toString('utf8');
    const parsed=parseAbiTape(tape,{moduleSha256:m.baseline.sha256,hostSha256:m.host.sha256,files:{'calibration.json':calibration,'config.json':config},expectedCommands:m.expectedCommands,expectedCameras:m.expectedCameras});
    report.tapeSha256=m.commands.sha256;report.tapeTerminalStatus=parsed.footer.status;report.tapeHostRetirementSha256=HASH(JSON.stringify(parsed.footer.hostRetirement));
    if(parsed.footer.status!=='completed-offline-source-comparison')throw Error('tape-source-attempt-incomplete');
    const commands=parsed.commands;
    const modules=[new WebAssembly.Module(baseline),new WebAssembly.Module(candidate)];
    for(const field of ['imports','exports'])if(JSON.stringify(WebAssembly.Module[field](modules[0]))!==JSON.stringify(WebAssembly.Module[field](modules[1])))throw Error('module-'+field+'-changed');
    // The real host deliberately admits one reactor per Worker/global. Separate
    // contexts retain that contract; WebAssembly/WASI math is never substituted.
    for(const bytes of [baseline,candidate]) {
      const context=vm.createContext({WebAssembly,TextEncoder,TextDecoder,ArrayBuffer,Uint8Array,DataView,performance,atob,btoa,console,
        setTimeout,clearTimeout,setInterval,clearInterval,queueMicrotask,crypto:globalThis.crypto});
      vm.runInContext('globalThis.self=globalThis;',context);
      vm.runInContext(host.toString('utf8'),context,{filename:'unchanged-observed-host.js'});
      sessions.push(await context.WalkthuBasaltReactor.create({module:bytes.toString('base64'),files:{'calibration.json':calibration,'config.json':config}}));
    }
    for(let ordinal=0;ordinal<commands.length;ordinal++) {
      if(performance.now()-started>600000)throw Error('backend-comparison-cap');
      const command=commands[ordinal];
      if(command.action==='camera'&&++report.cameras>601)throw Error('camera-cap');
      const responses=[];
      for(const index of ordinal%2?[1,0]:[0,1]) {
        const t=performance.now();responses[index]=sessions[index].call(structuredClone(command));const elapsed=performance.now()-t;times[index].push(elapsed);
        if(command.action==='pump'){pumpTimes[index].push(elapsed);if(responses[index].diagnostic_output?.source_support_observer?.optimizer_begin?.attempted===true)optimizerTimes[index].push(elapsed);}
        if(Buffer.byteLength(JSON.stringify(responses[index]))>128*1024)throw Error('response-size');
      }
      const mismatch=difference(responses[0],responses[1]);report.commands++;
      if(mismatch){report.firstDifference={ordinal,...mismatch};throw Error('parity-failed');}
      if(command.action==='create'&&(responses[0].status!=='created'||commands[ordinal+1]?.handle!==responses[0].handle))throw Error('tape-returned-handle-mismatch');
      if(responses[0].status==='emitted')report.emitted++;
    }
    if(report.cameras!==m.expectedCameras)throw Error('camera-denominator');
    requireNumericalExercise(report.emitted,optimizerTimes.map(values=>values.length));
    report.state='paired-ABI-parity-passed-unqualified';report.parity=true;
  }catch(error){report.state='failed';report.error=String(error.message).slice(0,256);}
  finally{
    report.disposal=[];
    for(const session of sessions){try{session.dispose();report.disposal.push('disposed');}catch{report.disposal.push('failed');report.state='failed';}}
    report.wallMs=performance.now()-started;if(report.wallMs>600000)report.state='failed';
    const timing=v=>({calls:v.length,medianMs:percentile(v,.5),p95Ms:percentile(v,.95),maxMs:v.length?Math.max(...v):null});
    report.callTimes=times.map(timing);report.pumpTimes=pumpTimes.map(timing);report.optimizerAttemptedPumpTimes=optimizerTimes.map(timing);
    report.numericalEstimatorExercised=report.emitted>0&&optimizerTimes.every(values=>values.length>0);
    atomic(output,report);
  }
  process.exitCode=report.state==='paired-ABI-parity-passed-unqualified'?0:1;
}
if(process.argv[1]===fileURLToPath(import.meta.url))await main();
