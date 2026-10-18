/** Original MIT; vendor code has its separate retained notice. No acquired camera clock. */
import {ownStreamingResourcePolicy} from './resource-policy.mjs';
import {createMonotonicFeatureLineage} from '../ordinal-streaming-lineage/lineage.mjs';
export const STREAMING_OWNER_PROTOCOL='walkthu-streaming-monotonic-ordinal-owner/v1';
export const FRAME_PROTOCOL = 'walkthu-browser-monocular-ordinal/v1';
export const AXES = 'software-image-x-right-y-down-z-forward';
export const MAX_FEATURES = 80;
const MAX_ORDINAL = 1000000;
export function owned(value, keys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Object.getOwnPropertySymbols(value).length) throw Error('non-data-object');
  const fields = Object.getOwnPropertyDescriptors(value);
  if (Object.keys(fields).length !== keys.length || keys.some(k => !fields[k] || !('value' in fields[k]))) throw Error('exact-data-fields');
  return Object.fromEntries(keys.map(k => [k, fields[k].value]));
}
export function array(value, length, cap = length) {
  if (!Array.isArray(value) || value.length < length || value.length > cap) throw Error('array-bound');
  return Array.from({ length: value.length }, (_, i) => {
    const field = Object.getOwnPropertyDescriptor(value, String(i));
    if (!field || !('value' in field)) throw Error('non-data-array');
    return field.value;
  });
}
export function finite(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('nonfinite-number');
  return value;
}
export function integer(value, low, high) {
  if (!Number.isSafeInteger(value) || value < low || value > high) throw Error('integer-bound');
  return value;
}
function text(value) {
  if (typeof value !== 'string' || value.length < 1 || value.length > 256 || !value.trim()) throw Error('text-bound');
  return value;
}
export function freeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function model(value) {
  const m = owned(value, ['protocol', 'id', 'width', 'height', 'K', 'axes', 'intrinsicsProvenance', 'distortion', 'physicalCameraAxes']);
  if (m.protocol !== 'walkthu-declared-ordinal-camera-model/v1' || m.axes !== AXES ||
      m.intrinsicsProvenance !== 'explicit-developer-intrinsics-not-measured' || m.distortion !== 'declared-zero-unmeasured' ||
      m.physicalCameraAxes !== 'unknown') throw Error('unsupported-declared-model');
  const width = integer(m.width, 64, 640), height = integer(m.height, 64, 480);
  if (width * height > 307200) throw Error('model-pixel-cap');
  const K = array(m.K, 9).map(finite);
  if (K[0] <= 0 || K[4] <= 0 || K[0] > 100000 || K[4] > 100000 ||
      K[1] !== 0 || K[3] !== 0 || K[6] !== 0 || K[7] !== 0 || K[8] !== 1 ||
      K[2] < 0 || K[2] >= width || K[5] < 0 || K[5] >= height) throw Error('unsupported-intrinsics');
  return freeze({ ...m, id: text(m.id), width, height, K });
}

/** A local owner with independent model/epoch/pixel provenance. No caller-supplied `verified` bit.
 * Monotonic ordinals name read attempts; exact skipped counts do not prove native frame loss.
 * Input is committed before an initializer may run; exceptions cannot silently replay it.
 */
export function createStreamingFrameOwner(options, resourcePolicy) {
  const resources = ownStreamingResourcePolicy(resourcePolicy);
  const o = owned(options, ['epoch', 'ownerEpoch', 'imageFrameId', 'processingImplementationSha256', 'pixelTransformId', 'model', 'featureLineageContract']);
  if(o.featureLineageContract!=='monotonic-mint/v1')throw Error('explicit-monotonic-mint-contract-required');
  const epoch = text(o.epoch), ownerEpoch = text(o.ownerEpoch), imageFrameId = text(o.imageFrameId), pixelTransformId = text(o.pixelTransformId), camera = model(o.model);
  if (typeof o.processingImplementationSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(o.processingImplementationSha256)) throw Error('processing-source-identity');
  // Canonical owned declaration identity, not an attested device calibration or an artifact digest.
  const modelKey = JSON.stringify(camera);
  const scopeKey=JSON.stringify([epoch,ownerEpoch,imageFrameId,o.processingImplementationSha256,pixelTransformId,modelKey]);
  const lineage=createMonotonicFeatureLineage({scopeKey,maxAlive:80,maxFrames:resources.maxAcceptedFrames,maxId:2147483647,contract:o.featureLineageContract});
  let last = null, sequence = 0, lastReceipt = null, retired = false, reason = null, accepting=false;
  return Object.freeze({
    model: camera, modelKey,
    accept(value) {
      if (retired) throw Error('ordinal-owner-retired:' + reason);
      if(accepting){retired=true;reason='streaming-owner-reentrant';lineage.fail(reason);throw Error(reason);}
      accepting=true;
      try {
        if(sequence>=resources.maxAcceptedFrames)throw Error('streaming-owner-frame-budget');
        const f = owned(value, ['protocol', 'epoch', 'ownerEpoch', 'requestId', 'requestSequence', 'readOrdinal', 'skippedReadAttempts',
          'imageFrameId', 'processingImplementationSha256', 'pixelTransformId', 'modelKey', 'width', 'height', 'axes', 'receipt',
          'captureClock', 'rawCaptureTimestampNs', 'nativeFrameId', 'sourceCameraOrdinal', 'features']);
        if (f.protocol !== FRAME_PROTOCOL || f.epoch !== epoch || f.ownerEpoch !== ownerEpoch ||
            f.imageFrameId !== imageFrameId || f.processingImplementationSha256 !== o.processingImplementationSha256 || f.pixelTransformId !== pixelTransformId ||
            f.modelKey !== modelKey || f.width !== camera.width || f.height !== camera.height || f.axes !== AXES) throw Error('current-context-conflict');
        const next = integer(f.requestSequence, 1, MAX_ORDINAL), ordinal = integer(f.readOrdinal, 0, MAX_ORDINAL);
        if (next !== sequence + 1 || f.requestId !== `${ownerEpoch}:request:${next}` ||
            integer(f.skippedReadAttempts, 0, MAX_ORDINAL) !== ordinal - (last ?? -1) - 1) throw Error('request-or-read-order-conflict');
        if (f.captureClock !== null || f.rawCaptureTimestampNs !== null || f.nativeFrameId !== null || f.sourceCameraOrdinal !== null) throw Error('invented-capture-identity-or-clock');
        const receipt = owned(f.receipt, ['id', 'epoch', 'unit', 'semantics', 'beforeMs', 'afterMs']);
        const beforeMs = finite(receipt.beforeMs), afterMs = finite(receipt.afterMs);
        if (receipt.id !== 'browser-performance-receipt' || receipt.epoch !== epoch || receipt.unit !== 'ms' || receipt.semantics !== 'receipt-only' ||
            beforeMs < 0 || afterMs < beforeMs || lastReceipt !== null && beforeMs < lastReceipt) throw Error('software-receipt-conflict');
        const ids = new Set(), points = new Set();
        const features = array(f.features, 0, MAX_FEATURES).map(value => {
          const feature = owned(value, ['id', 'point']), id = integer(feature.id, 0, 2147483647), point = array(feature.point, 2).map(finite);
          if (point[0] < 0 || point[0] >= camera.width || point[1] < 0 || point[1] >= camera.height ||
              ids.has(id) || points.has(JSON.stringify(point))) throw Error('feature-identity-or-coordinate-conflict');
          ids.add(id); points.add(JSON.stringify(point)); return { id, point };
        });
        // Full source/model/clock/feature data was validated before the atomic mint commit.
        if(retired)throw Error('ordinal-owner-retired:'+reason);
        const mint=lineage.accept({scopeKey,sequence:next,ids:features.map(p=>p.id)});
        if(mint.status!=='accepted')throw Error('streaming-feature-lineage:'+mint.reason);
        sequence = next; last = ordinal; lastReceipt = afterMs;
        return freeze({ protocol: FRAME_PROTOCOL, epoch, ownerEpoch, requestId: f.requestId, requestSequence: sequence, readOrdinal: ordinal,
          skippedReadAttempts: f.skippedReadAttempts, processingImplementationSha256: o.processingImplementationSha256,
          imageFrameId, pixelTransformId, modelKey, width: camera.width, height: camera.height, axes: AXES,
          receipt: { ...receipt, beforeMs, afterMs }, captureClock: null, rawCaptureTimestampNs: null, nativeFrameId: null,
          sourceCameraOrdinal: null, features });
      } catch (error) {
        if(!retired){retired = true; reason = error instanceof Error ? error.message.slice(0,200) : 'unreadable-frame'; lineage.fail(reason);}
        throw error;
      }finally{accepting=false;}
    },
    close(why = 'explicit-close') { retired = true; reason = text(why); lineage.close(); },
    snapshot() { return freeze({ retired, reason, acceptedRequests: sequence, lastReadOrdinal: last, lastReceiptMs: lastReceipt, ownerProtocol:STREAMING_OWNER_PROTOCOL, featureLineageContract:o.featureLineageContract, featureLineage:lineage.snapshot(),
      captureClock: null, nativeFrameId: null, acquisitionErrorMs: null, nativeQualified: false }); },
  });
}
