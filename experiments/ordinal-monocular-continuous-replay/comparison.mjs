/** MIT. Normalize only the independently held local owner labels, preserving all pixel/ID values. */
export function normalizeLocalPort(value, epoch) {
  if (typeof epoch !== 'string' || !epoch.length || value.epoch !== epoch ||
      value.imageFrameId !== `${epoch}:virtual-pinhole-320x240` || value.receiptClock.epoch !== epoch) throw Error('foreign-local-owner');
  return JSON.stringify({ ...value, epoch: 'held-local-owner', imageFrameId: 'held-local-owner:virtual-pinhole-320x240',
    receiptClock: { ...value.receiptClock, epoch: 'held-local-owner' } });
}
export function samePixelSource(current, original, processing, oldProcessing) {
  if (current.processingSha256 !== processing || original.processingSha256 !== oldProcessing) throw Error('foreign-current-processing');
  const { processingSha256: _currentProcessing, ...a } = current;
  const { processingSha256: _originalProcessing, ...b } = original;
  return JSON.stringify(a) === JSON.stringify(b);
}
export const COUNTS = Object.freeze({ nominal: 201, prefix: 101, empty: 1, frozen: 2 });
