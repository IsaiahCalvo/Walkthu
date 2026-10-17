/** MIT. FIRST201 frontend only: exact original tracker/port with observational decorator. */
import { readFileSync, openSync, writeSync, fsyncSync, closeSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { diagnosticAdapter } from './diagnostic-adapter.mjs';
const sha = body => createHash('sha256').update(body).digest('hex');
const [planPath, expected, out] = process.argv.slice(2), raw = readFileSync(planPath);
if (sha(raw) !== expected) throw Error('exact-plan');
const plan = JSON.parse(raw);
if (plan.schema !== 'walkthu-frontend-diagnostic-first201/v1' || plan.frames.length !== 201) throw Error('fixed201-plan');
const { VisualFeatureTracker } = await import(pathToFileURL(plan.tracker_path));
const { FeatureObservationAdapter } = await import(pathToFileURL(plan.observation_adapter_path));
const { createLocalFeaturePort } = await import(pathToFileURL(plan.local_port_path));
const oldRows = readFileSync(plan.baseline_nominal.path, 'utf8').trimEnd().split('\n');
if (oldRows.length !== 601) throw Error('full-sealed601-required');
const child = spawn(plan.python, ['-B', plan.producer_path, planPath, expected, 'nominal'], { stdio:['pipe','pipe','pipe'], env:{...process.env,PYTHONDONTWRITEBYTECODE:'1',TMPDIR:out,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1'} });
let buffer = Buffer.alloc(0), done = false, failure = null, stderrBytes = 0;
const wakeups = [], wake = () => { for (const callback of wakeups.splice(0)) callback(); };
const err = openSync(out+'/producer.stderr','wx');
child.stdout.on('data', chunk => { buffer=Buffer.concat([buffer,chunk]);if(buffer.length>311300){failure=Error('packet-cap');child.kill('SIGTERM');}wake(); });
child.stderr.on('data', chunk => { stderrBytes+=chunk.length;if(stderrBytes<=16384)writeSync(err,chunk);else{failure=Error('stderr-cap');child.kill('SIGTERM');} });
child.on('error',error=>{failure=error;done=true;wake();});child.stdout.on('end',()=>{done=true;wake();});
const exit = new Promise(resolve=>child.on('close',(code,signal)=>resolve({code,signal})));
const read = async n => { while(buffer.length<n){if(failure)throw failure;if(done)throw Error('partial-packet');await new Promise(resolve=>wakeups.push(resolve));}const result=buffer.subarray(0,n);buffer=buffer.subarray(n);return result; };
const epoch='public-room1-streaming320-long601-nominal',imageFrameId=epoch+':virtual-pinhole-320x240';
const tracker=new VisualFeatureTracker();let received=null,diagnostic=null;
const port=createLocalFeaturePort({epoch,ObservationAdapter:diagnosticAdapter(FeatureObservationAdapter,value=>{diagnostic=value;}),onFeatures:value=>{received=value;}});
const fd=openSync(out+'/diagnostics.jsonl','wx');let total=0,accepted=0;const states={},inputReasons={},resetReasons={};
function write(value){const body=Buffer.from(JSON.stringify(value)+'\n');total+=body.length;if(body.length>8192||total>4*1024*1024)throw Error('diagnostic-output-cap');for(let offset=0;offset<body.length;){const n=writeSync(fd,body,offset,body.length-offset);if(n<=0)throw Error('write-progress');offset+=n;}fsyncSync(fd);}
try {
 for(let i=0;i<201;i++){
  const size=(await read(4)).readUInt32LE();if(size<1||size>4096)throw Error('header-cap');
  const h=JSON.parse((await read(size)).toString('utf8')),pixels=await read(307200),frame=plan.frames[i];
  if(h.case!=='nominal'||h.readOrdinal!==i||h.sourceIndex!==i||h.sourceNs!==frame.sourceNs||h.width!==320||h.height!==240||h.pixelTransformId!==plan.pixel_transform_id||h.processingSha256!==plan.processing_sha256||sha(pixels)!==h.pixelsSha256||h.providedCalibrationSha256!==plan.calibration.sha256||h.sourceImageSha256!==frame.sha256||JSON.stringify(h.K)!==JSON.stringify(plan.virtual_K))throw Error('source-pixel-current-join');
  const feature=tracker.accept({width:320,height:240,stride:1280,format:'rgba8',data:new Uint8Array(pixels),frameId:imageFrameId,epoch,imageTransformId:plan.pixel_transform_id,callbackFrameId:`${epoch}:read-attempt-${i}`,callbackSequence:i,nativeFrameId:null,captureClock:null,presentationClock:null,mediaClock:null,receiptClock:{id:'expo-js-performance',epoch,value:h.receiptAfterMs,unit:'ms',semantics:'receipt-only',acquisitionQualified:false}});
  received=null;diagnostic=null;
  if(!port.deliver(feature,{readOrdinal:i,imageFrameId,pixelTransformId:plan.pixel_transform_id,width:320,height:240,beforeMs:h.receiptBeforeMs,afterMs:h.receiptAfterMs})||!received||!diagnostic||diagnostic.status!=='observed'||diagnostic.inputReadAttempt!==i)throw Error('actual-port-and-diagnostic-delivery');
  const baseline=JSON.parse(oldRows[i]);
  if(JSON.stringify(received)!==JSON.stringify(baseline.localPort))throw Error('sealed-local-port-parity');
  const {processingSha256,...source}=h,{processingSha256:oldProcessing,...oldSource}=baseline.providedSource;
  if(JSON.stringify(source)!==JSON.stringify(oldSource))throw Error('sealed-pixel-source-parity');
  write({readOrdinal:i,diagnostic,localPortSha256:sha(JSON.stringify(received)),sealedLocalPortParity:true,sealedPixelSourceParity:true,pixelsSha256:h.pixelsSha256});
  states[diagnostic.inputState]=(states[diagnostic.inputState]??0)+1;inputReasons[diagnostic.inputReason]=(inputReasons[diagnostic.inputReason]??0)+1;
  for(const reason of diagnostic.continuityResetReasons)resetReasons[reason]=(resetReasons[reason]??0)+1;
  accepted++;child.stdin.write('A');
 }
 child.stdin.end();const terminal=await exit;if(terminal.code!==0||terminal.signal!==null||failure||buffer.length||stderrBytes!==0)throw Error('producer-terminal-failure');
 writeFile(out+'/summary.json',{schema:'walkthu-frontend-diagnostic-first201-result/v1',status:'worker-complete-not-whole-proof',transactions:accepted,states,inputReasons,resetReasons,producer:terminal,stderrBytes,sealedLocalPortParity:201,sealedPixelSourceParity:201,geometryExecuted:false,sourceIndices:'FIRST0..200',diagnosticRowsBytes:total});
} finally {port.close();tracker.reset();closeSync(fd);if(child.exitCode===null)child.kill('SIGTERM');await exit;closeSync(err);}
function writeFile(path,value){const x=openSync(path,'wx');try{const body=Buffer.from(JSON.stringify(value)+'\n');for(let offset=0;offset<body.length;){const n=writeSync(x,body,offset,body.length-offset);if(n<=0)throw Error('summary-write-progress');offset+=n;}fsyncSync(x);}finally{closeSync(x);}}
