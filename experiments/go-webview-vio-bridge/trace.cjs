// Original MIT. Metadata only: strict whitelist,512records, no packet/coordinate/pose/pixel fields.
'use strict';
const STAGES = Object.freeze(['case-start', 'case-end', 'string-post-begin', 'string-post-end', 'iframe-string-received',
  'transport-ack-posted', 'transport-ack-received', 'jsfeat-begin', 'jsfeat-end', 'rpc-dispatched', 'worker-rpc-begin',
  'worker-rpc-end', 'rpc-returned', 'pump-emitted', 'frontend-completion-posted', 'frontend-completion-received',
  'transaction-timeout', 'endpoint-error', 'worker-error', 'endpoint-retired']);
const ACTIONS = ['init', 'create', 'imu', 'camera', 'pump', 'finish', 'destroy', null];
const STATUSES = [null, 'ready', 'created', 'accepted-imu', 'accepted-camera', 'emitted', 'finished', 'destroyed',
  'seeded', 'tracked', 'unknown', 'waiting-imu', 'waiting-camera', 'invalid', 'failed-reset-required', 'error'];
function createLedger() {
  const events = [], counts = {}, transactions = {};
  function accept(v) {
    const keys = ['case', 'stage', 'transaction', 'rpc', 'action', 'status', 'realm', 'nowMs', 'timeOrigin'];
    if (!v || typeof v !== 'object' || Array.isArray(v) || Reflect.ownKeys(v).length !== keys.length || !keys.every(k => Object.hasOwn(v, k)) ||
      !['nominal', 'empty', 'frozen'].includes(v.case) || !STAGES.includes(v.stage) ||
      ![v.transaction, v.rpc].every(n => n === null || Number.isSafeInteger(n) && n >= 0) ||
      !ACTIONS.includes(v.action) || !STATUSES.includes(v.status) || !['page', 'iframe', 'worker'].includes(v.realm) ||
      ![v.nowMs, v.timeOrigin].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0) || events.length >= 512) throw Error('trace-contract-or-cap');
    const event = Object.freeze({ ...v, eventOrdinal: events.length }); events.push(event);
    const key = v.case + ':' + v.stage; counts[key] = (counts[key] || 0) + 1;
    const tx = v.case + ':' + (v.transaction === null ? 'setup-or-cleanup' : v.transaction);
    if (!transactions[tx]) transactions[tx] = {};
    const stage = transactions[tx][v.stage] || { count: 0 }; stage.count++;
    Object.assign(stage, { lastNowMs: v.nowMs, timeOrigin: v.timeOrigin, realm: v.realm }); transactions[tx][v.stage] = stage;
    return event;
  }
  return Object.freeze({ accept, snapshot: () => ({ events: events.length, counts: { ...counts }, transactions: JSON.parse(JSON.stringify(transactions)) }) });
}
module.exports = { createLedger, STAGES };
