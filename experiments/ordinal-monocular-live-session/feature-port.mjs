// SPDX-License-Identifier: MIT
import { createStreamingFrameOwner, owned, freeze, integer } from '../ordinal-monocular-streaming-bootstrap/frame-owner.mjs';

export const LIVE_FEATURE_PROTOCOL = 'walkthu-go-local-feature-read/v1';
export const LIVE_PIXEL_TRANSFORM = 'normalized-texture-uv:160x120:readPixels-bottom-up-to-top-down';
export function livePixelTransformFor(width, height) {
  if (width === 160 && height === 120) return LIVE_PIXEL_TRANSFORM;
  if (width === 320 && height === 240) return 'normalized-texture-uv:320x240:readPixels-bottom-up-to-top-down';
  return null;
}
export const OWNER_FIELDS = ['ownerId', 'walkthroughId', 'navigationNonce', 'requestId', 'webSessionId', 'ownerEpoch'];
const text = value => {
  if (typeof value !== 'string' || !value.trim() || value.length > 256) throw Error('live-owner-text');
  return value;
};
function failureReason(error) {
  // A thrown value is caller data: even Error.message can be an accessor or Proxy.
  try {
    const field = Object.getOwnPropertyDescriptor(error, 'message');
    if (field && 'value' in field && typeof field.value === 'string') return field.value.slice(0, 160);
  } catch { /* Never let diagnostic extraction prevent retirement. */ }
  return 'live-unreadable-feature';
}
export function copyLiveOwner(value) {
  const row = owned(value, OWNER_FIELDS);
  return freeze(Object.fromEntries(OWNER_FIELDS.map(key => [key, text(row[key])])));
}

/** Owns read conversion, never a map/pose. onFrame must still use its own tracker owner.
 * The original owner token is compared by identity at EVERY event; copies are foreign.
 * source is a separately captured producer scope, not inferred from an incoming packet.
 */
export function createLiveFeatureFramePort(options) {
  const o = owned(options, ['owner', 'source', 'model', 'onFrame', 'onRetired']);
  const token = o.owner, owner = copyLiveOwner(token);
  if (typeof o.onFrame !== 'function' || typeof o.onRetired !== 'function') throw Error('live-sync-consumers');
  const source = owned(o.source, ['epoch', 'imageFrameId', 'pixelTransformId', 'processingImplementationSha256']);
  if (![LIVE_PIXEL_TRANSFORM, livePixelTransformFor(320, 240)].includes(source.pixelTransformId) || source.imageFrameId !== `${source.epoch}:gl-output-pixel-frame`) throw Error('live-producer-pixel-scope');
  const declaration = { ...source, ownerEpoch: owner.ownerEpoch, model: o.model, featureLineageContract: 'monotonic-mint/v1' };
  const frames = createStreamingFrameOwner(declaration);
  const config = freeze({ ...declaration, model: frames.model });
  if (source.pixelTransformId !== livePixelTransformFor(frames.model.width, frames.model.height)) throw Error('live-current-producer-resolution');
  let closed = false, reason = null, delivering = false, last = -1, sequence = 0;
  function retire(why) {
    if (closed) return;
    closed = true; reason = why; frames.close(why);
    // This callback is lifecycle notification, never a second pose delivery.
    try { o.onRetired(why); } catch { /* Caller-owned teardown cannot revive this port. */ }
  }
  function requireOwner(currentOwner) {
    if (currentOwner !== token || JSON.stringify(copyLiveOwner(currentOwner)) !== JSON.stringify(owner)) throw Error('live-owner-replaced-or-mutated');
    if (closed) throw Error('live-closed-during-owner-check');
  }
  return Object.freeze({
    owner, config, modelKey: frames.modelKey,
    deliver(raw, currentOwner) {
      if (closed) return;
      if (delivering) { retire('live-reentrant-delivery'); return; }
      delivering = true;
      try {
        requireOwner(currentOwner);
        const r = owned(raw, ['protocol', 'epoch', 'readOrdinal', 'imageFrameId', 'pixelTransformId', 'width', 'height', 'state', 'receiptClock', 'captureTimestamp', 'nativeFrameId', 'features']);
        if (r.protocol !== LIVE_FEATURE_PROTOCOL || r.epoch !== config.epoch || r.imageFrameId !== config.imageFrameId ||
            r.pixelTransformId !== config.pixelTransformId || r.width !== frames.model.width || r.height !== frames.model.height ||
            !['observed', 'seeded', 'unknown'].includes(r.state) || r.captureTimestamp !== null || r.nativeFrameId !== null) throw Error('live-feature-source-context');
        const ordinal = integer(r.readOrdinal, 0, 1000000);
        if (ordinal !== last + 1) throw Error('live-complete-read-order');
        if (!Array.isArray(r.features) || r.features.length > 80 || r.state !== 'observed' && r.features.length !== 0) throw Error('live-state-feature-conflict');
        const receipt = owned(r.receiptClock, ['id', 'epoch', 'unit', 'semantics', 'beforeMs', 'afterMs', 'acquisitionQualified']);
        if (receipt.acquisitionQualified !== false) throw Error('live-invented-acquisition');
        const clock = Object.fromEntries(Object.entries(receipt).filter(([key]) => key !== 'acquisitionQualified'));
        // Request sequence is local delivery order. Source readOrdinal is never rebased.
        const frame = frames.accept({ protocol: 'walkthu-go-monocular-ordinal/v1', ...source,
          ownerEpoch: owner.ownerEpoch, requestId: `${owner.ownerEpoch}:request:${sequence + 1}`,
          requestSequence: sequence + 1, readOrdinal: ordinal, skippedReadAttempts: 0,
          modelKey: frames.modelKey, width: frames.model.width, height: frames.model.height, axes: frames.model.axes,
          receipt: clock, captureClock: null, rawCaptureTimestampNs: null, nativeFrameId: null,
          sourceCameraOrdinal: null, features: r.features });
        if (closed) throw Error('live-closed-during-read');
        // Reading caller descriptors can mutate its separately held owner token.
        requireOwner(currentOwner);
        last = ordinal; sequence++;
        requireOwner(currentOwner);
        const returned = o.onFrame(frame);
        requireOwner(currentOwner);
        if (returned !== undefined) {
          try { Promise.prototype.then.call(returned, () => {}, () => {}); } catch { /* Not a Promise. */ }
          throw Error('live-frame-sink-must-return-undefined');
        }
      } catch (error) {
        retire(failureReason(error));
      } finally { delivering = false; }
    },
    close() { retire('live-explicit-close'); },
    snapshot() { return freeze({ closed, reason, acceptedReads: sequence, lastReadOrdinal: last < 0 ? null : last,
      currentSource: null, owner, acquisitionQualified: false }); },
  });
}
