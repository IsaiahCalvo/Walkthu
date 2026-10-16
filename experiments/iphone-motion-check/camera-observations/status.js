const STATES = new Set(['off', 'requesting', 'denied', 'unsupported', 'failed', 'warming', 'suspended', 'unknown']);
const REASONS = new Set(['default-off', 'explicit-off', 'test-stopped', 'app-background', 'test-inactive',
  'native-module-initializing', 'native-module-unavailable', 'native-view-render-failed', 'requesting-camera',
  'permission-granted', 'camera-denied', 'camera-unavailable', 'camera-preview-unavailable',
  'camera-texture-unavailable', 'camera-readback-or-frontend-failed', 'status-limit', 'unknown']);
const finite = value => typeof value === 'number' && Number.isFinite(value);

function buildCameraStatus({ sessionKey, status, reason, receiptMs, receivedSessionMs }) {
  if (typeof sessionKey !== 'string' || !sessionKey.trim() || !STATES.has(status) || !REASONS.has(reason)) throw TypeError('Explicit camera status contract required');
  return { kind: 'camera-status', status, reason, sessionKey, state: 'unknown',
    receivedSessionMs: finite(receivedSessionMs) && receivedSessionMs >= 0 ? receivedSessionMs : null,
    receiptClock: { id: 'expo-js-performance', epoch: `${sessionKey}:camera-status`,
      value: finite(receiptMs) ? receiptMs : null, unit: 'ms', semantics: 'receipt-only',
      mappedSessionMs: null, mappingErrorMs: null, acquisitionQualified: false },
    captureTimestamp: null, nativeFrameId: null, acquisitionQualification: 'unknown', metricPose: null, walkingHeadingRad: null };
}
function createCameraStatusDispatcher({ sessionKey, nowPerformance, nowSessionMs, onStatus }) {
  let count = 0, last = null;
  return { emit(status, reason) {
    if (count >= 64 || `${status}:${reason}` === last) return false;
    if (count === 63) { status = 'unknown'; reason = 'status-limit'; }
    let receiptMs = null, receivedSessionMs = null;
    try { receiptMs = nowPerformance(); } catch {}
    try { receivedSessionMs = nowSessionMs(); } catch {}
    const observation = buildCameraStatus({ sessionKey, status, reason, receiptMs, receivedSessionMs });
    last = `${status}:${reason}`; count++;
    onStatus(observation); return true;
  } };
}
function cameraModeStatus(mode) {
  const reason = mode.reason;
  if (reason === 'on') return ['warming', 'permission-granted'];
  if (reason === 'off') return ['off', 'explicit-off'];
  if (reason === 'test-inactive-or-background') return ['off', 'test-inactive'];
  if (reason === 'app-background') return ['suspended', reason];
  if (reason === 'test-stopped') return ['off', reason];
  if (reason === 'requesting-camera') return ['requesting', reason];
  if (reason === 'camera-denied') return ['denied', reason];
  if (REASONS.has(reason) && reason.startsWith('camera-')) return ['failed', reason];
  return ['unknown', 'unknown'];
}
module.exports = { buildCameraStatus, createCameraStatusDispatcher, cameraModeStatus };
