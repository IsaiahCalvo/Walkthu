// MIT research driver. Versioned lifecycle wrapper/binary host; original numerical math and positive gates.
import fs from 'node:fs';
import { openAbiTape } from '../basalt-frontend-pipeline/abi-tape.mjs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { VisualFeatureTracker } from '../visual-features/tracker.js';
import { FeatureObservationAdapter } from '../visual-features/feature-observations.js';
import { openNativePeer } from '../basalt-frontend-pipeline/native-peer.mjs';
import { Reader, frame } from '../jsfeat-device-profiles/frontend.mjs';
import { retireReactor } from '../public-worker-vio/retirement.mjs';


const HERE = path.dirname(fileURLToPath(import.meta.url));
const METHODS = new Set(['jsfeat','basalt']);
const COUNTS = { nominal: 601, prefix: 101, empty: 1, frozen: 2 };
const CONTRACT = 'strict-leaf-eligible-sticky-v1';
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const exactNs = text => { if (typeof text !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(text) || BigInt(text) > 9223372036854775807n) throw Error('exact-ns'); return BigInt(text); };
const finite3 = value => Array.isArray(value) && value.length === 3 && value.every(x => typeof x === 'number' && Number.isFinite(x));

// Exact anisotropic pixel-center map already independently projected in the
// original profiles_vio.cpp controls. DS xi/alpha and extrinsics stay unchanged.
export function calibration(original) {
  const result = structuredClone(original), value = result.value0;
  if (value.resolution[0][0] !== 512 || value.resolution[0][1] !== 512 || value.intrinsics[0].camera_type !== 'ds') throw Error('provided-DS-geometry');
  const k = value.intrinsics[0].intrinsics;
  if (Object.keys(k).sort().join() !== 'alpha,cx,cy,fx,fy,xi' || !Object.values(k).every(Number.isFinite)) throw Error('provided-DS-intrinsics');
  k.fx *= 320 / 512; k.fy *= 240 / 512;
  k.cx = (k.cx + .5) * 320 / 512 - .5; k.cy = (k.cy + .5) * 240 / 512 - .5;
  value.intrinsics = value.intrinsics.slice(0, 1); value.T_imu_cam = value.T_imu_cam.slice(0, 1); value.resolution = [[320, 240]];
  if (value.calib_accel_bias.length !== 9 || value.calib_gyro_bias.length !== 12) throw Error('provided-affine-shape');
  value.calib_accel_bias.fill(0); value.calib_gyro_bias.fill(0);
  return result;
}

// Only actual host-receipt/emission time is excluded from causal parity. Raw
// source/consumed times, IDs, world/instance, graph, solver, revision and pose stay.
export function logical(value) {
  if (Array.isArray(value)) return value.map(logical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !['emission_steady_ns', 'receipt_steady_ns', 'emissionSteadyNs', 'receiptSteadyNs'].includes(key)).map(([key, item]) => [key, logical(item)]));
}

export async function run(method, name, directory, pins) {
  if (!METHODS.has(method) || !Object.hasOwn(COUNTS, name)) throw Error('fixed-method-and-case');
  if (pins.lifecycleArtifact?.contract !== CONTRACT || pins.lifecycleArtifact.moduleSha256 !== pins.module.sha256) throw Error('exact-lifecycle-authority');
  const MODULE_SHA = pins.lifecycleArtifact.moduleSha256;
  const providerBytes = fs.readFileSync(pins.provider.path);
  if (hash(providerBytes) !== pins.provider.sha256 || !providerBytes.toString().includes(MODULE_SHA)) throw Error('exact-derived-provider-pin');
  const { createBasaltProviderState } = await import(pathToFileURL(pins.provider.path).href);
  fs.mkdirSync(directory, { recursive: false });
  const summary = { method, case: name, status: 'pending', expected: COUNTS[name], processed: 0, emitted: 0, missingAfterTerminal: 0,
    frontendStates: {}, frontendReasons: {}, providerStates: {}, providerReasons: {}, candidates: 0, firstCandidateIndex: null,
    lastCandidateIndex: null, sourceRejected: 0, originalSupport: 0, graphBeforeNonempty: 0, graphAfterNonempty: 0,
    maximumBeforeAssociatedIds: 0, maximumAfterAssociatedIds: 0, optimizerAttempted: 0, optimizerConverged: 0,
    observedPackets: 0, maximumCurrentObservations: 0, topupEvents: 0, topupDetectionsAdded: 0, firstLostIndex: null,
    maximumKernelCallWallMs: 0, nativeQualifiedPositions: 0, groundTruthRead: false, liveLatencyQualified: false };
  const save = () => fs.writeFileSync(path.join(directory, 'summary.json'), JSON.stringify(summary, null, 2)+'\n');
  save(); let session = null, producer = null, closed = null, rawFd = null, finish = null, sourceRejected = false, tape = null, native = null, nativeFinished = false;
  try {
    const moduleBytes = fs.readFileSync(pins.module.path), hostBytes = fs.readFileSync(pins.host.path);
    if (hash(moduleBytes) !== MODULE_SHA || hash(hostBytes) !== pins.host.sha256) throw Error('exact-module-host');
    globalThis.self = globalThis;
    vm.runInThisContext(hostBytes.toString('utf8'), { filename: 'pinned-observed-host.js' });
    const files = { 'calibration.json': JSON.stringify(calibration(JSON.parse(fs.readFileSync(pins.calibration.path)))),
      'config.json': fs.readFileSync(pins.selectedConfig.path, 'utf8') };
    if (hash(files['config.json']) !== pins.selectedConfig.sha256) throw Error('exact-selected-config');
    const maximumAttempts = 16;
    if (JSON.parse(files['config.json']).value0['config.vio_max_iterations'] !== maximumAttempts-1) throw Error('inclusive-config-budget');
    summary.configurationSha256 = hash(files['config.json']); summary.maximumOptimizerAttempts = maximumAttempts;
    fs.writeFileSync(path.join(directory, 'provided-calibration.json'), files['calibration.json']);
    fs.writeFileSync(path.join(directory, 'provided-config.json'), files['config.json']);
    if (pins.captureAbiTape === true) tape = openAbiTape(path.join(directory, 'abi-tape.jsonl'), { moduleSha256: MODULE_SHA, hostSha256: pins.host.sha256, files });
    const initStarted = performance.now(), initFd = fs.openSync(path.join(directory,'host-init-phases.jsonl'),'wx');
    let phaseCount = 0;
    const phase = stage => {
      if (++phaseCount > 32) throw Error('bounded-init-phases');
      const event = {stage, monotonicMs:performance.now(),elapsedMs:performance.now()-initStarted,realm:'case-node-performance',nativeQualified:false};
      fs.writeSync(initFd,JSON.stringify(event)+'\n');fs.fsyncSync(initFd);
      summary.hostInit = event;save();
    };
    try { phase('create-begin');session = await globalThis.WalkthuBasaltReactor.create({ module: moduleBytes, files },phase);phase('create-end'); }
    finally { fs.closeSync(initFd); }
    const scope = { source_clock: 'TUMVI-author-common-nanoseconds', clock_epoch: 'room1-author-export-1', frame_epoch: 'basalt-frontend-comparison-world-'+method };
    let handle = null, previousEmission = null, lastImu = -1n, lastImuOrdinal = -1, lastCamera = -1n, origin = null, priorPixels = null, terminal = false;
    const call = input => {
      const started = performance.now();
      const packet = { ...input, ...scope, ...(handle === null ? {} : { handle }) };
      tape?.beforeCall(packet);
      const out = session.call(packet);
      summary.maximumKernelCallWallMs = Math.max(summary.maximumKernelCallWallMs, performance.now()-started);
      return out;
    };
    finish = () => call({ action: 'finish' });
    const created = call({ action: 'create', mode: 'mono', qualification: 'unqualified-source' });
    if (created.status !== 'created') throw Error('actual-created-handle'); handle = created.handle;
    const gate = createBasaltProviderState({ sourceClock: scope.source_clock, clockEpoch: scope.clock_epoch, frameEpoch: scope.frame_epoch,
      worldEpoch: 'basalt-frontend-first-origin-'+method, reactorHandle: handle, artifactSha256: MODULE_SHA },
    { profileId: 'provided-room1-DS320x240-INTER_AREA', profileRestartKey: 'provided-calib:'+hash(files['calibration.json'])+':config:'+hash(files['config.json']),
      lineagePolicy:'rolling-four-mature-sets-v1', allowUnmeasuredExperimentalModel: true, allowConfiguredGravityZUpAssumption: true });
    const tracker = method === 'jsfeat' ? new VisualFeatureTracker() : null, adapter = method === 'jsfeat' ? new FeatureObservationAdapter({ streamId: 'basalt-frontend-public-'+method }) : null;
    if (method === 'basalt') native = await openNativePeer(pins.nativeFrontend.path, path.join(directory,'provided-calibration.json'), path.join(directory,'provided-config.json'), path.join(directory,'native-frontend.log'));
    const log = fs.openSync(path.join(directory, 'producer.log'), 'wx');
    producer = spawn(pins.python.path, [path.join(HERE, 'producer.py'), name], { stdio: ['pipe', 'pipe', log] }); fs.closeSync(log);
    closed = new Promise(resolve => { producer.once('error', error => resolve({ error })); producer.once('close', (code, signal) => resolve({ code, signal })); });
    let ackFailure = null; producer.stdin.on('error', error => { ackFailure = error; producer.kill('SIGTERM'); });
    const reader = new Reader(producer.stdout), inputDigest = crypto.createHash('sha256'); let rawBytes = 0;
    rawFd = fs.openSync(path.join(directory, 'raw.jsonl'), 'wx');
    for (let index = 0; index < COUNTS[name]; index++) {
      const length = (await reader.exact(4)).readUInt32LE(); if (length < 1 || length > 16384) throw Error('bounded-header');
      const header = JSON.parse((await reader.exact(length)).toString());
      const target = exactNs(header.source_ns);
      if (header.source_camera_index !== index || target <= lastCamera || header.width !== 320 || header.height !== 240 || header.bytes !== 76800 || header.control !== name || !Array.isArray(header.imu) || header.imu.length < 1 || header.imu.length > 32 || exactNs(header.available_source_ns) <= target) throw Error('raw-source-envelope');
      lastCamera = target; origin ??= header.source_ns;
      const pixels = await reader.exact(76800); if (hash(pixels) !== header.transformed_pixels_sha256) throw Error('pixels-identity');
      const repeat = priorPixels !== null && pixels.every((v, i) => v === priorPixels[i]), empty = pixels.every(v => v === 0); priorPixels = pixels.slice();
      const frontendStarted = performance.now();
      let result, observations, features, affines = null;
      if (native) {
        const actual = await native.accept(pixels, header, scope);features = actual.features;affines = actual.affines;
        result = { state: index === 0 ? 'seeded' : 'tracked', reason: 'original-basalt-affine-frontend', quality: { current: features.length }, provenance: { sourceClock: scope.source_clock, clockEpoch: scope.clock_epoch, frameEpoch: scope.frame_epoch, nativeAcquisitionQualified: false } };
        observations = { state: features.length ? 'observed' : 'unknown', provenance: result.provenance };
      } else {
        const sourceFrame = { ...frame(pixels, header.source_ns, origin, index, 320, 240), frameId: 'public-basalt-frontend-camera0', callbackFrameId: 'source-index-'+header.source_camera_index };
        result = tracker.accept(sourceFrame);observations = adapter.accept(result);features = observations.observations.map(v => [v.featureId,v.x,v.y]);
      }
      summary.maximumFrontendWallMs = Math.max(summary.maximumFrontendWallMs ?? 0,performance.now()-frontendStarted);
      const valid = observations.provenance !== null && !repeat && !empty;
      summary.frontendStates[result.state] = (summary.frontendStates[result.state] ?? 0)+1;
      summary.frontendReasons[result.reason] = (summary.frontendReasons[result.reason] ?? 0)+1;
      summary.observedPackets += Number(observations.state === 'observed');
      summary.maximumCurrentObservations = Math.max(summary.maximumCurrentObservations, features.length);
      if (features.some(v => v[0] === 0)) summary.zeroIdPackets = (summary.zeroIdPackets ?? 0)+1;
      let output = null, evidence = null;
      if (!terminal) {
        for (const sample of header.imu) {
          const stamp = exactNs(sample.source_ns);
          if (stamp <= lastImu || !finite3(sample.accel) || !finite3(sample.gyro) || sample.source_csv_ordinal !== lastImuOrdinal+1 || sample.accel_unit !== 'm/s2' || sample.gyro_unit !== 'rad/s' || sample.source_vector_frame !== 'TUMVI-author-corrected-IMU-coordinate-frame') throw Error('raw-IMU-order-domain');
          lastImu = stamp; lastImuOrdinal = sample.source_csv_ordinal;
          if (call({ action: 'imu', source_ns: sample.source_ns, accel: sample.accel, gyro: sample.gyro }).status !== 'accepted-imu') throw Error('actual-IMU-admission');
        }
        if (lastImu !== exactNs(header.available_source_ns)) throw Error('actual-ingested-watermark');
        const admitted = call({ action: 'camera', source_ns: header.source_ns, capture_id: 'room1-cam0-'+index, observations: [features], source_valid: valid });
        if (!valid) {
          if (admitted.status !== 'invalid' || admitted.reason !== 'source-failure-reset-required') throw Error('negative-source-terminal-contract');
          terminal = true; sourceRejected = true; summary.sourceRejected++; evidence = gate.lose('source-failure-reset-required');
        } else {
          if (admitted.status !== 'accepted-camera') throw Error('actual-camera-admission');
          const pumped = call({ action: 'pump' }); output = pumped.diagnostic_output;
          if (pumped.status !== 'emitted' || pumped.metric_pose !== null || pumped.native_qualified_position !== false || !output || output.finite !== true || output.revision !== 0 || output.target_ns !== header.source_ns || output.native_qualified_position !== false || exactNs(output.maximum_consumed_imu_gap_ns) > 20000000n || exactNs(output.receipt_steady_ns) < exactNs(output.emission_steady_ns) || previousEmission !== null && exactNs(output.emission_steady_ns) < previousEmission) throw Error('actual-emission-clock-contract');
          previousEmission = exactNs(output.emission_steady_ns);
          const consumed = exactNs(pumped.consumed_imu_ns);
          if (pumped.consumed_imu_ns !== output.consumed_imu_ns || consumed < target || consumed > target+10000000n || consumed > lastImu) throw Error('consumed-vs-ingested-source-watermark');
          if (['source_clock', 'clock_epoch', 'frame_epoch'].some(k => output[k] !== scope[k])) throw Error('actual-emission-owner');
          evidence = gate.accept({ diagnosticOutput: output, expectedCaptureId: 'room1-cam0-'+index, expectedTargetNs: header.source_ns });
          summary.emitted++;
          if (output.support_count >= 30 && output.persistent_ids >= 30 && output.pixel_bbox_area_ratio >= .05) summary.originalSupport++;
          const packet = output.source_support_observer;
          if (!packet?.metadata_complete) throw Error('complete-actual-observer-required');
          if (packet.graph_before?.unique_associated_ids) summary.graphBeforeNonempty++;
          if (packet.graph_after?.unique_associated_ids) summary.graphAfterNonempty++;
          summary.maximumBeforeAssociatedIds = Math.max(summary.maximumBeforeAssociatedIds, packet.graph_before?.unique_associated_ids ?? 0);
          summary.maximumAfterAssociatedIds = Math.max(summary.maximumAfterAssociatedIds, packet.graph_after?.unique_associated_ids ?? 0);
          summary.optimizerAttempted += Number(packet.optimizer_begin?.attempted === true); summary.optimizerConverged += Number(packet.optimizer_finish?.converged === true);
        }
      } else { summary.missingAfterTerminal++; evidence = gate.lose('source-already-terminal'); }
      if (evidence) {
        summary.providerStates[evidence.state] = (summary.providerStates[evidence.state] ?? 0)+1;
        summary.providerReasons[evidence.reason] = (summary.providerReasons[evidence.reason] ?? 0)+1;
        if (evidence.state === 'lost') summary.firstLostIndex ??= index;
        if (evidence.candidate) { summary.candidates++; summary.firstCandidateIndex ??= index; summary.lastCandidateIndex = index; }
      }
      const input = { source_ns: header.source_ns, source_camera_index: index, source_image_sha256: header.source_image_sha256,
        transformed_pixels_sha256: header.transformed_pixels_sha256, imu: header.imu, available_source_ns: header.available_source_ns };
      inputDigest.update(JSON.stringify(input)+'\n');
      const row = JSON.stringify({ input, frontend_state: result.state, frontend_reason: result.reason, frontend_quality: result.quality,
        frontend_provenance: result.provenance, native_affines: affines, observations: features,
        adapter_state: observations.state, output, provider: evidence })+'\n';
      const bytes = Buffer.byteLength(row); rawBytes += bytes;
      if (bytes > 1024*1024 || rawBytes > 32*1024*1024) throw Error('bounded-external-rows');
      if (fs.writeSync(rawFd, row) !== bytes) throw Error('incomplete-persist-no-ACK');
      summary.processed++; save();
      if (ackFailure) throw Error('producer-ACK-channel');
      if (!producer.stdin.write('A')) await new Promise((resolve, reject) => { producer.stdin.once('drain', resolve); producer.stdin.once('error', reject); });
    }
    producer.stdin.end(); const trailing = await reader.iterator.next(), status = await closed;
    if (reader.buffer.length || !trailing.done || status.code !== 0 || status.error) throw Error('producer-terminal-or-extra-bytes');
    summary.inputDigest = inputDigest.digest('hex'); summary.rawBytes = rawBytes;
    summary.sourceSpanS = Number(lastCamera-exactNs(origin))/1e9;
    summary.rawSha256 = hash(fs.readFileSync(path.join(directory, 'raw.jsonl')));
    if (native) { summary.nativeFrontend = await native.finish();nativeFinished = true;if(summary.nativeFrontend.status!=='finished'||summary.nativeFrontend.frames!==COUNTS[name])throw Error('native-finish-required'); }
    summary.status = 'completed-offline-source-comparison';
  } catch (error) { summary.status = 'failed'; summary.errorType = error.name; summary.failureReason = String(error.message).slice(0, 256); }
  finally {
    if (rawFd !== null) fs.closeSync(rawFd);
    if (native && !nativeFinished) { try { summary.nativeFrontend = await native.retire(); } catch (error) { summary.status='failed';summary.nativeCleanupError=error.name; } }
    if (producer) { producer.stdin.destroy(); if (producer.exitCode === null && producer.signalCode === null) producer.kill('SIGTERM'); const timer = setTimeout(() => producer.kill('SIGKILL'), 1000); await closed; clearTimeout(timer); }
    if (session) { try { summary.hostRetirement = retireReactor(session, { expectedSourceRejection: sourceRejected, finish }); }
      catch (error) { summary.status = 'failed'; summary.cleanupErrorType = error.name; } }
    if (tape) { try { summary.abiTape = tape.close({ status: summary.status, hostRetirement: summary.hostRetirement ?? null }); }
      catch (error) { summary.status = 'failed'; summary.tapeErrorType = error.name; } }
    save();
  }
  return summary;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [method, name, directory, pinFile] = process.argv.slice(2);
  const summary = await run(method, name, directory, JSON.parse(fs.readFileSync(pinFile)));
  console.log(JSON.stringify(summary)); process.exitCode = summary.status === 'completed-offline-source-comparison' ? 0 : 1;
}
