// MIT. Existing659 debug-only causal prefix replay; no numerical/gate reinterpretation.
import fs from'node:fs';import path from'node:path';import crypto from'node:crypto';import vm from'node:vm';import assert from'node:assert/strict';import{fileURLToPath}from'node:url';
import{openAbiTape}from'../basalt-frontend-pipeline/abi-tape.mjs';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const excluded=new Set(['emission_steady_ns','receipt_steady_ns','emissionSteadyNs','receiptSteadyNs']);
export const logical=v=>Array.isArray(v)?v.map(logical):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>!excluded.has(k)).map(([k,x])=>[k,logical(x)])):typeof v==='number'&&Object.is(v,-0)?0:v;
export function debugConfig(text){
 const before=JSON.parse(text);if(before.value0['config.vio_debug']!==false||before.value0['config.vio_max_iterations']!==15||before.value0['config.optical_flow_detection_grid_size']!==40)throw Error('exact-original-debug-off-config');
 let changed=0;const after=text.replace(/("config\.vio_debug"\s*:\s*)false(?=\s*[,}])/g,(_m,a)=>{changed++;return a+'true';});
 const expected=structuredClone(before);expected.value0['config.vio_debug']=true;if(changed!==1)throw Error('one-debug-slot');assert.deepEqual(JSON.parse(after),expected);return after;
}
function numeric(raw){const value=Number(raw);return{value:Number.isFinite(value)?value:null,finite:Number.isFinite(value),raw};}
export function parseDebugFrame(text){
 let iteration=null;const steps=[];
 for(const line of text.split('\n').map(s=>s.trim())){
  let m=line.match(/^Iteration (\d+)(?:\s|,)/);if(m){iteration=Number(m[1]);continue;}
  m=line.match(/^\[EVAL\] error:\s*(\S+), f_diff (\S+) l_diff (\S+) step_quality (\S+) step_size (\S+)$/);
  if(m){if(iteration===null||steps.length&&steps.at(-1).outcome===undefined)throw Error('unowned-or-unpaired-EVAL');steps.push({iteration,after_error:numeric(m[1]),f_diff:numeric(m[2]),l_diff:numeric(m[3]),relative_decrease:numeric(m[4]),step_norminf:numeric(m[5])});continue;}
  m=line.match(/^\[(ACCEPTED|REJECTED|INVALID)\] error:\s*(\S+), lambda:\s*(\S+),/);
  if(m){const step=steps.at(-1);if(!step||step.outcome!==undefined)throw Error('unpaired-step-result');step.outcome=m[1];step.lambda_before_update=numeric(m[3]);}
 }
 if(steps.some((s,i)=>s.iteration!==i||s.outcome===undefined))throw Error('exact-step-denominator');
 return steps;
}
export function summarizeSteps(steps){return{steps:steps.length,accepted:steps.filter(s=>s.outcome==='ACCEPTED').length,rejected:steps.filter(s=>s.outcome==='REJECTED').length,invalid:steps.filter(s=>s.outcome==='INVALID').length,nonfinite_rounded_metric_steps:steps.filter(s=>Object.values(s).some(x=>x&&typeof x==='object'&&x.finite===false)).length,rounded_small_rejected_steps:steps.filter(s=>s.outcome!=='ACCEPTED'&&s.step_norminf.finite&&s.step_norminf.value<1e-4).length,rounded_values_not_convergence_or_physical_health:true};}
export function finishPacket(input,handle){if(!Number.isSafeInteger(handle)||handle<1||['source_clock','clock_epoch','frame_epoch'].some(k=>typeof input[k]!=='string'||!input[k]))throw Error('actual-finish-scope');return{action:'finish',source_clock:input.source_clock,clock_epoch:input.clock_epoch,frame_epoch:input.frame_epoch,handle};}
function read(pin,cap){const p=pin.path,s=fs.lstatSync(p);if(!s.isFile()||s.size!==pin.bytes||s.size>cap)throw Error('bounded-input');const b=fs.readFileSync(p);if(sha(b)!==pin.sha256)throw Error('exact-input-pin');return b;}
export function validateTape(text,expected){
 const entries=text.trimEnd().split('\n').map(s=>{if(Buffer.byteLength(s)>1048576)throw Error('tape-row-cap');return JSON.parse(s);});if(entries.length>20000)throw Error('tape-call-cap');
 const header=entries.shift(),footer=entries.pop();if(header?.kind!=='header'||header.format!=='walkthu-basalt-abi-tape-v1'||header.moduleSha256!==expected.module||header.hostSha256!==expected.host||footer?.kind!=='footer'||footer.status!=='completed-offline-source-comparison'||footer.callCount!==entries.length)throw Error('terminal-sealed-original-tape');
 if(Object.keys(header.files??{}).sort().join()!=='calibration.json,config.json'||Object.entries(header.files).some(([k,v])=>typeof v!=='string'||Buffer.byteLength(v)>65536||sha(v)!==header.fileSha256[k]))throw Error('exact-tape-files');
 let cameras=0,pumps=0;for(let i=0;i<entries.length;i++){const e=entries[i];if(e.kind!=='call'||e.ordinal!==i||!e.input||typeof e.input!=='object')throw Error('ordered-actual-call');if(e.input.action==='camera'){cameras++;if(e.input.source_valid!==true)throw Error('nominal-source-valid');}if(e.input.action==='pump')pumps++;}
 if(cameras!==601||pumps!==601||entries[0]?.input.action!=='create'||entries.at(-1)?.input.action!=='finish')throw Error('complete601-original-call-denominator');
 return{header,calls:entries.map(e=>e.input)};
}
export async function run(plan,method,output){
 fs.mkdirSync(output,{recursive:false});const report={status:'pending',method,expected_frames:310,completed_frames:0,numerical_parity_matches:0,original_module_unchanged:plan.original_module_sha256===undefined||plan.original_module_sha256===plan.module.sha256,executed_module_sha256:plan.module.sha256,source_module_sha256:plan.original_module_sha256??plan.module.sha256,cached_math_unchanged:plan.cached_math_unchanged===true,debug_only:true,numerical_parity_contract:'exact-recorded-JSON-numbers; signedzero-canonical; no-nonzero-tolerance',ground_truth_read:false,physical_accuracy:null,frames:[]};
 const save=()=>fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2)+'\n');save();let session=null,tape=null,log=null,metrics=null,errorLog=null,previousText='',previousErrorText='';
 try{
  const selected=plan.cases[method],module=read(plan.module,8*1024*1024),host=read(plan.host,1024*1024);const parsed=validateTape(read(selected.tape,32*1024*1024).toString(),{module:plan.original_module_sha256??plan.module.sha256,host:plan.host.sha256});
  const original=read(selected.raw,64*1024*1024).toString().trimEnd().split('\n').map(s=>JSON.parse(s));if(original.length!==601||original.some((r,i)=>r.input.source_camera_index!==i))throw Error('sealed-original601-rows');
  const files={...parsed.header.files,'config.json':debugConfig(parsed.header.files['config.json'])};report.source_tape_sha256=selected.tape.sha256;report.original_config_sha256=sha(parsed.header.files['config.json']);report.debug_config_sha256=sha(files['config.json']);report.excluded_parity_fields=[...excluded];
  fs.writeFileSync(path.join(output,'debug-config.json'),files['config.json']);globalThis.self=globalThis;vm.runInThisContext(host.toString(),{filename:'exact-existing659-host.js'});session=await globalThis.WalkthuBasaltReactor.create({module,files});
  tape=openAbiTape(path.join(output,'actual-debug-prefix-abi-tape.jsonl'),{moduleSha256:plan.module.sha256,hostSha256:plan.host.sha256,files});log=fs.openSync(path.join(output,'actual-stdout.txt'),'wx');metrics=fs.openSync(path.join(output,'actual-step-metrics.jsonl'),'wx');errorLog=fs.openSync(path.join(output,'actual-stderr.txt'),'wx');let created=null;
  const call=input=>{tape.beforeCall(input);return session.call(input);};
  for(const input of parsed.calls){
   const response=call(input);if(input.action==='create'){if(response.status!=='created')throw Error('actual-created');created=finishPacket(input,response.handle);}
   if(input.action!=='pump')continue;
   if(response.status!=='emitted')throw Error('actual-emission');const i=report.completed_frames,d=response.diagnostic_output;assert.deepEqual(logical(d),logical(original[i].output));report.numerical_parity_matches++;
   const snapshot=session.snapshot(),stdout=snapshot.stdout;if(!stdout.startsWith(previousText)||Buffer.byteLength(stdout)>16*1024*1024)throw Error('bounded-contiguous-actual-stdout');const delta=stdout.slice(previousText.length);previousText=stdout;const logBytes=Buffer.from(delta);if(fs.writeSync(log,logBytes)!==logBytes.length)throw Error('persist-debug-stdout');
   const stderr=snapshot.stderr;if(!stderr.startsWith(previousErrorText)||Buffer.byteLength(stderr)>16*1024*1024)throw Error('bounded-contiguous-actual-stderr');const errorDelta=stderr.slice(previousErrorText.length);previousErrorText=stderr;const errorBytes=Buffer.from(errorDelta);if(fs.writeSync(errorLog,errorBytes)!==errorBytes.length)throw Error('persist-debug-stderr');const invalidIncrementWarnings=(errorDelta.match(/Still invalid inc after 3 iterations/g)??[]).length;
   const steps=parseDebugFrame(delta),finish=d.source_support_observer.optimizer_finish;if(finish){if(steps.length!==finish.iterations||steps.filter(s=>s.outcome!=='ACCEPTED').length!==finish.rejected_iterations)throw Error('actual-debug-observer-step-denominator');}else if(steps.length)throw Error('warmup-no-steps');
   const row={source_index:i,steps,actual_finish:finish};const data=JSON.stringify(row)+'\n';if(Buffer.byteLength(data)>1048576||fs.writeSync(metrics,data)!==Buffer.byteLength(data))throw Error('bounded-step-persistence');
   report.frames.push({source_index:i,actual_finish:finish,invalid_increment_warnings:invalidIncrementWarnings,...summarizeSteps(steps)});report.completed_frames++;save();if(report.completed_frames===310)break;
  }
  if(report.completed_frames!==310||!created)throw Error('fixed310-prefix-denominator');const finished=call(created);if(finished.status!=='finished')throw Error('actual-prefix-finish');report.status='completed-debug-causal-prefix';
 }catch(e){report.status='failed';report.error_type=e.name;report.failure_reason=/^[a-z0-9-]{1,100}$/.test(String(e.message))?e.message:'error-details-external-only';fs.writeFileSync(path.join(output,'failure-details-external.txt'),String(e.stack??e).slice(0,262144));}
 finally{
  if(session){try{const disposed=session.dispose();if(disposed.disposed!==true||disposed.state==='active')throw Error('actual-dispose');report.disposed=true;}catch(e){report.status='failed';report.cleanup_error=e.name;}}
  if(log!==null)fs.closeSync(log);if(errorLog!==null)fs.closeSync(errorLog);if(metrics!==null)fs.closeSync(metrics);if(tape){try{report.actual_tape=tape.close({status:report.status,hostRetirement:{disposed:report.disposed===true}});}catch(e){report.status='failed';report.tape_error=e.name;}}save();
 }
 return report;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const[planFile,method,output]=process.argv.slice(2);const r=await run(JSON.parse(fs.readFileSync(planFile)),method,output);console.log(JSON.stringify({status:r.status,method,completed_frames:r.completed_frames,numerical_parity_matches:r.numerical_parity_matches}));process.exitCode=r.status==='completed-debug-causal-prefix'?0:1;}
