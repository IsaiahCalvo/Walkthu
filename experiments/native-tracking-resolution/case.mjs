// Original MIT research driver; actual unmodified host/estimator/observer/gates.
import fs from 'node:fs';
import { openAbiTape } from './abi-tape.mjs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { FeatureObservationAdapter } from '../visual-features/feature-observations.js';
import { QuotaReplenishingFeatureTracker } from './tracker.mjs';
import { Reader, frame } from '../jsfeat-device-profiles/frontend.mjs';
import { retireReactor } from '../public-worker-vio/retirement.mjs';
import { createBasaltProviderState } from 'file:///workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/src/indoor/basalt-provider-state.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CELLS = Object.freeze({
  current120x8: { profile: 'current120', side: 120, attempts: 8 },
  current120x16: { profile: 'current120', side: 120, attempts: 16 },
  prospective240x8: { profile: 'prospective240', side: 240, attempts: 8 },
  prospective240x16: { profile: 'prospective240', side: 240, attempts: 16 }
});
const COUNTS = { nominal: 201, prefix: 101, empty: 1, frozen: 2 };
const MODULE_SHA = '922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f';
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const exactNs = text => { if (typeof text !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(text) || BigInt(text) > 9223372036854775807n) throw Error('exact-ns'); return BigInt(text); };
const finite3 = value => Array.isArray(value) && value.length === 3 && value.every(x => typeof x === 'number' && Number.isFinite(x));

// Declared nominal continuous-grid model for the exact native-nearest raster.
// Both 512/120 and 512/240 are noninteger: <=0.5 source-pixel rounding residual.
// Provided DS xi/alpha/extrinsics stay unchanged; no Android calibration authority.
export function calibration(original, side) {
  if (side !== 120 && side !== 240) throw Error('fixed-resolution-side');
  const result = structuredClone(original), value = result.value0;
  if (value.resolution[0][0] !== 512 || value.resolution[0][1] !== 512 || value.intrinsics[0].camera_type !== 'ds') throw Error('provided-DS-geometry');
  const k = value.intrinsics[0].intrinsics;
  if (Object.keys(k).sort().join() !== 'alpha,cx,cy,fx,fy,xi' || !Object.values(k).every(Number.isFinite)) throw Error('provided-DS-intrinsics');
  k.fx *= side / 512; k.fy *= side / 512;
  k.cx = (k.cx + .5) * side / 512 - .5; k.cy = (k.cy + .5) * side / 512 - .5;
  value.intrinsics = value.intrinsics.slice(0, 1); value.T_imu_cam = value.T_imu_cam.slice(0, 1); value.resolution = [[side, side]];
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
  if (!Object.hasOwn(CELLS, method) || !Object.hasOwn(COUNTS, name)) throw Error('fixed-method-and-case');
  const { side, profile, attempts } = CELLS[method];
  fs.mkdirSync(directory, { recursive: false });
  const summary = { method, case: name, status: 'pending', expected: COUNTS[name], processed: 0, emitted: 0, missingAfterTerminal: 0,
    frontendStates: {}, frontendReasons: {}, providerStates: {}, providerReasons: {}, candidates: 0, firstCandidateIndex: null,
    lastCandidateIndex: null, sourceRejected: 0, originalSupport: 0, graphBeforeNonempty: 0, graphAfterNonempty: 0,
    maximumBeforeAssociatedIds: 0, maximumAfterAssociatedIds: 0, optimizerAttempted: 0, optimizerConverged: 0,
    observedPackets: 0, maximumCurrentObservations: 0, topupEvents: 0, topupDetectionsAdded: 0, firstLostIndex: null,
    maximumKernelCallWallMs: 0, nativeQualifiedPositions: 0, groundTruthRead: false, liveLatencyQualified: false, selectedSourceIndices: '0,2,...; authored10Hz receipt-envelope NOT observedAndroiddelivery', resolution: [side,side], resolutionProfile: profile, maximumOptimizerAttempts: attempts, sampler: 'native-floor-nearest-center-full512square; nonintegerKcontinuous-grid-approximation' };
  const save = () => fs.writeFileSync(path.join(directory, 'summary.json'), JSON.stringify(summary, null, 2)+'\n');
  save(); let session = null, producer = null, closed = null, rawFd = null, finish = null, sourceRejected = false, tape = null;
  try {
    const moduleBytes = fs.readFileSync(pins.module.path), hostBytes = fs.readFileSync(pins.host.path);
    if (hash(moduleBytes) !== MODULE_SHA || hash(hostBytes) !== pins.host.sha256) throw Error('exact-module-host');
    globalThis.self = globalThis;
    vm.runInThisContext(hostBytes.toString('utf8'), { filename: 'pinned-observed-host.js' });
    const files = { 'calibration.json': JSON.stringify(calibration(JSON.parse(fs.readFileSync(pins.calibration.path)), side)),
      'config.json': fs.readFileSync(pins.selectedConfig.path, 'utf8') };
    if (hash(files['config.json']) !== pins.selectedConfig.sha256 || JSON.parse(files['config.json']).value0['config.vio_max_iterations'] !== attempts-1) throw Error('exact-inclusive-config-budget');
    summary.configurationSha256 = hash(files['config.json']);
    fs.writeFileSync(path.join(directory, 'provided-calibration.json'), files['calibration.json']);
    fs.writeFileSync(path.join(directory, 'provided-config.json'), files['config.json']);
    tape = openAbiTape(path.join(directory, 'abi-tape.jsonl'), { moduleSha256: MODULE_SHA, hostSha256: pins.host.sha256, files });
    session = await globalThis.WalkthuBasaltReactor.create({ module: moduleBytes.toString('base64'), files });
    const scope = { source_clock: 'TUMVI-author-common-nanoseconds', clock_epoch: 'room1-author-export-1', frame_epoch: 'native-resolution-public-world-'+method };
    let handle = null, previousEmission = null, lastImu = -1n, lastImuOrdinal = -1, lastCamera = -1n, origin = null, priorPixels = null, terminal = false;
    const call = input => {
      const started = performance.now();
      const packet = { ...input, ...scope, ...(handle === null ? {} : { handle }) };
      tape.beforeCall(packet);
      const out = session.call(packet);
      summary.maximumKernelCallWallMs = Math.max(summary.maximumKernelCallWallMs, performance.now()-started);
      return out;
    };
    finish = () => call({ action: 'finish' });
    const created = call({ action: 'create', mode: 'mono', qualification: 'unqualified-source' });
    if (created.status !== 'created') throw Error('actual-created-handle'); handle = created.handle;
    const gate = createBasaltProviderState({ sourceClock: scope.source_clock, clockEpoch: scope.clock_epoch, frameEpoch: scope.frame_epoch,
      worldEpoch: 'native-resolution-first-origin-'+method, reactorHandle: handle, artifactSha256: MODULE_SHA },
    { profileId: 'provided-room1-DS'+side+'square-nearest-declared-continuous-grid', profileRestartKey: 'provided-calib:'+hash(files['calibration.json'])+':config:'+hash(files['config.json']),
      allowUnmeasuredExperimentalModel: true, allowConfiguredGravityZUpAssumption: true });
    const tracker = new QuotaReplenishingFeatureTracker(), adapter = new FeatureObservationAdapter({ streamId: 'native-resolution-public-'+method });
    const log = fs.openSync(path.join(directory, 'producer.log'), 'wx');
    producer = spawn(pins.python.path, [path.join(HERE, 'producer.py'), name, profile], { stdio: ['pipe', 'pipe', log] }); fs.closeSync(log);
    closed = new Promise(resolve => { producer.once('error', error => resolve({ error })); producer.once('close', (code, signal) => resolve({ code, signal })); });
    let ackFailure = null; producer.stdin.on('error', error => { ackFailure = error; producer.kill('SIGTERM'); });
    const reader = new Reader(producer.stdout), inputDigest = crypto.createHash('sha256'), sourceDigest = crypto.createHash('sha256'), frontendDigest = crypto.createHash('sha256'); let rawBytes = 0;
    rawFd = fs.openSync(path.join(directory, 'raw.jsonl'), 'wx');
    for (let index = 0; index < COUNTS[name]; index++) {
      const length = (await reader.exact(4)).readUInt32LE(); if (length < 1 || length > 16384) throw Error('bounded-header');
      const header = JSON.parse((await reader.exact(length)).toString());
      const target = exactNs(header.source_ns);
      if (header.source_camera_index !== index*2 || target <= lastCamera || header.resolution_profile !== profile || header.width !== side || header.height !== side || header.bytes !== side*side || header.control !== name || header.selected_ordinal !== index || header.pixel_transform !== 'isotropic-floor-nearest-full512square-declared-noninteger-continuous-grid' || !Array.isArray(header.imu) || header.imu.length < 1 || header.imu.length > 32 || exactNs(header.available_source_ns) <= target) throw Error('raw-source-envelope');
      lastCamera = target; origin ??= header.source_ns;
      const pixels = await reader.exact(side*side); if (hash(pixels) !== header.transformed_pixels_sha256) throw Error('pixels-identity');
      const repeat = priorPixels !== null && pixels.every((v, i) => v === priorPixels[i]), empty = pixels.every(v => v === 0); priorPixels = pixels.slice();
      const sourceFrame={...frame(pixels, header.source_ns, origin, index, side, side), frameId:'public-native-resolution-camera0', imageTransformId:'full512-square-floor-nearest'+side+'square-gray8-div256-v1', callbackFrameId:'authored-public-source-index-'+header.source_camera_index};
      const result = tracker.accept(sourceFrame), observations = adapter.accept(result);
      const features = observations.observations.map(v => [v.featureId, v.x, v.y]);
      frontendDigest.update(JSON.stringify({ features, state: result.state, reason: result.reason, quality: result.quality, replenishment: tracker.lastReplenishment })+'\n');
      const valid = observations.provenance !== null && !repeat && !empty;
      summary.frontendStates[result.state] = (summary.frontendStates[result.state] ?? 0)+1;
      summary.frontendReasons[result.reason] = (summary.frontendReasons[result.reason] ?? 0)+1;
      summary.observedPackets += Number(observations.state === 'observed');
      summary.maximumCurrentObservations = Math.max(summary.maximumCurrentObservations, features.length);
      if (tracker.lastReplenishment?.added > 0) { summary.topupEvents++; summary.topupDetectionsAdded += tracker.lastReplenishment.added; }
      let output = null, evidence = null;
      if (!terminal) {
        for (const sample of header.imu) {
          const stamp = exactNs(sample.source_ns);
          if (stamp <= lastImu || !finite3(sample.accel) || !finite3(sample.gyro) || sample.source_csv_ordinal !== lastImuOrdinal+1 || sample.accel_unit !== 'm/s2' || sample.gyro_unit !== 'rad/s' || sample.source_vector_frame !== 'TUMVI-author-corrected-IMU-coordinate-frame') throw Error('raw-IMU-order-domain');
          lastImu = stamp; lastImuOrdinal = sample.source_csv_ordinal;
          if (call({ action: 'imu', source_ns: sample.source_ns, accel: sample.accel, gyro: sample.gyro }).status !== 'accepted-imu') throw Error('actual-IMU-admission');
        }
        if (lastImu !== exactNs(header.available_source_ns)) throw Error('actual-ingested-watermark');
        const admitted = call({ action: 'camera', source_ns: header.source_ns, capture_id: 'room1-cam0-'+header.source_camera_index, observations: [features], source_valid: valid });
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
          evidence = gate.accept({ diagnosticOutput: output, expectedCaptureId: 'room1-cam0-'+header.source_camera_index, expectedTargetNs: header.source_ns });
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
      const input = { source_ns: header.source_ns, source_camera_index: header.source_camera_index, selected_ordinal:index, pixel_transform:header.pixel_transform, source_dimensions:[512,512], source_crop:[0,0,512,512], model_grid:'declared-continuous-grid-approximation', source_image_sha256: header.source_image_sha256,
        transformed_pixels_sha256: header.transformed_pixels_sha256, imu: header.imu, available_source_ns: header.available_source_ns };
      sourceDigest.update(JSON.stringify({ source_ns: input.source_ns, source_camera_index: input.source_camera_index, source_image_sha256: input.source_image_sha256, imu: input.imu, available_source_ns: input.available_source_ns })+'\n');
      Object.assign(input, { resolution: [side, side], resolution_profile: profile, pixel_transform: header.pixel_transform });
      inputDigest.update(JSON.stringify(input)+'\n');
      const row = JSON.stringify({ input, frontend_state: result.state, frontend_reason: result.reason, frontend_quality: result.quality,
        frontend_provenance: result.provenance, replenishment: tracker.lastReplenishment ?? null, observations: features,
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
    summary.frontendDigest = frontendDigest.digest('hex'); summary.sourceDigest = sourceDigest.digest('hex'); summary.inputDigest = inputDigest.digest('hex'); summary.rawBytes = rawBytes;
    summary.sourceSpanS = Number(lastCamera-exactNs(origin))/1e9;
    summary.rawSha256 = hash(fs.readFileSync(path.join(directory, 'raw.jsonl')));
    summary.status = 'completed-offline-source-comparison';
  } catch (error) { summary.status = 'failed'; summary.errorType = error.name; summary.failureReason = String(error.message).slice(0, 256); }
  finally {
    if (rawFd !== null) fs.closeSync(rawFd);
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
