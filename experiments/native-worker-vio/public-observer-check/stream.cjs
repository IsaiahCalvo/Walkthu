// MIT. One owned packet at a time; no image staging, hidden batch or truth input.
const {spawn}=require('node:child_process'),fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const bridge=require('../../go-webview-vio-bridge/bridge.cjs').v2;
const CLOCK='TUMVI-author-common-nanoseconds',EPOCH='room1-author-export-1';
const counts=Object.freeze({nominal:121,prefix:60,empty:1,frozen:2});
// Hash the deterministic producer records BEFORE host receipt clocks are attached.
const sourceRecordsDigest=records=>crypto.createHash('sha256').update(JSON.stringify(records)).digest('hex');
function encodePixels(pixels,ordinal,phase=()=>{}){if(!Buffer.isBuffer(pixels)||pixels.length!==65536)throw Error('q2-frame-byte-contract');phase('image-base64-begin',{frameOrdinal:ordinal,guardedBytes:pixels.length});const value=pixels.toString('base64');phase('image-base64-end',{frameOrdinal:ordinal,guardedBytes:Buffer.byteLength(value)});return value;}
function open(caseName,folder,phase=()=>{}){
 if(!Object.hasOwn(counts,caseName))throw Error('fixed-source-case');
 const log=fs.openSync(path.join(folder,caseName+'-producer.log'),'wx');
 const child=spawn('/workspace/scratch/rgbd-odometry-venv/bin/python',[path.join(__dirname,'producer.py'),caseName],{cwd:__dirname,stdio:['pipe','pipe',log],env:{...process.env,PYTHONDONTWRITEBYTECODE:'1',OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1',MKL_NUM_THREADS:'1',NUMEXPR_NUM_THREADS:'1',VECLIB_MAXIMUM_THREADS:'1',OPENCV_FOR_THREADS_NUM:'1'}});fs.closeSync(log);
 let exit=null,spawnFailure=null;child.stdin.on('error',error=>{spawnFailure=error});const exited=new Promise(resolve=>{child.once('error',e=>{spawnFailure=e;resolve()});child.once('exit',(code,signal)=>{exit={code,signal};resolve()})});
 let threadSamples=0,peakObservedThreads=null;const spawned=performance.now();
 const sampleThreads=()=>{if(threadSamples>=120)return;try{const n=fs.readdirSync('/proc/'+child.pid+'/task').length;threadSamples++;peakObservedThreads=Math.max(peakObservedThreads??0,n)}catch{}};
 const threadTimer=setInterval(sampleThreads,100);sampleThreads();let firstFrameMs=null;
 const metrics=()=>({threadSamples,peakObservedThreads,firstFrameAfterSpawnMs:firstFrameMs,threadLimitsBeforePythonImport:{OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1',MKL_NUM_THREADS:'1',NUMEXPR_NUM_THREADS:'1',VECLIB_MAXIMUM_THREADS:'1',OPENCV_FOR_THREADS_NUM:'1'}});
 const input=child.stdout[Symbol.asyncIterator]();let buffer=Buffer.alloc(0),ordinal=0,pending=false,closed=false;
 const exact=async n=>{while(buffer.length<n){const p=await input.next();if(p.done)throw Error('producer-truncated-output');buffer=Buffer.concat([buffer,p.value]);if(buffer.length>262144)throw Error('producer-buffer-cap')}const out=buffer.subarray(0,n);buffer=buffer.subarray(n);return out};
 const receipt=()=>({id:'node-pipe-receipt-not-acquisition',epoch:EPOCH,value:performance.now(),unit:'ms',semantics:'receipt-only',mappedSessionMs:null,mappingErrorMs:null});
 return{pid:child.pid,
  async next(){if(pending||closed||ordinal>=counts[caseName])throw Error('producer-one-flight');const n=(await exact(4)).readUInt32LE(0);if(n<1||n>131072)throw Error('producer-header-cap');const h=JSON.parse((await exact(n)).toString());if(h.index!==ordinal||h.width!==256||h.height!==256||h.bytes!==65536||typeof h.source_ns!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(h.source_ns)||BigInt(h.source_ns)>9223372036854775807n||!Array.isArray(h.records)||h.records.length>64||BigInt(h.available_source_ns)<=BigInt(h.source_ns))throw Error('producer-header-contract');const pixels=await exact(65536);if(crypto.createHash('sha256').update(pixels).digest('hex')!==h.transformed_pixels_sha256)throw Error('pipe-pixel-integrity');
   firstFrameMs??=performance.now()-spawned;sampleThreads();
   const sourceImuDigest=sourceRecordsDigest(h.records);
   const p={kind:'go-vio-frame-imu-v2',sessionId:'public-room1-'+caseName,epoch:EPOCH,sequence:ordinal,frame:{ordinal,readbackId:'room1-cam0-'+ordinal,sourceFrameId:null,frameEpoch:'room1-camera0-q2box-v1',width:256,height:256,format:'gray8',base64:encodePixels(pixels,ordinal,phase),sourceClock:{id:CLOCK,epoch:EPOCH,value:h.source_ns,unit:'ns',semantics:'acquisition',mappedSessionMs:null,mappingErrorMs:null},receiptClock:receipt(),pixelTransform:null,calibration:null,captureQualification:'unknown'},imu:{kind:'vio-imu-input-v2',sessionId:'public-room1-'+caseName,epoch:EPOCH,sequence:ordinal,records:h.records.map(r=>({...r,receiptClock:receipt()}))}};
   phase('source-wire-encode-begin',{frameOrdinal:ordinal});const text=bridge.encode(p);phase('source-wire-encode-end',{frameOrdinal:ordinal,guardedBytes:Buffer.byteLength(text)});phase('source-identity-persist-begin',{frameOrdinal:ordinal});fs.appendFileSync(path.join(folder,caseName+'-input-identities.jsonl'),JSON.stringify({index:ordinal,source_ns:h.source_ns,available_source_ns:h.available_source_ns,source_image_sha256:h.source_image_sha256,transformed_pixels_sha256:h.transformed_pixels_sha256,records:h.records.length,source_imu_records_sha256:sourceImuDigest,transport_packet_sha256:crypto.createHash('sha256').update(text).digest('hex')})+'\n');phase('source-identity-persist-end',{frameOrdinal:ordinal});pending=true;return p},
  acknowledge(){if(!pending||closed)throw Error('unexpected-processing-ACK');pending=false;ordinal++;child.stdin.write('A')},
  async finish(){if(ordinal!==counts[caseName]||pending)throw Error('source-denominator');child.stdin.end();await exited;if(spawnFailure||!exit||exit.code!==0||exit.signal)throw Error('producer-exit-failure');closed=true;clearInterval(threadTimer);return{pid:child.pid,exit,...metrics(),...{processed:ordinal,closed:true}}},
  async close(){clearInterval(threadTimer);if(!closed){child.stdin.destroy();child.kill('SIGTERM');await Promise.race([exited,new Promise(r=>setTimeout(r,500))]);if(exit===null){child.kill('SIGKILL');await exited}closed=true}if(child.exitCode===null&&child.signalCode===null&&!spawnFailure)throw Error('producer-cleanup-unproven');return{pid:child.pid,exit,...metrics(),closed:true}}
 };
}
module.exports={open,counts,sourceRecordsDigest,encodePixels};
