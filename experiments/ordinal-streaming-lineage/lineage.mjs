/** Original MIT. A declared monotonic-mint subset, not acquisition or allocator attestation. */
export const LINEAGE_CONTRACT = 'monotonic-mint/v1';
export const LINEAGE_POLICY = 'walkthu-bounded-monotonic-feature-lineage/v1';

function data(value, keys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Object.getOwnPropertySymbols(value).length) throw Error('non-data-object');
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Object.keys(descriptors).length !== keys.length || keys.some(key => !descriptors[key] || !('value' in descriptors[key]))) throw Error('exact-data-fields');
  return Object.fromEntries(keys.map(key => [key, descriptors[key].value]));
}
function integer(value, low, high) {
  if (!Number.isSafeInteger(value) || value < low || value > high) throw Error('integer-bound');
  return value;
}
function scope(value) {
  if (typeof value !== 'string' || !value.length || value.length > 4096 || !value.trim() ||
      /[\u0000-\u001f\u007f]/u.test(value) || /[\ud800-\udfff]/u.test(value)) throw Error('scope-bound');
  return value;
}
function reason(value, fallback) {
  return typeof value === 'string' && /^[a-zA-Z0-9:._-]{1,128}$/.test(value) ? value : fallback;
}

/**
 * Atomic ledger only: the caller must FIRST own/validate every chronological frame,
 * model, receipt and current owner. No frame clock, pose, reset or reseed authority.
 * A new ID must exceed the PREVIOUS frame's high water, regardless of array order.
 */
export function createMonotonicFeatureLineage(options) {
  const descriptors = options && Object.getOwnPropertyDescriptors(options);
  const allowed = ['scopeKey', 'contract', 'maxAlive', 'maxFrames', 'maxId'];
  if (!descriptors || Object.keys(descriptors).some(key => !allowed.includes(key))) throw Error('lineage-options');
  const o = data(options, Object.keys(descriptors));
  const scopeKey = scope(o.scopeKey);
  if (o.contract !== LINEAGE_CONTRACT) throw Error('explicit-monotonic-contract-required');
  const maxAlive = integer(o.maxAlive ?? 80, 1, 4096);
  const maxFrames = integer(o.maxFrames ?? 4096, 1, 1000000);
  const maxId = integer(o.maxId ?? Number.MAX_SAFE_INTEGER, 0, Number.MAX_SAFE_INTEGER);
  let state = 'open', why = null, acceptedFrames = 0, lastSequence = 0, mintHighWater = -1;
  let alive = new Set(), accepting = false;
  function snapshot() {
    return Object.freeze({ policy: LINEAGE_POLICY, contract: LINEAGE_CONTRACT, status: state,
      reason: why, scopeKey, acceptedFrames, lastSequence, mintHighWater,
      aliveIds: Object.freeze([...alive]), aliveCount: alive.size, maxAlive, maxFrames, maxId,
      idSpaceExhausted: mintHighWater === maxId,
      acquisitionProvenance: 'unknown', allocatorAttested: false, physicalQualified: false });
  }
  function fail(value) {
    if (state === 'open') { state = 'lost'; why = reason(value, 'external-source-failure'); alive = new Set(); }
    return snapshot();
  }
  return Object.freeze({
    accept(value) {
      if (state !== 'open') return snapshot();
      if (accepting) return fail('reentrant-accept');
      accepting = true;
      try {
        const f = data(value, ['scopeKey', 'sequence', 'ids']);
        if (f.scopeKey !== scopeKey) throw Error('scope-conflict');
        const next = integer(f.sequence, 1, Number.MAX_SAFE_INTEGER);
        if (next <= lastSequence) throw Error('sequence-not-increasing');
        if (acceptedFrames >= maxFrames) throw Error('frame-lifetime-cap');
        if (!Array.isArray(f.ids) || f.ids.length > maxAlive ||
            Reflect.ownKeys(f.ids).length !== f.ids.length + 1) throw Error('alive-array-bound');
        const current = new Set(); let high = mintHighWater;
        for (let i = 0; i < f.ids.length; i++) {
          const field = Object.getOwnPropertyDescriptor(f.ids, String(i));
          if (!field || !('value' in field)) throw Error('non-data-id-array');
          const id = integer(field.value, 0, maxId);
          if (current.has(id)) throw Error('duplicate-id');
          if (!alive.has(id) && id <= mintHighWater) throw Error('retired-or-late-old-id');
          current.add(id); high = Math.max(high, id);
        }
        // Even a hostile Proxy cannot close/fail/reenter during reads and then commit.
        if (state !== 'open') return snapshot();
        // All checks precede commit; caller mutation cannot affect this private Set.
        alive = current; mintHighWater = high; lastSequence = next; acceptedFrames++;
        return Object.freeze({ ...snapshot(), status: 'accepted' });
      } catch (error) {
        return fail(error instanceof Error ? reason(error.message, 'invalid-frame') : 'invalid-frame');
      } finally {
        accepting = false;
      }
    },
    fail,
    close(value = 'explicit-close') {
      if (state === 'open') { state = 'closed'; why = reason(value, 'explicit-close'); alive = new Set(); }
      return snapshot();
    },
    snapshot,
  });
}
