// Original MIT. FUTURE LEASE ONLY. A real Chromium iframe/Worker + unchanged JSfeat/Basalt smoke check.
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { createLedger } = require('./worker-trace.cjs');
const { runIndependentCases } = require('./worker-cases.cjs');
const HERE = __dirname;
if (HERE !== '/workspace/scratch/indoor-go-webview-vio-bridge/experiments/go-webview-vio-bridge') throw Error('reviewed-isolated-execution-tree-required');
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
  if (!folder || !path.resolve(folder).startsWith('/workspace/scratch/go-webview-vio-bridge-external/runs/')) throw Error('supervised-fresh-output-required');
  const receiptPath = path.join(folder, 'browser.json');
  if (fs.existsSync(receiptPath)) throw Error('fresh-browser-receipt-required');
  const result = { status: 'pending', cases: Object.fromEntries(Object.entries({ nominal: 3, empty: 1, frozen: 2 }).map(([k, n]) => [k, { status: 'not-executed', expectedFrames: n }])),
    expectedFrames: 6, nativeQualifiedPositions: 0, runtime: 'Chromium-simulated-WebView-string-channel-not-physical-WKWebView' };
  const save = () => fs.writeFileSync(receiptPath, JSON.stringify(result, null, 2) + '\n'); save();
  let browser, context, pins, activeCase = null, requests = 0; const errors = [];
  const ledger = createLedger(), tracePath = path.join(folder, 'trace.jsonl');
  let traceFailure = null;
  try {
    const freeze = read(path.join(HERE, 'worker-pins.json'), 262144);
    if (digest(freeze) !== process.argv[3]) throw Error('reviewed-freeze-required');
    result.freezeSha256 = process.argv[3]; pins = JSON.parse(freeze); verify(pins);
    const tmp = path.join(folder, 'browser-tmp'); fs.mkdirSync(tmp); process.env.TMPDIR = tmp;
    const { chromium } = require('/workspace/Survey/node_modules/playwright');
    const esbuild = require('/workspace/Walkthu/node_modules/esbuild');
    const bundled = esbuild.buildSync({ entryPoints: [path.join(HERE, 'worker-entry.mjs')], bundle: true, write: false,
      format: 'iife', globalName: 'GoBridgeProbe', target: 'es2022', legalComments: 'inline' }).outputFiles[0].contents;
    if (bundled.length > 1024 * 1024) throw Error('frontend-bundle-cap');
    fs.writeFileSync(path.join(folder, 'frontend.js'), bundled);
    const workerFrontend = esbuild.buildSync({ entryPoints: [path.join(HERE, 'worker-kernel.mjs')], bundle: true, write: false,
      format: 'iife', globalName: 'GoWorkerPipeline', target: 'es2022', legalComments: 'inline' }).outputFiles[0].contents;
    if (workerFrontend.length > 1024 * 1024) throw Error('worker-frontend-bundle-cap');
    fs.writeFileSync(path.join(folder, 'worker-frontend.js'), workerFrontend);
    result.workerFrontendBundle = { bytes: workerFrontend.length, sha256: digest(workerFrontend) };
    result.frontendBundle = { bytes: bundled.length, sha256: digest(bundled) };
    const runtime = Object.fromEntries(pins.runtimeArtifacts.map(p => [p.role, p]));
    const module = read(runtime.module.path, 64 * 1024 * 1024), host = read(runtime.host.path, 1024 * 1024).toString('utf8');
    const calibration = JSON.parse(read(runtime.calibrationShape.path, 1024 * 1024));
    if (calibration.value0.calib_accel_bias.length !== 9 || calibration.value0.calib_gyro_bias.length !== 12) throw Error('calibration-serialization-shape');
    const identity = { px: 0, py: 0, pz: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
    calibration.value0 = {
      intrinsics: [{ camera_type: 'ds', intrinsics: { fx: 240, fy: 240, cx: 159.5, cy: 119.5, xi: 0, alpha: .5 } }],
      resolution: [[320, 240]], T_imu_cam: [identity], calib_accel_bias: Array(9).fill(0), calib_gyro_bias: Array(12).fill(0),
      imu_update_rate: 100, accel_noise_std: [.02, .02, .02], gyro_noise_std: [.001, .001, .001],
      accel_bias_std: [.001, .001, .001], gyro_bias_std: [.0001, .0001, .0001],
      T_mocap_world: identity, T_imu_marker: identity, mocap_time_offset_ns: 0, mocap_to_imu_offset_ns: 0,
      cam_time_offset_ns: 0, vignette: []
    };
    result.calibrationAuthority = 'explicit-synthetic-pinhole-like-DS-identity-extrinsics-zero-bias-no-phone-authority';
    const files = { 'calibration.json': JSON.stringify(calibration), 'config.json': read(runtime.config.path, 1024 * 1024).toString('utf8') };
    const scripts = [read(path.resolve(HERE, '../go-vio-runtime/contract.cjs'), 65536).toString(), read(path.join(HERE, 'bridge.cjs'), 65536).toString(), Buffer.from(bundled).toString()];
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disk-cache-size=1048576', '--media-cache-size=1048576'] });
    result.browserVersion = browser.version();
    const allPassed = await runIndependentCases({
      names: ['nominal', 'empty', 'frozen'],
      record(name, value) { Object.assign(result.cases[name], value); save(); },
      async run(name) {
      activeCase = name;
      context = await browser.newContext();
        const page = await context.newPage();
      await page.exposeFunction('__bridgeTrace', raw => {
        try {
          const event = ledger.accept(raw); fs.appendFileSync(tracePath, JSON.stringify(event) + '\n');
          const c = result.cases[event.case]; if (event.heartbeat) c.uiHeartbeatLast = event.heartbeat; c.progress = ledger.snapshot(); c.lastTransaction = event.transaction; c.lastStage = event.stage; save();
        } catch (error) { traceFailure = String(error.message || error); throw error; }
      });
      await page.route('**/*', route => { requests++; return route.abort(); });
      page.on('pageerror', e => errors.push(String(e.message).slice(0, 300)));
      await page.setContent('<!doctype html><meta charset="utf-8"><title>Authored local bridge check</title>');
      await page.addScriptTag({ content: scripts[0] }); await page.addScriptTag({ content: scripts[1] });
      await page.addScriptTag({ content: read(path.join(HERE, 'worker-trace.cjs'), 65536).toString() });
      await page.addScriptTag({ content: read(path.join(HERE, 'worker-cases.cjs'), 65536).toString() });

      const aggregate = await page.evaluate(async ({ name, scripts, host, workerFrontendSource, moduleBase64, files }) => {
        const iframe = document.createElement('iframe'); iframe.src = 'about:blank';
        let endpoint, sender, pending = null, timer, onmessage, footerResolve, footerReject;
        let iframeTraceCount = 0, footerAcknowledged = false;
        const returnedAggregate = { status: 'pending', cleanupWitness: false };
        const barrier = GoBridgeTrace.createBarrier(raw => window.__bridgeTrace(raw));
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
        for (const source of scripts) { const element = iframe.contentDocument.createElement('script'); element.textContent = source; iframe.contentDocument.head.append(element); }
        const sessionId = 'authored-' + name, epoch = 'epoch-' + name;
        sender = GoWebViewVioBridge.createSender({ sessionId, epoch, nowMs: () => performance.now(),
          postText: text => { void trace('string-post-begin'); iframe.contentWindow.postMessage(text, '*'); void trace('string-post-end'); } });
        onmessage = event => {
          if (event.source !== iframe.contentWindow || typeof event.data !== 'string') return;
          try {
            const message = JSON.parse(event.data), kind = message.kind;
            if (kind === 'probe-trace-v1') { iframeTraceCount++; void barrier.submit(message.event); return; }
            if (kind === 'probe-trace-footer-v1') {
              if (!footerResolve || !Number.isSafeInteger(message.traceCount) || message.traceCount < 0 || message.traceCount > 512 || message.traceCount !== iframeTraceCount) throw Error('trace-footer-count-or-state');
              const resolve = footerResolve; footerResolve = null; footerAcknowledged = true; resolve(); return;
            }
            if (kind === 'go-vio-bridge-ack-v1') { void trace('transport-ack-received'); sender.acknowledge(event.data); }
            else if (kind === 'go-vio-bridge-completion-v1') {
              void trace('frontend-completion-received'); const c = sender.complete(event.data); const p = pending; pending = null; clearTimeout(timer); p.resolve(c);
            } else throw Error('endpoint-failure');
          } catch (error) { barrier.recordFailure(error); if (pending) { pending.reject(error); pending = null; clearTimeout(timer); } if (footerReject) footerReject(error); sender.close(); }
        };
        addEventListener('message', onmessage);
        setPhase('init');
        endpoint = await iframe.contentWindow.GoBridgeProbe.createEndpoint({ hostSource: host, workerFrontendSource, imuContractSource: scripts[0], bridgeSource: scripts[1], moduleBase64, files, sessionId, epoch, caseName: name });
        setPhase('ready');
        let ordinal = 0, previousNs = 970000000n;
        const clock = value => ({ id: 'authored-ns', epoch, value, unit: 'ns', semantics: 'acquisition', mappedSessionMs: null, mappingErrorMs: null });
        const receipt = () => ({ id: 'authored-receipt', epoch, value: performance.now(), unit: 'ms', semantics: 'receipt-only', mappedSessionMs: null, mappingErrorMs: null });
        const count = name === 'nominal' ? 3 : name === 'empty' ? 1 : 2;
          for (let sequence = 0; sequence < count; sequence++) {
            transaction = sequence; setPhase('fixture'); void trace('fixture-preparation-begin');
            const data = new Uint8Array(320 * 240), shift = name === 'nominal' ? sequence : 0;
            for (let y = 0; y < 240; y++) for (let x = 0; x < 320; x++) {
              let h = Math.imul(x - shift + 400, 374761393) ^ Math.imul(y + 20, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177);
              data[y * 320 + x] = name === 'empty' ? 0 : (h ^ (h >>> 16)) & 255;
            }
            let raw = ''; for (const byte of data) raw += String.fromCharCode(byte); // bounded authored transient; never retained.
            const target = 1000000000n + BigInt(sequence) * 50000000n, records = [];
            for (let t = previousNs + 10000000n; t <= target + 10000000n; t += 10000000n) {
              for (const signal of ['acceleration', 'gyroscope']) records.push({ ordinal: ordinal++, signal, sourceFrameId: null,
                sourceClock: clock(t.toString()), receiptClock: receipt(), vector: signal === 'acceleration' ? [0, 0, 9.81] : [0, 0, 0],
                unit: signal === 'acceleration' ? 'm/s2' : 'rad/s', gravityIncluded: signal === 'acceleration' ? true : null, nativeBuildId: null });
              previousNs = t;
            }
            const packet = { kind: 'go-vio-frame-imu-v1', sessionId, epoch, sequence,
              frame: { ordinal: sequence, readbackId: `${name}-${sequence}`, sourceFrameId: null, frameEpoch: epoch, width: 320, height: 240,
                format: 'gray8', base64: btoa(raw), sourceClock: clock(target.toString()), receiptClock: receipt(),
                pixelTransform: null, calibration: null, captureQualification: 'unknown' },
              imu: { kind: 'vio-imu-input-v1', sessionId, epoch, sequence, records } };
            void trace('fixture-preparation-end'); setPhase('processing');
            await new Promise((resolve, reject) => { pending = { resolve, reject }; timer = setTimeout(() => {
              void trace('transaction-timeout', { status: 'error' }); sender.close(); endpoint.retire(); pending = null; reject(Error('bridge-transaction-timeout-reset-required'));
            }, 1001); try { sender.send(packet); } catch (e) { clearTimeout(timer); pending = null; reject(e); } });
            setPhase('ready');
          }
          const out = JSON.parse(JSON.stringify(endpoint.totals));
          Object.assign(returnedAggregate, out);
          out.uiHeartbeat = { intervalMs: 100, ...heartbeatClock.snapshot() };
          returnedAggregate.uiHeartbeat = out.uiHeartbeat;
          if (GoWorkerCases.violatesHeartbeat(out.uiHeartbeat)) throw Error('ui-heartbeat-delay');
          if (out.frames !== count || out.transportReceipts !== count || out.completions !== count || out.emitted !== count) throw Error('frame-denominator');
          if (name === 'nominal' && out.frontendStates.map(v => v.state).join(',') !== 'seeded,tracked,tracked') throw Error('nominal-frontend-control');
          if (name === 'empty' && out.frontendStates[0].observations !== 0) throw Error('empty-control');
          if (name === 'frozen' && out.frontendStates[1].reason !== 'repeated-pixels-capture-freshness-unknown') throw Error('frozen-control');
          await trace('case-end'); returnedAggregate.status = 'passed';
        } catch (error) { returnedAggregate.status = 'failed'; returnedAggregate.reason = String(error.message || error).slice(0, 400);
        } finally { if (endpoint) Object.assign(returnedAggregate, JSON.parse(JSON.stringify(endpoint.totals)));
          setPhase('cleanup'); clearTimeout(timer); if (heartbeat !== null) clearInterval(heartbeat); sender?.close();
          try {
            if (endpoint) {
              try { await endpoint.dispose(); } finally {
                await new Promise((resolve, reject) => {
                  const footerTimer = setTimeout(() => reject(Error('trace-footer-timeout')), 900);
                  footerResolve = () => { clearTimeout(footerTimer); resolve(); };
                  footerReject = error => { clearTimeout(footerTimer); reject(error); };
                  endpoint.flushTrace();
                });
              }
            }
          } finally {
            try { const flushed = await barrier.sealAndDrain();
              returnedAggregate.traceFlush = { ...flushed, iframeTraceCount, footerAcknowledged };
              returnedAggregate.cleanupWitness = footerAcknowledged && flushed.pending === 0;
            } finally {
              if (onmessage) removeEventListener('message', onmessage); iframe.remove();
              returnedAggregate.iframeRemoved = !iframe.isConnected;
              returnedAggregate.uiHeartbeat = { intervalMs: 100, ...heartbeatClock.snapshot() };
              returnedAggregate.cleanupWitness = returnedAggregate.cleanupWitness && returnedAggregate.iframeRemoved;
            }
          } }
        // Timer is stopped and the final snapshot includes samples during awaited case-end telemetry.
        if (GoWorkerCases.violatesHeartbeat(returnedAggregate.uiHeartbeat)) {
          returnedAggregate.status = 'failed'; returnedAggregate.reason ||= 'ui-heartbeat-delay';
        }
        return returnedAggregate;
      }, { name, scripts, host, workerFrontendSource: Buffer.from(workerFrontend).toString(), moduleBase64: module.toString('base64'), files });
      return aggregate;
      },
      async cleanup(_name, value) {
        if (context) { await context.close(); context = null; value.contextClosed = true; }
        else value.contextClosed = false;
        if (!value.cleanupWitness || !value.iframeRemoved || !value.contextClosed) throw Error('case-cleanup-unproven');
        activeCase = null;
      },
      async guard() {
        if (digest(read(path.join(HERE, 'worker-pins.json'), 262144)) !== process.argv[3]) throw Error('between-case-freeze-mismatch');
        verify(pins);
        if (traceFailure || errors.length || requests) throw Error('between-case-trace-page-or-network-failure');
      }
    });
    result.networkRequests = requests; result.pageErrors = errors;
    if (requests || errors.length || traceFailure) throw Error('offline-page-or-trace-integrity'); verify(pins);
    result.status = allPassed ? 'passed' : 'failed';
    if (!allPassed) result.reason = 'one-or-more-fixed-cases-failed';
  } catch (error) { result.status = 'failed'; result.reason = String(error.message || error).slice(0, 400);
    if (activeCase) Object.assign(result.cases[activeCase], { status: 'failed', reason: result.reason });
  } finally {
    try { if (context) await context.close(); if (browser) await browser.close(); result.browserClosed = true; } catch (e) { result.status = 'failed'; result.cleanupError = String(e.message).slice(0, 300); }
    try { if (pins) { if (digest(read(path.join(HERE, 'worker-pins.json'), 262144)) !== process.argv[3]) throw Error('post-freeze-mismatch'); verify(pins); result.finalGuards = 'passed'; } else result.finalGuards = 'not-loaded'; }
    catch (e) { result.status = 'failed'; result.finalGuards = 'failed'; result.guardError = String(e.message).slice(0, 300); }
    result.networkRequests = requests; result.pageErrors = errors;
    if (traceFailure || errors.length || requests) { result.status = 'failed'; result.finalTraceIntegrity = 'failed'; } else result.finalTraceIntegrity = 'passed';
    result.trace = { ...ledger.snapshot(), failure: traceFailure, instrumentationMayPerturbTiming: true }; save();
  }
  if (result.status !== 'passed') throw Error(result.reason || result.cleanupError || result.guardError || 'browser-attempt-failed');
}
main().catch(error => { process.stderr.write(String(error.message || error) + '\n'); process.exitCode = 1; });
