/** MIT. Sealed causal inputs + independently reproduced pixels; no frontend rerun or GT. */
import { readFileSync, openSync, writeSync, fsyncSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { createStreamingCameraRecoveryOwner } from './backend/ordinal-monocular-streaming-tracking/tracker.mjs';
import { setDescriptorIntervention } from './backend/visual-descriptor-recovery/matcher.mjs';
import { ORB_EXTRACTOR_PROFILE_SHA256 } from './backend/visual-descriptor-recovery/extractor-profile.mjs';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const [planPath, expected, out] = process.argv.slice(2), raw = readFileSync(planPath);
if (sha(raw) !== expected) throw Error('exact-recovery-plan');
const plan = JSON.parse(raw);
if (plan.schema !== 'walkthu-sealed2107-old-map-recovery-diagnostics/v1' || plan.frames.length !== 601 ||
    !isDeepStrictEqual(plan.cases, [{name:'nominal',count:601},{name:'prefix',count:301},{name:'empty',count:1},{name:'frozen',count:2},{name:'wrong-image',count:601},{name:'shuffle',count:601}])) throw Error('fixed-same905-inputs');
const frontendPlanRaw = readFileSync(plan.frontend_plan.path);
if (sha(frontendPlanRaw) !== plan.frontend_plan.sha256) throw Error('sealed-original-frontend-plan');
const frontendPlan = JSON.parse(frontendPlanRaw);
const { createPublicOrdinalInput } = await import(pathToFileURL(plan.input_adapter_path));
const { normalizeCausalSourceJSON } = await import(pathToFileURL(plan.normalizer_path));
const prefixHashes = [], summaries = []; let totalBytes = 0;
function durable(fd, value) {
  const b = Buffer.from(JSON.stringify(value)+'\n'); totalBytes += b.length;
  if (b.length > 65536 || totalBytes > 48*1024*1024) throw Error('recovery-output-cap');
  for (let offset=0;offset<b.length;) { const n=writeSync(fd,b,offset,b.length-offset);if(n<=0)throw Error('write-progress');offset+=n; }
  fsyncSync(fd);
}
for (const c of plan.cases) {
  const sourceCase=['wrong-image','shuffle'].includes(c.name)?'nominal':c.name;
  setDescriptorIntervention(c.name==='shuffle'?'shuffle':'none');
  const held = plan.journals[sourceCase], body = readFileSync(held.path);
  if (body.length !== held.bytes || sha(body) !== held.sha256) throw Error('sealed-canonical905-journal');
  const rows = body.toString('utf8').trimEnd().split('\n');if(rows.length!==c.count)throw Error('sealed-case-count');
  const binding = createPublicOrdinalInput(frontendPlan,sourceCase), consumer = createStreamingCameraRecoveryOwner(binding.options);
  const child=spawn(plan.python,['-B',plan.producer_path,plan.frontend_plan.path,plan.frontend_plan.sha256,sourceCase],
    {stdio:['pipe','pipe','pipe'],env:{...process.env,PYTHONDONTWRITEBYTECODE:'1',TMPDIR:out,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1'}});
  let buffer=Buffer.alloc(0),done=false,failure=null,stderrBytes=0;const waiters=[];
  const wake=()=>{for(const f of waiters.splice(0))f();};
  child.stdout.on('data',chunk=>{buffer=Buffer.concat([buffer,chunk]);if(buffer.length>311300){failure=Error('one-packet-bound');child.kill('SIGTERM');}wake();});
  const stderrFd=openSync(out+'/'+c.name+'.producer.stderr','wx');
  child.stderr.on('data',chunk=>{stderrBytes+=chunk.length;if(stderrBytes<=16384)writeSync(stderrFd,chunk);if(stderrBytes>16384){failure=Error('producer-stderr-cap');child.kill('SIGTERM');}});
  child.on('error',error=>{failure=error;done=true;wake();});child.stdout.on('end',()=>{done=true;wake();});
  const exit=new Promise(resolve=>child.on('close',(code,signal)=>resolve({code,signal})));
  const read=async n=>{while(buffer.length<n){if(failure)throw failure;if(done)throw Error('partial-producer-packet');await new Promise(resolve=>waiters.push(resolve));}const b=buffer.subarray(0,n);buffer=buffer.subarray(n);return b;};
  const previousBody=readFileSync(plan.priorRecovery[sourceCase].path);
  if(sha(previousBody)!==plan.priorRecovery[sourceCase].sha256)throw Error('sealed-prior-recovery');
  const previousRows=previousBody.toString('utf8').trimEnd().split('\n');
  let firstGray=null;
  const fd=openSync(out+'/'+c.name+'.recovery.jsonl','wx');
  let poses=0,recoveryPoses=0,firstRecovery=null,eligibleAfterLoss=0,prefixEqual=0;const phases={},reasons={};
  try {
    for(let i=0;i<c.count;i++) {
      const heldRow=JSON.parse(rows[i]),size=(await read(4)).readUInt32LE();if(size<1||size>4096)throw Error('header-cap');
      const header=JSON.parse((await read(size)).toString('utf8')),pixels=await read(307200);
      if(!isDeepStrictEqual(header,heldRow.providedSource)||sha(pixels)!==header.pixelsSha256||header.readOrdinal!==i||
          !isDeepStrictEqual(header.K,plan.virtual_K)||header.providedCalibrationSha256!==plan.calibration.sha256) throw Error('same-current-pixels-as-sealed905');
      const input=binding.accept(header,heldRow.localPort);
      if(!isDeepStrictEqual(input,heldRow.input))throw Error('sealed-current-feature-input-exact');
      const gray=new Uint8Array(320*240);
      for(let j=0;j<gray.length;j++) {
        const p=j*4;if(pixels[p]!==pixels[p+1]||pixels[p]!==pixels[p+2]||pixels[p+3]!==255)throw Error('provided-gray-rgba-expansion');
        gray[j]=pixels[p];
      }
      if(i===0)firstGray=new Uint8Array(gray);
      const descriptorGray=c.name==='wrong-image'&&i>=200?firstGray:gray;
      const output=consumer.accept(input,{width:320,height:240,data:descriptorGray});
      const {descriptorDiagnostics,...ordinaryOutput}=output;
      if(!['wrong-image','shuffle'].includes(c.name)&&!isDeepStrictEqual(ordinaryOutput,JSON.parse(previousRows[i]).output))throw Error('positive-recovery-output-parity');
      if(output.phase==='closed')throw Error('owner-withdrew:'+output.reason);
      if(output.originalTrackerPhase==='lost'&&input.features.length>=24)eligibleAfterLoss++;
      if(output.pose!==null){poses++;if(output.phase==='recovered-tracking'){recoveryPoses++;if(firstRecovery===null)firstRecovery=i;}}
      phases[output.phase]=(phases[output.phase]??0)+1;reasons[output.reason]=(reasons[output.reason]??0)+1;
      const next={input,output,providedSource:header,localPort:heldRow.localPort,
        recoveryDescriptorProfileSha256:ORB_EXTRACTOR_PROFILE_SHA256,sealedInputExact:true,reproducedPixelExact:true,descriptorIntervention:c.name==='wrong-image'?'wrong-image-from-source0-after-loss':c.name==='shuffle'?'cyclic-current-descriptor-bytes-only':'none',descriptorImageMatchesCurrent:c.name!=='wrong-image'||i<200};
      const comparable=sha(normalizeCausalSourceJSON({...next,providedSource:{...header,case:'causal-positive-prefix'}},binding));
      if(c.name==='nominal'&&i<301)prefixHashes.push(comparable);
      if(c.name==='prefix'){if(comparable!==prefixHashes[i])throw Error('recovery-fresh301-prefix');prefixEqual++;}
      durable(fd,next);child.stdin.write('A');
    }
    child.stdin.end();const result=await exit;if(result.code!==0||failure||buffer.length||stderrBytes)throw Error('producer-terminal-failure');
    if(['empty','frozen','wrong-image','shuffle'].includes(c.name)&&poses!==0)throw Error('negative-produced-pose');
    summaries.push({case:c.name,transactions:c.count,poses,recoveryPoses,firstRecovery,eligibleAfterLoss,phases,reasons,
      prefixEqual,producerExit:result,stderrBytes,snapshot:consumer.snapshot()});
  } finally {
    consumer.close();binding.close();closeSync(fd);
    if(child.exitCode===null)child.kill('SIGTERM');await exit;closeSync(stderrFd);
  }
}
const fd=openSync(out+'/summary.json','wx');
try{durable(fd,{schema:'walkthu-sealed2107-old-map-recovery-diagnostics-result/v1',status:'worker-complete-not-whole-proof',
  transactions:summaries.reduce((n,c)=>n+c.transactions,0),cases:summaries,journalBytes:totalBytes,
  frontendRerun:false,GTUsed:false,metricRegistration:false,descriptorProfile:ORB_EXTRACTOR_PROFILE_SHA256});}finally{closeSync(fd);}
