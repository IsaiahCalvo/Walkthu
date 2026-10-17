// SPDX-License-Identifier: MIT
// Volatile software observations only. No pixels, storage, network, K or pose.
const PROTOCOL = 'walkthu-provided-public-individual-feature-read/320x240-quota80-v1';
const MAX_FEATURES = 80, MAX_BYTES = 16 * 1024;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const text = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 256;
const integer = value => Number.isSafeInteger(value) && value >= 0;
function record(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw Error('local-feature-record');
  const fields = Object.getOwnPropertyDescriptors(value);
  if (Object.getOwnPropertySymbols(value).length || Object.keys(fields).length > 32 || Object.values(fields).some(field => !('value' in field))) throw Error('local-feature-fields');
  return Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.value]));
}
function observations(value) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length > MAX_FEATURES) throw Error('local-feature-array');
  const result = [];
  for (let index = 0; index < value.length; index++) { const field = Object.getOwnPropertyDescriptor(value, String(index)); if (!field || !('value' in field)) throw Error('local-feature-array-field'); result.push(field.value); }
  return result;
}
function boundedUtf8(value) {
  const serialized = JSON.stringify(value); let bytes = 0;
  for (const character of serialized) { const code = character.codePointAt(0); bytes += code <= 127 ? 1 : code <= 2047 ? 2 : code <= 65535 ? 3 : 4; if (bytes > MAX_BYTES) throw Error('local-feature-byte-cap'); }
}
function createLocalFeaturePort({ epoch, ObservationAdapter, onFeatures }) {
  if (!text(epoch) || typeof ObservationAdapter !== 'function' || typeof onFeatures !== 'function') throw TypeError('explicit-local-feature-owner-required');
  const adapter = new ObservationAdapter({ streamId: epoch });
  let closed = false, delivering = false, ordinal = -1, lastAfter = null, context = null, highestId = -1, active = new Set();
  function close() { if (closed) return; closed = true; active.clear(); try { adapter.reset(); } catch {} }
  return Object.freeze({ close, deliver(feature, metadata) {
    if (closed) return false;
    if (delivering) { close(); return false; }
    delivering = true;
    try {
      const m = record(metadata);
      if (!integer(m.readOrdinal) || m.readOrdinal !== ordinal + 1 || !text(m.imageFrameId) || !text(m.pixelTransformId) ||
          m.width !== 320 || m.height !== 240 || !finite(m.beforeMs) || !finite(m.afterMs) || m.beforeMs < 0 || m.afterMs < m.beforeMs || lastAfter !== null && m.beforeMs < lastAfter) throw Error('local-feature-read-scope');
      const nextContext = JSON.stringify([m.imageFrameId, m.pixelTransformId, m.width, m.height]);
      if (context !== null && nextContext !== context) throw Error('local-feature-context-changed');
      const result = record(adapter.accept(feature));
      if (closed) return false;
      if (result.protocol !== 'visual-feature-individual-observations-quota80-v1' || result.streamId !== epoch || result.inputReadAttempt !== m.readOrdinal ||
          !['observed', 'partial-observed', 'seeded', 'unknown'].includes(result.state)) throw Error('local-feature-adapter-result');
      const currentObservations = observations(result.observations);
      const policy = Object.freeze(record(result.policy)), quality = result.quality === null ? null : Object.freeze(record(result.quality));
      if (policy.id !== 'visual-feature-individual-support-quota80-v1' || policy.minimumIndividualTracks !== 8 || policy.canonicalCohortMinimumRatio !== .5 || ![null, 80].includes(policy.futurePoolTarget)) throw Error('individual-feature-policy');
      if (!['observed', 'partial-observed'].includes(result.state) && currentObservations.length) throw Error('local-features-on-unknown');
      if (result.provenance !== null) {
        const p = record(result.provenance);
        if (p.epoch !== epoch || p.frameId !== m.imageFrameId || p.imageTransformId !== m.pixelTransformId || p.width !== m.width || p.height !== m.height || p.nativeFrameId !== null || p.captureClock !== null || p.presentationClock !== null || p.mediaClock !== null || p.callbackSequence !== m.readOrdinal || p.callbackFrameId !== `${epoch}:read-attempt-${m.readOrdinal}`) throw Error('local-feature-provenance');
        const clock = record(p.receiptClock);
        if (clock.id !== 'expo-js-performance' || clock.epoch !== epoch || clock.unit !== 'ms' || clock.semantics !== 'receipt-only' || clock.value !== m.afterMs || clock.acquisitionQualified !== false) throw Error('local-feature-receipt-join');
      } else if (result.state !== 'unknown') throw Error('local-feature-provenance-unknown');
      const next = new Set(), features = [];
      for (const original of currentObservations) {
        const observation = record(original), id = observation.featureId, x = observation.x, y = observation.y;
        if (!integer(id) || next.has(id) || !finite(x) || !finite(y) || x < 0 || x >= m.width || y < 0 || y >= m.height || !active.has(id) && id <= highestId) throw Error('local-feature-identity-or-point');
        next.add(id); features.push(Object.freeze({ id, point: Object.freeze([x, y]) }));
      }
      ordinal = m.readOrdinal; lastAfter = m.afterMs; context = nextContext; active = next;
      for (const id of next) highestId = Math.max(highestId, id);
      const dto = Object.freeze({ protocol: PROTOCOL, epoch, readOrdinal: ordinal, imageFrameId: m.imageFrameId,
        pixelTransformId: m.pixelTransformId, width: m.width, height: m.height, state: result.state, policy, quality,
        receiptClock: Object.freeze({ id: 'expo-js-performance', epoch, unit: 'ms', semantics: 'receipt-only', beforeMs: m.beforeMs, afterMs: m.afterMs, acquisitionQualified: false }),
        captureTimestamp: null, nativeFrameId: null, features: Object.freeze(features) });
      boundedUtf8(dto);
      const returned = onFeatures(dto);
      if (returned !== undefined) { try { Promise.prototype.then.call(returned, () => {}, () => {}); } catch {} throw Error('local-feature-synchronous-sink-required'); }
      return !closed;
    } catch { close(); return false; }
    finally { delivering = false; }
  } });
}
module.exports = { createLocalFeaturePort, LOCAL_FEATURE_PROTOCOL: PROTOCOL };
