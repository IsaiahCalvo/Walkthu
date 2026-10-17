/** MIT. Read-only diagnostic decorator; never changes an adapter result or its input. */
const field = (value, key) => {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor || !('value' in descriptor)) throw Error('diagnostic-data-field-required');
  return descriptor.value;
};
const text = value => { if (typeof value !== 'string' || value.length > 256) throw Error('diagnostic-text-bound'); return value; };
const count = value => { if (!Number.isSafeInteger(value) || value < 0 || value > 80) throw Error('diagnostic-count-bound'); return value; };
function length(value) { if (!Array.isArray(value)) throw Error('diagnostic-array-required'); return count(field(value, 'length')); }
function summarize(result, sequence) {
  const quality = field(result, 'quality');
  const checkedQuality = quality === null ? null : Object.freeze(Object.fromEntries([
    ...['seeded', 'previous', 'forwardAccepted', 'retained'].map(key => [key, count(field(quality, key))]),
    ['retainedRatio', (() => { const x = field(quality, 'retainedRatio'); if (x !== null && !(typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1)) throw Error('diagnostic-ratio-bound'); return x; })()],
  ]));
  const reset = field(result, 'continuityResetReasons'), observations = field(result, 'observations');
  const resetCount = length(reset), observationCount = length(observations), lineage = { continued: 0, new: 0, unknown: 0 };
  for (let i = 0; i < observationCount; i++) {
    const value = field(field(observations, String(i)), 'lineage');
    lineage[value === 'continued' || value === 'new' ? value : 'unknown']++;
  }
  const read = field(result, 'inputReadAttempt');
  if (read !== null && !(Number.isSafeInteger(read) && read >= 0)) throw Error('diagnostic-read-bound');
  const nullableText = key => { const x = field(result, key); return x === null ? null : text(x); };
  return Object.freeze({ protocol: 'walkthu-feature-adapter-diagnostic/v1', sequence, operation: 'accept',
    state: text(field(result, 'state')), reason: text(field(result, 'reason')), inputReadAttempt: read,
    inputState: nullableText('inputState'), inputReason: nullableText('inputReason'), quality: checkedQuality,
    observations: observationCount, retired: length(field(result, 'retiredFeatureIds')),
    continuityResetReasons: Object.freeze(Array.from({ length: resetCount }, (_, i) => text(field(reset, String(i))))),
    lineage: Object.freeze(lineage), status: 'observed', error: null });
}
/** The sink is observational: its failure is latched, never thrown into the original adapter. */
export function diagnosticAdapter(Original, sink) {
  if (typeof Original !== 'function' || typeof sink !== 'function') throw TypeError('explicit-diagnostic-adapter-and-sink');
  return class DiagnosticAdapter {
    #original; #sequence = 0; #failed = false;
    constructor(...args) { this.#original = new Original(...args); }
    #publish(record) { try { sink(record); } catch { this.#failed = true; } }
    accept(input) {
      let result;
      try { result = this.#original.accept(input); }
      catch (error) {
        this.#publish(Object.freeze({ protocol: 'walkthu-feature-adapter-diagnostic/v1', sequence: this.#sequence++,
          operation: 'accept', status: 'failed', error: 'original-accept-threw' }));
        throw error;
      }
      const sequence = this.#sequence++;
      try { this.#publish(summarize(result, sequence)); }
      catch { this.#failed = true; this.#publish(Object.freeze({ protocol: 'walkthu-feature-adapter-diagnostic/v1', sequence,
        operation: 'accept', status: 'unknown', error: 'unreadable-or-unbounded-result' })); }
      return result;
    }
    reset(...args) {
      const result = this.#original.reset(...args);
      try { this.#publish(Object.freeze({ protocol: 'walkthu-feature-adapter-diagnostic/v1', sequence: this.#sequence++, operation: 'reset', retired: length(result), status: 'observed', error: null })); }
      catch { this.#failed = true; }
      return result;
    }
    snapshot(...args) { return this.#original.snapshot(...args); }
    diagnosticStatus() { return Object.freeze({ failed: this.#failed, recordsAttempted: this.#sequence }); }
  };
}
