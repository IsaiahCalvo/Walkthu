// SPDX-License-Identifier: MIT
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { causalSeparation, createSavedPublicDecoder, evaluateSchedule, SCHEDULES, summarize } from '/workspace/scratch/indoor-public-tracking-usability/experiments/public-tracking-usability/evaluator';
const [planFile, outputFile] = process.argv.slice(2);
const hash = (v: Buffer) => crypto.createHash('sha256').update(v).digest('hex');
function read(pin: {path: string; bytes: number; sha256: string}) {
  const stat = fs.lstatSync(pin.path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== pin.bytes || stat.size > 32*1024**2) throw Error('bounded-regular-input-identity');
  const bytes = fs.readFileSync(pin.path);
  if (hash(bytes) !== pin.sha256) throw Error('sealed-input-identity');
  return bytes;
}
const plan = JSON.parse(fs.readFileSync(planFile,'utf8'));
assert.equal(plan.protocol,'walkthu-grid32-node-post-only-plan/v1');
assert.deepEqual(plan.fixSchedules,SCHEDULES);
assert.equal(plan.GTRead,false); assert.equal(plan.estimatorRerun,false);
read(plan.sourcePublication);
const manifest=JSON.parse(read(plan.sourceManifest).toString());
assert.equal(manifest.profile.authority,plan.context.authority);
for(const key of ['frontend.wasm','backend.wasm','calibration.json','config.json'])assert.deepEqual(manifest.files[key],plan.artifacts[key]);
assert.equal(manifest.files['backend.wasm'].sha256,plan.context.owner.artifactSha256);
assert.equal(manifest.profile.resolution.join(','),'240,240');
assert.equal(manifest.profile.cameraModel,'ds');
const receipt = JSON.parse(read(plan.inputs.receipt).toString()), browser = JSON.parse(read(plan.inputs.browser).toString());
assert.equal(receipt.status,'failed'); assert.equal(receipt.kernel.GTRead,false); assert.equal(receipt.role,'Node-kernel-no-UI-or-WebView'); assert.equal(receipt.browser305,'UNEXECUTED');
assert.equal(receipt.cleanup.group_absent,true); assert.deepEqual(receipt.cleanup.remaining_owned,[]);
assert.equal(receipt.sourcePreGuard,true); assert.equal(receipt.sourcePostGuard,true); assert.equal(receipt.noNewOOM,true);
assert.equal(browser.status,'failed');
const bodies=Object.fromEntries(['nominal','prefix'].map(name=>[name,read(plan.cases[name].rows).toString('utf8')]));
const decoded: Record<string,ReturnType<ReturnType<typeof createSavedPublicDecoder>>[]> = {};
const result: Record<string,unknown> = {};
for (const name of ['nominal','prefix']) {
  const selection = plan.cases[name];
  assert.equal(browser.cases[name].completed,selection.queries);
  assert.equal(browser.cases[name].acknowledged,selection.queries);
  const body = bodies[name];
  assert(body.endsWith('\n'),'unfinished-JSONL-suffix');
  const lines = body.slice(0,-1).split('\n');
  assert.equal(lines.length,selection.queries);
  const decode = createSavedPublicDecoder(plan.context);
  decoded[name] = lines.map(line => { if(Buffer.byteLength(line)>1048576)throw Error('row-cap');return decode(JSON.parse(line)); });
  const samples = decoded[name], states: Record<string,number> = {}, reasons: Record<string,number> = {};
  for (const row of samples) { states[row.state]=(states[row.state]??0)+1;reasons[row.reason]=(reasons[row.reason]??0)+1; }
  result[name] = { queries:samples.length, candidateQueries:samples.filter(x=>x.candidate!==null).length,
    providerStateCounts:states,providerReasonCounts:reasons,independentlyRecomputedProviderResults:samples.length,
    separation:causalSeparation(samples),schedules:SCHEDULES.map(schedule=>summarize(samples,schedule)),
    sourceProvenance:{ exactDecodedSourceRecordsSha256:hash(Buffer.from(JSON.stringify(samples.map(s=>({index:s.index,targetNs:s.targetNs,availableNs:s.availableNs,source:s.source}))))),
      rawSourceAndBackendSteadyClocksRemainInPinnedExternalRows:true,replayClock:'authored receipt-only; delta of exact source ns',sourceToHostMapping:null } };
}
let prefixExact=0;
for(const schedule of SCHEDULES){
 const a=evaluateSchedule(decoded.nominal,schedule).records.slice(0,decoded.prefix.length),b=evaluateSchedule(decoded.prefix,schedule).records;
 assert.deepEqual(a,b,'actual-engine-causal-prefix');prefixExact+=b.length;
}
const fullRows=Object.fromEntries(['nominal','prefix'].map(n=>[n,bodies[n].trimEnd().split('\n').map(s=>JSON.parse(s))]));
const logical=(value:any):any=>Array.isArray(value)?value.map(logical):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).filter(([k])=>!['emission_steady_ns','receipt_steady_ns','emissionSteadyNs','receiptSteadyNs'].includes(k)).map(([k,v])=>[k,logical(v)])):value;
let logicalExact=0;for(let i=0;i<101;i++){const a=fullRows.nominal[i],b=fullRows.prefix[i];delete a.input.control;delete b.input.control;assert.deepEqual(logical(a),logical(b),'full-source-pixels-IMU-affine-output-provider-prefix');logicalExact++;}
const aggregate={logicalPostOnlyPrefix:{expected:101,exact:logicalExact,originalInStageComparison:'not-executed'},browser305:'UNEXECUTED',uiResponsiveness:'not-measured-no-UI-in-Node',protocol:'walkthu-public-tracking-usability-aggregate/v1',sourceStageStatus:'failed',sourceScope:plan.selection,
  GTRead:false,referencePositionsRead:false,estimatorRerun:false,syntheticTapsOnly:true,accuracy:null,physicalCorrectness:null,nativeQualified:false,
  numericalParity:'failed',geometricVerification:null,acquisitionFreshness:null,walkingHeading:null,
  originalFailedNodeAttemptAndUnexecutedFrozenCaseUnchanged:true,cases:result,
  causalEnginePrefix:{schedules:SCHEDULES.length,queriesPerSchedule:decoded.prefix.length,exact:prefixExact,expected:SCHEDULES.length*decoded.prefix.length},
  interpretation:'Synthetic map registration availability only. Fixed tap coordinates are not surveyed positions. No accuracy, latency, native, or walking qualification.'};
// Verify after parsing as well; no acquisition or byte mutation is permitted.
for(const key of ['receipt','browser'])read(plan.inputs[key]);
read(plan.sourcePublication);read(plan.sourceManifest);
for(const name of ['nominal','prefix'])read(plan.cases[name].rows);
fs.writeFileSync(outputFile,JSON.stringify(aggregate,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:'completed-causal-availability-evaluation',queries:{nominal:decoded.nominal.length,prefix:decoded.prefix.length},prefixExact,GTRead:false,estimatorRerun:false}));
