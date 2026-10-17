// SPDX-License-Identifier: MIT
import {readFileSync,writeFileSync}from'node:fs';
import{createHash}from'node:crypto';
import{performance}from'node:perf_hooks';
import{Worker}from'node:worker_threads';
import vm from'node:vm';
import{pathToFileURL}from'node:url';
import{CHANNEL,PROTOCOL,ALTERED_FIELDS,envelope,translate,normalized,authoredReads}from'./research-port.mjs';
const [planPath,expected,out]=process.argv.slice(2),raw=readFileSync(planPath),sha=b=>createHash('sha256').update(b).digest('hex');
if(sha(raw)!==expected)throw Error('exact-plan');const p=JSON.parse(raw);
const guard=()=>{for(const pin of p.pins)if(sha(readFileSync(pin.path))!==pin.sha256)throw Error('pinned-source-input-tool-drift');};
guard();const {WORKER_PROGRAM,WORKER_PROGRAM_SHA256}=await import(pathToFileURL(p.programModule));
if(sha(WORKER_PROGRAM)!==p.programSha256||WORKER_PROGRAM_SHA256!==p.programSha256)throw Error('actual-program-body');
const canonical=Object.fromEntries(['nominal','prefix','empty','frozen'].map(name=>[name,readFileSync(p.journals[name],'utf8').trimEnd().split('\n').map(JSON.parse)]));
const counts=[201,101,1,2];for(const [i,name]of['nominal','prefix','empty','frozen'].entries())if(canonical[name].length!==counts[i])throw Error('exact305cohort');
const yieldTurn=()=>new Promise(resolve=>setImmediate(resolve));
const stats=values=>{const a=[...values].sort((a,b)=>a-b),pick=q=>a[Math.max(0,Math.ceil(q*a.length)-1)]??null;return{n:a.length,min:a[0]??null,p50:pick(.5),p95:pick(.95),p99:pick(.99),max:a.at(-1)??null,over16_67Ms:a.filter(x=>x>1000/60).length,over50Ms:a.filter(x=>x>50).length,over125Ms:a.filter(x=>x>125).length};};
async function phase(mode){
 const queue=[],waiters=[];let thread=null,ctx=null,inFlight=false,ready=false,failure=null;
 function incoming(text){const row=JSON.parse(text);if(row.protocol!==PROTOCOL||row.channel!==CHANNEL)throw Error('actual-wire-envelope');if(row.kind==='ready')ready=true;const receive=waiters.shift();if(receive)receive(row);else queue.push(row);}
 const next=()=>queue.length?Promise.resolve(queue.shift()):new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('actual-worker-ack8s')),8000);waiters.push(v=>{clearTimeout(timer);resolve(v);});});
 let beatLast=performance.now(),pendingBeats=0;const gaps=[];
 const beat=setInterval(()=>{const now=performance.now();gaps.push(now-beatLast);beatLast=now;if(inFlight)pendingBeats++;},10);
 const results=[],timings=[],cases=[],rawHashes=[];let nominalPrefix=[];
 const start=performance.now();
 try{
  if(mode==='thread'){
   thread=new Worker(new URL('./realm-thread.mjs',import.meta.url),{workerData:{program:WORKER_PROGRAM,channel:CHANNEL},resourceLimits:{maxOldGenerationSizeMb:256,maxYoungGenerationSizeMb:32,stackSizeMb:4}});
   thread.on('message',incoming);thread.on('error',e=>{failure=e;});
  }else{
   ctx=vm.createContext({performance:{now:()=>performance.now()},setTimeout,clearTimeout,console});
   ctx.window=ctx;ctx.ReactNativeWebView={postMessage:incoming};vm.runInContext(WORKER_PROGRAM,ctx,{timeout:1000});ctx.__walkthuCreateGaugeWorker(CHANNEL);
  }
  const available=await next();if(available.kind!=='available')throw Error('actual-generated-available');
  const handshake={protocol:PROTOCOL,channel:CHANNEL,kind:'hello',helloId:1};
  if(thread)thread.postMessage(JSON.stringify(handshake));else ctx.__walkthuGaugeReceive(JSON.stringify(handshake));
  const hello=await next();if(hello.kind!=='ready'||hello.helloId!==1||!ready)throw Error('actual-generated-ready');
  await new Promise(resolve=>setTimeout(resolve,25));
  const send=async command=>{if(failure)throw failure;inFlight=true;const started=performance.now(),cpu=process.cpuUsage();
   if(thread)thread.postMessage(JSON.stringify(command));else ctx.__walkthuGaugeReceive(JSON.stringify(command));
   const response=await next();const used=process.cpuUsage(cpu);inFlight=false;
   if(response.kind==='failed')throw Error('real-consumer-failed:'+response.reason);
   if(command.kind==='read')timings.push({case:command.caseLabel??null,ordinal:command.read.readOrdinal,wallMs:performance.now()-started,cpuUserMs:used.user/1000,cpuSystemMs:used.system/1000,workerProcessingMs:response.timing.afterMs-response.timing.beforeMs});
   await yieldTurn();return response;};
  for(const[index,name]of['nominal','prefix','empty','frozen','authored-positive'].entries()){
   const init=envelope(name,index+1,name==='authored-positive'?'c'.repeat(64):p.processingSha256,name==='authored-positive'?[240,0,160,0,240,120,0,0,1]:p.K);
   const initialized=await send(init);if(initialized.kind!=='initialized'||initialized.sourceEpoch!==init.scope.epoch)throw Error('actual-source-init');
   const commands=name==='authored-positive'?authoredReads(init):canonical[name].map(row=>translate(row,init));
   let gauges=0;const phases={};
   for(const[i,command]of commands.entries()){
    const response=await send(command);
    const{features,...header}=command.read;
    if(response.kind!=='result'||response.readOrdinal!==i||response.sourceEpoch!==init.scope.epoch||JSON.stringify(response.readHeader)!==JSON.stringify(header))throw Error('actual-read-header');
    if(response.cameraGauge)gauges++;phases[response.state]=(phases[response.state]??0)+1;
    const normalizedResponse=normalized(response,init);results.push(normalizedResponse);
    if(name==='nominal'&&i<101)nominalPrefix.push(normalizedResponse);
    if(name==='prefix'&&normalizedResponse!==nominalPrefix[i])throw Error('fresh101prefix-divergence');
    if(name!=='authored-positive')rawHashes.push(sha(JSON.stringify(canonical[name][i])));
   }
   if(name==='authored-positive'&&gauges<1)throw Error('actual-PnP-positive-missing');
   if(['empty','frozen'].includes(name)&&gauges)throw Error('negative-false-gauge');
   cases.push({case:name,reads:commands.length,gauges,states:phases});
   const closed=await send({protocol:PROTOCOL,channel:CHANNEL,kind:'close',generation:init.generation});if(closed.kind!=='closed')throw Error('actual-close');
  }
  await new Promise(resolve=>setTimeout(resolve,25));
 }finally{
  clearInterval(beat);if(thread)await thread.terminate();
 }
 if(failure)throw failure;if(mode==='thread'&&pendingBeats<5)throw Error('no-meaningful-main-heartbeat-during-worker');
 return{mode,cases,readCount:timings.length,publicReadCount:rawHashes.length,originalPayloadHashSequenceSha256:sha(JSON.stringify(rawHashes)),normalizedOutputSequenceSha256:sha(JSON.stringify(results)),results,
  heartbeat:{targetIntervalMs:10,gapsMs:stats(gaps),callbacksWhileReadPending:pendingBeats},latencies:{roundTripWallMs:stats(timings.map(x=>x.wallMs)),processCpuUserMs:stats(timings.map(x=>x.cpuUserMs)),processCpuSystemMs:stats(timings.map(x=>x.cpuSystemMs)),actualWorkerProcessingMs:stats(timings.map(x=>x.workerProcessingMs))},elapsedMs:performance.now()-start};
}
const threaded=await phase('thread'),direct=await phase('direct');
if(threaded.readCount!==309||direct.readCount!==309||threaded.publicReadCount!==305||JSON.stringify(threaded.results)!==JSON.stringify(direct.results)||threaded.originalPayloadHashSequenceSha256!==direct.originalPayloadHashSequenceSha256)throw Error('same-program-input-output-inequality');
delete threaded.results;delete direct.results;guard();
const result={schema:'walkthu-generated-worker-real305-heartbeat/v1',status:'passed',programSha256:p.programSha256,alteredFields:ALTERED_FIELDS,
 originalNumericFeaturePayloadAndReceiptValuesPreserved:true,all305ThreadDirectNormalizedResultsEqual:true,fresh101PrefixEqual:true,phases:[threaded,direct],
 limits:['Node22 worker_threads and directVM execute exact same generated IIFE; no actual Expo Go/WebView/native/component/device execution.',
 'Canonical305 sealed public feature rows via separately named research label adapter; original source/frame/clock/calibration sidecars retained external unchanged.',
 'No partial-observed promotion, new feature points, GT alignment, capture timestamps or synthetic measured Expo clock. Existing authored receipt metadata is validation data only.',
 'Actual parent heartbeat is a Node event-loop responsiveness proxy, not phone UI, React recording-control or hardware performance.',
 'Thread-phase process.cpuUsage is process-wide including worker thread; it is not parent-only CPU attribution.',
 'Extra4 authored positive reads use the pre-existing60-point scene/receipt fixture and actual consumer PnP; no measured acquisition claim.',
 'No host-current-freshness qualification from public workload: actual host freshness rejection is checked separately.']};
writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:'passed',publicReads:305,extraAuthoredReads:4,programSha256:p.programSha256,phases:result.phases}));
