// SPDX-License-Identifier: MIT
// Exact sealed public feature-journal inputs, unchanged causal numerical core.
// Node cloud timing only. No images, GT, native capture, or output coordinates.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';
const [planPath,expected,out]=process.argv.slice(2);
const hash=b=>createHash('sha256').update(b).digest('hex');
const bytes=readFileSync(planPath);if(hash(bytes)!==expected)throw Error('exact-plan');
const p=JSON.parse(bytes);
if(p.schema!=='walkthu-public305-synchronous-timing/v1'||p.counts.join(',')!=='201,101,1,2')throw Error('fixed-cohort');
const guard=()=>{for(const pin of p.pins)if(hash(readFileSync(pin.path))!==pin.sha256)throw Error('source/input/tool-body-changed');};
guard();
const {createPartialOrdinalInput}=await import(pathToFileURL(p.binding));
const {createStreamingCameraTracker}=await import(pathToFileURL(p.backend));
const sourcePlan=JSON.parse(readFileSync(p.originalPlan));
const rows=[],cases=[];
const timed=fn=>{const c=process.cpuUsage(),w=performance.now(),value=fn(),wallMs=performance.now()-w,cpu=process.cpuUsage(c);return{value,wallMs,cpuUserMs:cpu.user/1000,cpuSystemMs:cpu.system/1000};};
for(const [index,name]of ['nominal','prefix','empty','frozen'].entries()){
 const baseline=readFileSync(p.journals[name],'utf8').trimEnd().split('\n');
 if(baseline.length!==p.counts[index])throw Error('exact-journal-count');
 const binding=createPartialOrdinalInput(sourcePlan,name),tracker=createStreamingCameraTracker(binding.options);
 let equal=0,poses=0;
 try{for(let ordinal=0;ordinal<baseline.length;ordinal++){
  const row=JSON.parse(baseline[ordinal]);
  if(row.readOrdinal!==ordinal)throw Error('ordered-causal-input');
  // Timer scheduled before the actual synchronous adapter/geometry call. Its
  // measured delay includes real CPU blocking, result comparison and ordinary
  // Node scheduling; no subtraction/fabricated native capture time is applied.
  let timerDelayMs=null;const scheduled=performance.now();
  const heartbeat=new Promise(resolve=>setTimeout(()=>{timerDelayMs=performance.now()-scheduled;resolve();},0));
  const adapter=timed(()=>binding.accept(row.providedSource,row.localPort));
  if(JSON.stringify(adapter.value)!==JSON.stringify(row.input))throw Error('baseline-input-divergence');
  const core=timed(()=>tracker.accept(adapter.value));
  if(JSON.stringify(core.value)!==JSON.stringify(row.output))throw Error('baseline-output-divergence');
  equal++;if(core.value.pose!==null)poses++;
  await heartbeat;
  rows.push({case:name,ordinal,phase:core.value.phase,reason:core.value.reason,poseAvailable:core.value.pose!==null,
   adapterWallMs:adapter.wallMs,adapterCpuUserMs:adapter.cpuUserMs,adapterCpuSystemMs:adapter.cpuSystemMs,
   geometryWallMs:core.wallMs,geometryCpuUserMs:core.cpuUserMs,geometryCpuSystemMs:core.cpuSystemMs,timerCallbackDelayMs:timerDelayMs});
 }}finally{tracker.close();binding.close();}
 cases.push({case:name,rows:baseline.length,equalInputsAndOutputs:equal,poses});
}
guard();
const stats=values=>{const a=[...values].sort((a,b)=>a-b),pick=q=>a[Math.max(0,Math.ceil(q*a.length)-1)]??null;
return{n:a.length,min:a[0]??null,p50:pick(.5),p90:pick(.9),p95:pick(.95),p99:pick(.99),max:a.at(-1)??null,sum:a.reduce((x,y)=>x+y,0),over16_67Ms:a.filter(x=>x>1000/60).length,over50Ms:a.filter(x=>x>50).length,over125Ms:a.filter(x=>x>125).length};};
const fields=['adapterWallMs','geometryWallMs','geometryCpuUserMs','geometryCpuSystemMs','timerCallbackDelayMs'];
const summarize=list=>Object.fromEntries(fields.map(k=>[k,stats(list.map(r=>r[k]))]));
const result={schema:p.schema,status:'passed',cases,totalRows:rows.length,baselineExact:true,sourcePrePostHeld:true,
 percentiles:'nearest-rank, no dropped warmup/outliers; cold initial calls retained',all:summarize(rows),
 phases:Object.fromEntries([...new Set(rows.map(r=>r.phase))].map(phase=>[phase,summarize(rows.filter(r=>r.phase===phase))])),
 rows,limits:['Node22 cloud CPU4 only; not Hermes, physical phone, browser or native performance.',
 'Geometry-only sealed features: no PNG decode, camera texture, GL readPixels, optical flow, React rendering or network cost.',
 'Timer callback delay includes actual synchronous adapter/core/JSON comparison and ordinary Node scheduling; not native UI latency.',
 'Authored journal receipt times are preserved validation inputs and are never treated as measured execution/capture duration.',
 'Same201+fresh101+empty1/frozen2 from chronological start, original math/model/caps/loss gates unchanged; no GT.']};
if(rows.length!==305||cases[0].poses!==3||cases[1].poses!==0||cases[2].poses||cases[3].poses)throw Error('exact-baseline-availability');
writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:'passed',rows:rows.length,cases,all:result.all,outputSha256:hash(readFileSync(out))}));
