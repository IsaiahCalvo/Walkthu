// Original MIT. FUTURE LEASE ONLY. A real Chromium iframe/Worker + unchanged JSfeat/Basalt smoke check.
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { createLedger } = require('./trace.cjs');
const { runIndependentCases } = require('./cases.cjs');
const { open: openStream, counts } = require('./stream.cjs');
const {serve} = require('./assets.cjs');
const {createOwner} = require('./browser-processes.cjs');
const HERE = __dirname;
const selectedCounts = counts; if(process.argv.length!==4)throw Error('fixed-four-cases-required');
const {createJournal}=require('./journal.cjs');
const {updateSummary}=require('./summary.cjs');
const {persistBatch}=require('./trace-batches.cjs');
if (HERE !== '/workspace/scratch/indoor-go-webview-vio-bridge/experiments/native-worker-vio/public-observer-check') throw Error('reviewed-isolated-execution-tree-required');
const digest = b => crypto.createHash('sha256').update(b).digest('hex');
function read(file, cap) {
  const stat = fs.lstatSync(file); if (!stat.isFile() || stat.size > cap) throw Error('input-file-type-or-cap');
  return fs.readFileSync(file);
}
function verify(pins) {
  for (const p of [...pins.sources, ...pins.runtimeArtifacts]) {
    const file = p.path.startsWith('/') ? p.path : path.resolve(HERE, p.path);
    const bytes = read(file, p.bytes);
    if (bytes.length !== p.bytes || digest(bytes) !== p.sha256) throw Error('frozen-input-mismatch:' + p.path);
  }
}
async function main() {
  const folder = process.argv[2];
  if (!folder || !path.resolve(folder).startsWith('/workspace/scratch/native-worker-vio-external/public-observer/runs/')) throw Error('supervised-fresh-output-required');
  const receiptPath = path.join(folder, 'browser.json');
  if (fs.existsSync(receiptPath)) throw Error('fresh-browser-receipt-required');
  const result = { status: 'pending', cases: Object.fromEntries(Object.entries(selectedCounts).map(([k, n]) => [k, { status: 'not-executed', expectedFrames: n,traceCollection:{status:'not-started',accepted:null,durable:0} }])),
    expectedFrames: Object.values(selectedCounts).reduce((a, b) => a + b, 0), groundTruthRead: false, sourceRole: 'unqualified-source', prefixComparison: selectedCounts.nominal ? { status: 'not-executed', expected: 60 } : { status: 'not-applicable-negative-only', noNewPrefixComparison: true }, nativeQualifiedPositions: 0, runtime: 'Chromium-simulated-WebView-string-channel-not-physical-WKWebView' };
  const save = () => fs.writeFileSync(receiptPath, JSON.stringify(result, null, 2) + '\n'); save();
  const journal=createJournal(path.join(folder,'phases.jsonl'));
  const phase=(stage,fields={})=>journal.record(stage,fields);
  phase('node-start',{status:'started'});
  const bounded=async(stage,ms,work)=>{phase(stage+'-begin',{deadlineMs:ms});let timer;try{return await Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(stage+'-deadline')),ms);})]);}finally{clearTimeout(timer);phase(stage+'-end');}};
  let browser, context, stream, server, processOwner, pins, activeCase = null, requests = 0; const errors = [];
  const ledger = createLedger(), tracePath = path.join(folder, 'trace.jsonl');
  let traceFailure = null;
  try {
    const freeze = read(path.join(HERE, 'source-pins.json'), 262144);
    if (digest(freeze) !== process.argv[3]) throw Error('reviewed-freeze-required');
    result.freezeSha256 = process.argv[3]; pins = JSON.parse(freeze); verify(pins); phase('initial-source-guards-end');
    const tmp = path.join(folder, 'browser-tmp'); fs.mkdirSync(tmp); process.env.TMPDIR = tmp;
    const { chromium } = require('/workspace/Survey/node_modules/playwright');
    const esbuild = require('/workspace/Walkthu/node_modules/esbuild');
    const bundled = esbuild.buildSync({ entryPoints: [path.join(HERE, 'entry.mjs')], bundle: true, write: false,
      format: 'iife', globalName: 'GoBridgeProbe', target: 'es2022', legalComments: 'inline' }).outputFiles[0].contents;
    if (bundled.length > 1024 * 1024) throw Error('frontend-bundle-cap');
    fs.writeFileSync(path.join(folder, 'frontend.js'), bundled);
    const workerBuild = esbuild.buildSync({ entryPoints: [path.join(HERE, 'worker-runtime.mjs')], bundle: true, write: false,
      format: 'iife', target: 'es2022', legalComments: 'inline', metafile: true,
      alias: {'walkthu-wasi-shim': '/workspace/scratch/basalt-vio-browser-external/source/src/index.ts','walkthu-basalt-provider-state':pins.provider_source_binding} });
    const workerFrontend = workerBuild.outputFiles[0].contents;
    if (workerFrontend.length > 1024 * 1024) throw Error('worker-runtime-bundle-cap');
    const declared = new Set(pins.sources.map(p => fs.realpathSync(p.path.startsWith('/') ? p.path : path.resolve(HERE, p.path))));
    for (const name of Object.keys(workerBuild.metafile.inputs)) if (!declared.has(fs.realpathSync(path.resolve(name)))) throw Error('unfrozen-transitive-worker-input:' + name);
    fs.writeFileSync(path.join(folder, 'worker-runtime.js'), workerFrontend);
    result.workerRuntimeBundle = {bytes: workerFrontend.length, sha256: digest(workerFrontend)};
    result.frontendBundle = {bytes: bundled.length, sha256: digest(bundled)};
    const runtime = Object.fromEntries(pins.runtimeArtifacts.map(p => [p.role, p]));
    const module = read(runtime.module.path, 64 * 1024 * 1024);
    const { execFileSync } = require('node:child_process');
    const transformedCalibration = execFileSync('/workspace/scratch/rgbd-odometry-venv/bin/python', ['-c', "from pathlib import Path;import json;from producer import calibration;print(json.dumps(calibration(json.loads(Path(__import__('sys').argv[1]).read_text())),allow_nan=False))", runtime.calibrationShape.path], { cwd: HERE, timeout: 5000, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }, maxBuffer: 131072 }).toString();
    const files = { 'calibration.json': transformedCalibration, 'config.json': read(runtime.config.path, 1024 * 1024).toString('utf8') };
    fs.writeFileSync(path.join(folder, 'provided-q2-calibration.json'), transformedCalibration);
    result.calibrationAuthority = 'provided-offline-TUMVI-DS-extrinsics-q2BOX-identity-exported-IMU-affine-no-phone-authority';
    server = await serve({module, entry: Buffer.from(bundled), worker: Buffer.from(workerFrontend),
      contract: read(path.resolve(HERE, '../../go-vio-runtime/contract.cjs'),65536), bridge: read(path.resolve(HERE, '../../go-webview-vio-bridge/bridge.cjs'),65536),
      trace: read(path.join(HERE,'trace.cjs'),65536), cases: read(path.join(HERE,'cases.cjs'),65536),traceBatches:read(path.join(HERE,'trace-batches.cjs'),65536)},folder);
    result.assetAuthority = {origin: server.origin, moduleBytes: module.length, moduleSha256: digest(module), delivery: 'real-loopback-HTTP-standard-Worker-fetch-no-interception-fulfillment'};
    const allPassed = await runIndependentCases({
      names: Object.keys(selectedCounts),
      record(name, value) { Object.assign(result.cases[name], value); save(); if(value.status==='started')phase('case-start',{case:name,expectedFrames:counts[name],dispatchedFrames:0,completedFrames:0,status:'started'}); },
      async run(name) {
      activeCase = name; processOwner = createOwner();
      phase('producer-preload-begin',{case:name});stream=openStream(name,folder,(stage,fields)=>phase(stage,{case:name,...fields}));processOwner.sample();
      let firstPacket=await bounded('producer-first-packet',5000,()=>stream.next());
      result.cases[name].producerPreprocessingOutsidePagePulse=true; save();
      phase('producer-preload-end',{case:name,pid:stream.pid});
      phase('browser-launch-begin',{case:name});
      browser = await chromium.launch({ headless: true, timeout:15000, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disk-cache-size=1048576', '--media-cache-size=1048576'] });
      phase('browser-launch-end',{case:name}); result.browserVersion = browser.version(); processOwner.sample();
      phase('page-setup-begin',{case:name});context = await browser.newContext();
      phase('browser-context-ready',{case:name});
        const page = await context.newPage();
      let traceDurable=0;
      await page.exposeFunction('__bridgeTraceBatch', packet => {
        try {
          phase('trace-batch-persist-begin',{case:name,frameOrdinal:traceDurable});
          const receipt=persistBatch(packet,{expectedOrdinal:traceDurable,acceptEvent:raw=>{if(raw.case!==name)throw Error('current-trace-case-required');return ledger.accept(raw);},write:text=>fs.appendFileSync(tracePath,text)});
          traceDurable+=receipt.count;const c=result.cases[name],last=JSON.parse(packet.rows.at(-1));
          for(const row of packet.rows){const event=JSON.parse(row);if(event.heartbeat)c.uiHeartbeatLast=event.heartbeat;}
          c.progress=ledger.snapshot();c.lastTransaction=last.transaction;c.lastStage=last.stage;c.persistedTraceEvents=traceDurable;c.traceCollection={status:'prefix-persisted-live-buffer-unknown',accepted:null,durable:traceDurable};save();
          phase('trace-batch-persist-end',{case:name,frameOrdinal:receipt.firstOrdinal,guardedBytes:Buffer.byteLength(JSON.stringify(packet))});
          return receipt;
        }catch(error){traceFailure=String(error.message||error);throw error;}
      });
      await context.route('**/*', route => { const u=new URL(route.request().url()); if(u.origin===server.origin&&server.allowedPaths.includes(u.pathname)&&!u.search&&route.request().method()==='GET') return route.continue(); requests++; return route.abort(); });
      page.on('pageerror', e => errors.push(String(e.message).slice(0, 300)));
      await page.goto(server.origin+'/page.html',{timeout:5000}); phase('page-ready',{case:name}); processOwner.sample();

      let dispatched=0,completed=0;
      await page.exposeFunction('__nextPublicFrame', async () => {phase('source-packet-begin',{case:name,frameOrdinal:dispatched});const packet=firstPacket??await stream.next();firstPacket=null;dispatched++;Object.assign(result.cases[name],{dispatchedFrames:dispatched,completedFrames:completed});save();phase('source-packet-ready',{case:name,dispatchedFrames:dispatched,completedFrames:completed});return packet;});
      await page.exposeFunction('__processingAck', () => {stream.acknowledge();completed++;Object.assign(result.cases[name],{dispatchedFrames:dispatched,completedFrames:completed});save();phase('processing-ack',{case:name,dispatchedFrames:dispatched,completedFrames:completed});});
      let rawRecords = 0;
      await page.exposeFunction('__publicDiagnostic', raw => {
        phase('diagnostic-persist-begin',{case:name,frameOrdinal:rawRecords});phase('diagnostic-parse-begin',{case:name,frameOrdinal:rawRecords});
        if(typeof raw!=='string')throw Error('owned-serialized-diagnostic-required');const encoded=raw;raw=JSON.parse(encoded);
        phase('diagnostic-parse-end',{case:name,frameOrdinal:rawRecords,guardedBytes:Buffer.byteLength(encoded)});if (Buffer.byteLength(encoded) > 1048576 || rawRecords >= counts[name]) throw Error('raw-diagnostic-cap');
        if (raw.source_camera_index !== rawRecords || typeof raw.source_ns !== 'string' || !Array.isArray(raw.features) || raw.features.length > 80) throw Error('raw-diagnostic-order');
        const rawPath=path.join(folder,name+'-raw.jsonl');if((fs.existsSync(rawPath)?fs.statSync(rawPath).size:0)+Buffer.byteLength(encoded)+1>33554432)throw Error('external-row-file-cap');phase('diagnostic-file-begin',{case:name,frameOrdinal:rawRecords});fs.appendFileSync(rawPath,encoded+'\n');phase('diagnostic-file-end',{case:name,frameOrdinal:rawRecords});rawRecords++;result.cases[name].retainedRawRecords=rawRecords;result.cases[name].sourceSummary=updateSummary(result.cases[name].sourceSummary,raw);save();phase('diagnostic-persist-end',{case:name,frameOrdinal:rawRecords-1});
      });
      phase('page-setup-end',{case:name});const aggregate = await page.evaluate(async ({ name, origin, moduleBytes, moduleSha256, files }) => {
        const iframe = document.createElement('iframe'); iframe.src = origin + '/frame.html';
        let endpoint, sender, pending = null, timer, onmessage, footerResolve, footerReject;
        let iframeTraceCount = 0, footerAcknowledged = false;
        const returnedAggregate = { status: 'pending', cleanupWitness: false };
        const traceBatches=GoTraceBatches.createBatcher(packet=>window.__bridgeTraceBatch(packet));
        const barrier = GoBridgeTrace.createBarrier(raw => traceBatches.append(raw));
        let transaction = null, heartbeat = null, phase = 'setup';
        const trace = (stage, fields = {}) => barrier.submit({ case: name, stage, transaction, rpc: null, action: null, status: null,
          realm: 'page', nowMs: performance.now(), timeOrigin: performance.timeOrigin, ...fields });
        const heartbeatClock = GoWorkerCases.createHeartbeat(performance.now());
        heartbeat = setInterval(() => {
          try { const now = performance.now(), value = heartbeatClock.sample(now, phase); void trace('ui-heartbeat', { nowMs: now, heartbeat: value }); }
          catch (error) { clearInterval(heartbeat); barrier.recordFailure(error); }
        }, 100);
        const setPhase = value => { phase = value; void trace('ui-phase-' + value); };
        try {
        await trace('case-start');
        await trace('ui-heartbeat-start', { nowMs: heartbeatClock.snapshot().startNowMs });
        await trace('ui-phase-setup');
        await new Promise(resolve => { iframe.onload = resolve; document.body.append(iframe); });
        const sessionId = 'public-room1-' + name, epoch = 'room1-author-export-1';
        sender = GoWebViewVioBridge.v2.createSender({ sessionId, epoch, nowMs: () => performance.now(),
          postText: text => { void trace('string-post-begin'); iframe.contentWindow.postMessage(text, '*'); void trace('string-post-end'); } });
        onmessage = event => {
          if (event.source !== iframe.contentWindow || typeof event.data !== 'string') return;
          try {
            const message = JSON.parse(event.data), kind = message.kind;
            if (kind === 'probe-trace-v1') { iframeTraceCount++; void barrier.submit(message.event); return; }
            if (kind === 'probe-trace-footer-v1') {
              if (!footerResolve || !Number.isSafeInteger(message.traceCount) || message.traceCount < 0 || message.traceCount > 8192 || message.traceCount !== iframeTraceCount) throw Error('trace-footer-count-or-state');
              const resolve = footerResolve; footerResolve = null; footerAcknowledged = true; resolve(); return;
            }
            if (kind === 'go-vio-bridge-ack-v2') { void trace('transport-ack-received'); sender.acknowledge(event.data); }
            else if (kind === 'go-vio-bridge-completion-v2') {
              void trace('frontend-completion-received'); const c = sender.complete(event.data); const p = pending; pending = null; clearTimeout(timer); p.resolve(c);
            } else throw Error('endpoint-failure');
          } catch (error) { barrier.recordFailure(error); if (pending) { pending.reject(error); pending = null; clearTimeout(timer); } if (footerReject) footerReject(error); sender.close(); }
        };
        addEventListener('message', onmessage);
        setPhase('init');
        endpoint = await iframe.contentWindow.GoBridgeProbe.createEndpoint({ workerUrl: origin+'/worker.js', moduleUrl: origin+'/reactor.wasm', moduleBytes, moduleSha256, files, sessionId, epoch, caseName: name, onDiagnostic: raw => window.__publicDiagnostic(raw) });
        setPhase('ready');await traceBatches.flushThrough();
        const count = name === 'nominal' ? 121 : name === 'prefix' ? 60 : name === 'empty' ? 1 : 2;
          for (let sequence = 0; sequence < count; sequence++) {
            transaction = sequence; setPhase('fixture'); void trace('fixture-preparation-begin');
            const packet = await window.__nextPublicFrame();
            void trace('fixture-preparation-end'); setPhase('processing');
            await new Promise((resolve, reject) => { pending = { resolve, reject }; timer = setTimeout(() => {
              void trace('transaction-timeout', { status: 'error' }); sender.close(); endpoint.retire(); pending = null; reject(Error('bridge-transaction-timeout-reset-required'));
            }, 1001); try { sender.send(packet); } catch (e) { clearTimeout(timer); pending = null; reject(e); } });
            setPhase('research-drain');await endpoint.drainDiagnostic(sequence);setPhase('source-ack');await traceBatches.flushThrough();
            await window.__processingAck();setPhase('ready');
          }
          const out = JSON.parse(JSON.stringify(endpoint.totals));
          Object.assign(returnedAggregate, out);
          out.uiHeartbeat = { intervalMs: 100, ...heartbeatClock.snapshot() };
          returnedAggregate.uiHeartbeat = out.uiHeartbeat;
          if (GoWorkerCases.violatesHeartbeat(out.uiHeartbeat)) throw Error('ui-heartbeat-delay');
          if (out.frames !== count || out.transportReceipts !== count || out.completions !== count || out.emitted !== (name === 'empty' ? 0 : name === 'frozen' ? 1 : count)) throw Error('frame-denominator');
          if (['nominal', 'prefix'].includes(name) && out.frontendStates.length !== count) throw Error('nominal-frontend-control');
          if (name === 'empty' && (out.frontendStates[0].observations !== 0 || !out.frontendStates[0].sourceRejected)) throw Error('empty-control');
          if (name === 'frozen' && (out.frontendStates[1].reason !== 'repeated-pixels-capture-freshness-unknown' || !out.frontendStates[1].sourceRejected)) throw Error('frozen-control');
          await trace('case-end'); returnedAggregate.status = 'passed';
        } catch (error) { returnedAggregate.status = 'failed'; returnedAggregate.primaryReason = String(error.message || error).slice(0, 400); returnedAggregate.reason = returnedAggregate.primaryReason; returnedAggregate.initializationLifecycle = error.lifecycle ?? null; endpoint ??= error.retiredEndpoint ?? null;
        } finally { try { if (endpoint) Object.assign(returnedAggregate, JSON.parse(JSON.stringify(endpoint.totals)));
          setPhase('cleanup');clearTimeout(timer);sender?.close();
          // Persist the observed pre-stop prefix while the unchanged real pulse is still active.
          try{await traceBatches.flushThrough();}finally{if(heartbeat!==null)clearInterval(heartbeat);}
          try {
            if (endpoint) {
              try { await endpoint.dispose(); returnedAggregate.hostRetirement = endpoint.totals.hostRetirement; returnedAggregate.workerLifecycle = endpoint.lifecycle(); } finally {
                await new Promise((resolve, reject) => {
                  const footerTimer = setTimeout(() => reject(Error('trace-footer-timeout')), 900);
                  footerResolve = () => { clearTimeout(footerTimer); resolve(); };
                  footerReject = error => { clearTimeout(footerTimer); reject(error); };
                  endpoint.flushTrace();
                });
              }
            }
          } finally {
            try { const flushed = await barrier.sealAndDrain();const batched=await traceBatches.sealAndDrain();
              returnedAggregate.traceFlush = { ...flushed, iframeTraceCount, footerAcknowledged,batches:batched,meaning:'all trace metadata accepted and Node file-persisted; no acquisition/backend-consumption authority' };
              returnedAggregate.cleanupWitness = footerAcknowledged && flushed.pending === 0 && (returnedAggregate.hostRetirement?.workerTerminationRequired === true || returnedAggregate.workerLifecycle?.retired === true && returnedAggregate.workerLifecycle?.terminated === true && returnedAggregate.workerLifecycle?.handlersDetached === true && returnedAggregate.workerLifecycle?.listenerPending === false && returnedAggregate.workerLifecycle?.listenerDetached === true && returnedAggregate.workerLifecycle?.diagnostic?.pendingOrdinal === null && returnedAggregate.workerLifecycle?.diagnostic?.active === false);
            } finally {
              if (onmessage) removeEventListener('message', onmessage); iframe.remove();
              returnedAggregate.iframeRemoved = !iframe.isConnected;
              returnedAggregate.uiHeartbeat = { intervalMs: 100, ...heartbeatClock.snapshot() };
              returnedAggregate.cleanupWitness = returnedAggregate.cleanupWitness && returnedAggregate.iframeRemoved;
            }
          } } catch (error) { returnedAggregate.status='failed'; returnedAggregate.cleanupReason=String(error.message||error).slice(0,400); returnedAggregate.reason ||= returnedAggregate.cleanupReason; returnedAggregate.cleanupWitness=false; } }
        returnedAggregate.traceCollection={...traceBatches.snapshot(),status:traceBatches.snapshot().sealed&&traceBatches.snapshot().durable===traceBatches.snapshot().accepted?'all-persisted-sealed':'incomplete'};
        // Timer is stopped and the final snapshot includes samples during awaited case-end telemetry.
        if (GoWorkerCases.violatesHeartbeat(returnedAggregate.uiHeartbeat)) {
          returnedAggregate.status = 'failed'; returnedAggregate.reason ||= 'ui-heartbeat-delay';
        }
        return returnedAggregate;
      }, { name, origin: server.origin, moduleBytes: module.length, moduleSha256: digest(module), files });
      phase('page-case-returned',{case:name,status:aggregate.status,completedFrames:completed});
      if (stream && aggregate.frames === counts[name]) aggregate.producer = await stream.finish();
      return aggregate;
      },
      async cleanup(_name, value) {
        phase('case-cleanup-begin',{case:_name});
        if (stream) { value.producerCleanup = await stream.close(); stream = null; }
        if (context) { await context.close(); context = null; value.contextClosed = true; }
        else value.contextClosed = false;
        if (browser) { processOwner?.sample(); await browser.close(); value.browserDisconnected = !browser.isConnected(); browser = null; }
        if (processOwner) { value.browserProcesses = await processOwner.close(); processOwner = null; }
        if (!value.cleanupWitness || !value.iframeRemoved || !value.contextClosed || !value.browserDisconnected || !value.browserProcesses?.liveAbsent) throw Error('case-cleanup-unproven');
        phase('case-cleanup-end',{case:_name,status:'passed'}); activeCase = null;
      },
      async guard() {
        phase('between-case-source-guards-begin');
        if (digest(read(path.join(HERE, 'source-pins.json'), 262144)) !== process.argv[3]) throw Error('between-case-freeze-mismatch');
        verify(pins);
        if (traceFailure || errors.length || requests) throw Error('between-case-trace-page-or-network-failure');phase('between-case-source-guards-end');
      }
    });
    result.networkRequests = requests; result.pageErrors = errors;
    if (requests || errors.length || traceFailure) throw Error('offline-page-or-trace-integrity'); verify(pins);
    phase('prefix-comparison-begin');result.prefixComparison = selectedCounts.nominal ? require('./compare.cjs').compare(folder) : { status: 'not-applicable-negative-only', passed: true, noNewPrefixComparison: true };
    phase('prefix-comparison-end',{status:result.prefixComparison.passed?'passed':'failed'});result.status = allPassed && result.prefixComparison.passed ? 'passed' : 'failed';
    if (!allPassed || !result.prefixComparison.passed) result.reason = 'one-or-more-fixed-cases-failed';
  } catch (error) { result.status = 'failed'; result.reason = String(error.message || error).slice(0, 400);
    if (activeCase) { const c=result.cases[activeCase]; c.status='failed'; c.primaryReason??=c.reason??result.reason; c.reason??=result.reason; c.terminalReason=result.reason; }
  } finally {
    try { if (stream) await stream.close(); if (context) await context.close(); if (browser) await browser.close(); if(processOwner) { result.finalBrowserProcesses = await processOwner.close(); processOwner=null; if(!result.finalBrowserProcesses.liveAbsent)throw Error('live-browser-descendants'); } if(server) { result.assetRequests=server.snapshot(); await server.close(); server=null; } result.browserClosed = true; } catch (e) { result.status = 'failed'; result.cleanupError = String(e.message).slice(0, 300); }
    try { phase('final-source-guards-begin');if (pins) { if (digest(read(path.join(HERE, 'source-pins.json'), 262144)) !== process.argv[3]) throw Error('post-freeze-mismatch'); verify(pins); result.finalGuards = 'passed';phase('final-source-guards-end'); } else result.finalGuards = 'not-loaded'; }
    catch (e) { result.status = 'failed'; result.finalGuards = 'failed'; result.guardError = String(e.message).slice(0, 300); }
    result.networkRequests = requests; result.pageErrors = errors;
    if (traceFailure || errors.length || requests) { result.status = 'failed'; result.finalTraceIntegrity = 'failed'; } else result.finalTraceIntegrity = 'passed';
    result.trace = { ...ledger.snapshot(), failure: traceFailure, instrumentationMayPerturbTiming: true };phase('node-terminal',{status:result.status});result.phaseJournal=journal.snapshot();journal.close();
    const times=fs.readFileSync(path.join(folder,'phases.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
    result.nodePhaseCharges={realm:'node',timeOriginMs:performance.timeOrigin,overlappingCategoriesMustNotBeSummed:true,totalNodeMs:times.at(-1).nowMs-times[0].nowMs,phases:{}};
    for(const name of ['producer-preload','producer-first-packet','browser-launch','page-setup','image-base64','source-wire-encode','source-identity-persist','diagnostic-parse','diagnostic-file','diagnostic-persist','trace-batch-persist','case-cleanup','between-case-source-guards','final-source-guards']){const starts=new Map(),durations=[];let missingBegin=0;for(const event of times){const key=(event.case??'global')+':'+(event.frameOrdinal??'phase');if(event.stage===name+'-begin')starts.set(key,event);else if(event.stage===name+'-end'){const begin=starts.get(key);if(!begin){missingBegin++;continue;}if(event.timeOriginMs!==begin.timeOriginMs||event.nowMs<begin.nowMs)throw Error('node-phase-clock-provenance');durations.push(event.nowMs-begin.nowMs);starts.delete(key);}}result.nodePhaseCharges.phases[name]={completedPairs:durations.length,sumMs:durations.length?durations.reduce((a,b)=>a+b,0):null,maximumMs:durations.length?Math.max(...durations):null,unfinishedBegins:starts.size,missingBegins:missingBegin};}
    const first=times.find(v=>v.stage==='node-start'),initial=times.find(v=>v.stage==='initial-source-guards-end');result.nodePhaseCharges.initialSourceGuardsMs=first&&initial?initial.nowMs-first.nowMs:null;save();
  }
  if (result.status !== 'passed') throw Error(result.reason || result.cleanupError || result.guardError || 'browser-attempt-failed');
}
main().catch(error => { process.stderr.write(String(error.message || error) + '\n'); process.exitCode = 1; });
