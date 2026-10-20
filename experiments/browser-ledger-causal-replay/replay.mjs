// SPDX-License-Identifier: MIT
// Replays captured authored inputs; never supplies observations to the viewer.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

const sha = body => crypto.createHash('sha256').update(body).digest('hex');
let ownedOutput = null;
const projectionKeys = ['id','kind','reason','owner','canConfirmCurrent','currentSource',
  'planState','tracking','conditionalPlan','metricScale','positionM','physicalUp',
  'walkingHeadingRad','calibrationQualified','hardwareQualified','sourceQualified',
  'provenance','diagnostics','requestSequenceDomains','numericalMap','selectedPhysicalLevel'];
const nullableKeys = new Set(['provenance','diagnostics','requestSequenceDomains','numericalMap','selectedPhysicalLevel']);
export function responseProjection(result) {
  return Object.fromEntries(projectionKeys.filter(k => k in result || nullableKeys.has(k))
    .map(k => [k, nullableKeys.has(k) ? result[k] ?? null : result[k]]));
}

export function replay({ledger,trace,decodeMessage,createRuntime,protocol,processingIdentity}) {
  assert.equal(ledger.schema,'walkthu-authored-worker-input-ledger/v1');
  assert.equal(ledger.scope,'authored-cloud-Canvas-only-never-customer-or-phone-traces');
  assert.equal(ledger.summary.complete,true);assert.equal(ledger.summary.sealed,true);
  assert.deepEqual(ledger.summary.failures,[]);assert.equal(ledger.summary.postThrows,0);
  assert.equal(ledger.entries.length,ledger.summary.attemptedMessages);
  assert.equal(ledger.entries.length,ledger.summary.capturedMessages);
  assert.equal(ledger.entries.length,ledger.summary.normalPostReturns);
  assert.equal(ledger.boundary.cleanupTailQualified,true);
  assert.equal(ledger.boundary.activeGaugeWorkersAtSeal,0);
  assert.equal(trace.overflow,false);assert.deepEqual(trace.violations,[]);
  const requests = new Map(), responses = new Map();
  for (const row of trace.rows) {
    if (!['request','response'].includes(row.direction)) continue;
    const table = row.direction === 'request' ? requests : responses;
    const key = JSON.stringify([row.worker,row.id]);
    assert(!table.has(key),'duplicate request/response join');table.set(key,row);
  }
  const runtimes = new Map(), stopped = new Map(), joined = new Set();
  const output = [], reasons = {}, phases = {}, opCounts = {};
  let compared = 0, excludedAfterConfirmation = 0, unmatchedTerminalPosts = 0, excludedAfterMissingResponse = 0;
  for (let i = 0; i < ledger.entries.length; i++) {
    const entry = ledger.entries[i];assert.equal(entry.sequence,i+1);
    assert.equal(entry.postOutcome.state,'returned');
    const args = decodeMessage(entry.callArguments);assert(Array.isArray(args));
    const message = args[0];assert.equal(message.protocol,protocol);
    const key = JSON.stringify([entry.worker,message.id]);
    assert(!joined.has(key),'duplicate captured request');joined.add(key);
    const request = requests.get(key);assert(request,'captured post has no request trace');
    assert.equal(request.op,message.op);assert.deepEqual(request.owner,message.owner);
    if (message.op === 'frame') {
      assert.deepEqual(request.frame,message.frame);
      assert.equal(request.featureState,message.observations.state);
      assert.equal(request.featureCount,message.observations.observations.length);
    }
    if (message.op === 'init') {
      assert(!runtimes.has(entry.worker),'repeated init for worker');
      assert.equal(message.processingImplementationSha256,processingIdentity);
      assert.deepEqual(request.source,message.source);
      // Confirmation times are intentionally not replayed. No geometry uses now.
      runtimes.set(entry.worker,createRuntime({now:() => 0}));
    }
    assert(runtimes.has(entry.worker),'worker must start with init');
    if (message.op === 'confirm' && !stopped.has(entry.worker)) stopped.set(entry.worker,'confirmation');
    if (stopped.has(entry.worker)) {
      if(stopped.get(entry.worker)==='confirmation')excludedAfterConfirmation++;else excludedAfterMissingResponse++;
      continue;
    }
    const actual = responses.get(key);
    // A successful post is not proof that a subsequently terminated Worker ran it.
    if (!actual) {unmatchedTerminalPosts++;stopped.set(entry.worker,'missing-response');continue;}
    const result = runtimes.get(entry.worker).accept(message);
    assert.deepEqual(responseProjection(result),responseProjection(actual),
      'unchanged runtime differs from actual recorded response');
    compared++;reasons[result.reason] = (reasons[result.reason] ?? 0)+1;
    const phase = result.tracking?.phase ?? 'no-current-tracking';
    phases[phase] = (phases[phase] ?? 0)+1;opCounts[message.op] = (opCounts[message.op] ?? 0)+1;
    output.push({worker:entry.worker,inputSequence:entry.sequence,result});
  }
  assert.equal(joined.size,requests.size,'every traced request must have a captured post');
  return {raw:output,safe:{schema:'walkthu-authored-worker-causal-replay/v1',
    compared,workers:runtimes.size,capturedPosts:ledger.entries.length,
    excludedAfterConfirmation,unmatchedTerminalPosts,excludedAfterMissingResponse,opCounts,reasons,phases,
    exactRecordedResponseProjection:true,confirmationClockParity:false,
    numericalInputs:'complete original captured argument graph; no pixel or pose injection',
    evidenceLimits:['Authored Canvas input only; no phone or physical accuracy qualification.',
      'Each Worker stops before its first confirmation or missing response.',
      'Exact comparison covers fields actually retained by H10, not omitted Worker fields.',
      'Execution timing and browser confirmation age are outside this replay.']}};
}

function boundedJson(filename,cap) {
  const stat = fs.statSync(filename);assert(stat.isFile() && stat.size <= cap,'input file cap');
  const body = fs.readFileSync(filename);return {value:JSON.parse(body),sha256:sha(body),bytes:body.length};
}
async function main() {
  const [rootArg,ledgerPath,tracePath,outputArg] = process.argv.slice(2);
  assert(rootArg && ledgerPath && tracePath && outputArg,'source-root ledger trace NEW-output-directory required');
  const root = path.resolve(rootArg), output = path.resolve(outputArg);
  for (const repository of [root,new URL('../../',import.meta.url).pathname]) {
    const relative = path.relative(repository,output);
    assert(relative.startsWith('..'+path.sep) || path.isAbsolute(relative),'raw output must stay outside source repositories');
  }
  assert(!fs.existsSync(output),'never overwrite output');fs.mkdirSync(output);ownedOutput=output;
  const gauge = path.join(root,'apps/web/src/components/viewer/indoor-tracking/browser-gauge');
  const codec = path.join(root,'docs/research/browser-gauge-actual-viewer/harness-v10/input-ledger.cjs');
  const inputs = [path.join(gauge,'runtime.mjs'),path.join(gauge,'protocol.mjs'),path.join(gauge,'processing-id.mjs'),codec];
  function collect(dir) {for (const item of fs.readdirSync(dir,{withFileTypes:true})) {
    const p=path.join(dir,item.name);if(item.isDirectory())collect(p);else if(/\.(mjs|cjs)$/.test(item.name))inputs.push(p);
  }}
  collect(path.join(gauge,'kernel'));
  inputs.push(path.join(root,'experiments/ordinal-monocular-vo/vendor/jsfeat-linalg.cjs'),
    path.join(root,'experiments/visual-features/vendor/jsfeat-selected.cjs'),new URL(import.meta.url).pathname);
  const pins = [...new Set(inputs)].map(p=>({path:p,sha256:sha(fs.readFileSync(p))}));
  const ledger = boundedJson(ledgerPath,32*1024*1024),trace = boundedJson(tracePath,32*1024*1024);
  const {decodeMessage}=createRequire(import.meta.url)(codec);
  const {createBrowserGaugeRuntime,BROWSER_GAUGE_PROTOCOL}=await import(pathToFileURL(path.join(gauge,'runtime.mjs')));
  const {BROWSER_KERNEL_SHA256}=await import(pathToFileURL(path.join(gauge,'processing-id.mjs')));
  const result = replay({ledger:ledger.value,trace:trace.value,decodeMessage,
    createRuntime:createBrowserGaugeRuntime,protocol:BROWSER_GAUGE_PROTOCOL,processingIdentity:BROWSER_KERNEL_SHA256});
  for(const pin of pins)assert.equal(sha(fs.readFileSync(pin.path)),pin.sha256,'source held');
  assert.equal(sha(fs.readFileSync(ledgerPath)),ledger.sha256);assert.equal(sha(fs.readFileSync(tracePath)),trace.sha256);
  fs.writeFileSync(path.join(output,'raw-replay.json'),JSON.stringify(result.raw)+'\n');
  fs.writeFileSync(path.join(output,'source-pins.json'),JSON.stringify(pins,null,2)+'\n');
  const safe={...result.safe,ledgerSha256:ledger.sha256,traceSha256:trace.sha256,
    processingIdentity:BROWSER_KERNEL_SHA256,sourcePins:pins.length,sourcePinsHeld:true,
    rawReplaySha256:sha(fs.readFileSync(path.join(output,'raw-replay.json')))};
  fs.writeFileSync(path.join(output,'safe-result.json'),JSON.stringify(safe,null,2)+'\n');
  process.stdout.write(JSON.stringify(safe)+'\n');
}
if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  main().catch(error=>{console.error(error.name+': causal replay failed; inspect retained local error');
    if(ownedOutput)fs.writeFileSync(path.join(ownedOutput,'error.txt'),String(error.stack)+'\n',{flag:'wx'});process.exitCode=1;});
}
