/** MIT. Immutable resource ceilings only; never geometry, clocks or source identity. */
export const LEGACY_STREAMING_RESOURCES = Object.freeze({
  protocol: 'walkthu-streaming-resource-policy/v1',
  maxAcceptedFrames: 4096, maxReceivedCalls: 8192, maxSuccessfulFixEvents: 4096,
});
export function ownStreamingResourcePolicy(value = LEGACY_STREAMING_RESOURCES) {
  const keys = ['protocol', 'maxAcceptedFrames', 'maxReceivedCalls', 'maxSuccessfulFixEvents'];
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Object.getOwnPropertySymbols(value).length) throw Error('streaming-resource-policy-data');
  const fields = Object.getOwnPropertyDescriptors(value);
  if (Object.keys(fields).length !== keys.length || keys.some(key => !fields[key] || !('value' in fields[key]))) throw Error('streaming-resource-policy-fields');
  const p = Object.fromEntries(keys.map(key => [key, fields[key].value]));
  const bounded = (number, low, high) => Number.isSafeInteger(number) && number >= low && number <= high;
  if (p.protocol !== LEGACY_STREAMING_RESOURCES.protocol || !bounded(p.maxAcceptedFrames, 1, 1000000) ||
      !bounded(p.maxReceivedCalls, p.maxAcceptedFrames, 2000000) ||
      !bounded(p.maxSuccessfulFixEvents, 1, Math.min(4096, p.maxAcceptedFrames))) throw Error('streaming-resource-policy-bound');
  return Object.freeze(p);
}
