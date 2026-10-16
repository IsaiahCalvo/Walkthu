// Original MIT. Transport-neutral, strictly causal command sequencing.
const { command } = require('./inputs.cjs');
async function sequence(metadata, events, send, emit) {
  const scope = Object.fromEntries(['source_clock', 'clock_epoch', 'frame_epoch'].map(key => [key, metadata[key]]));
  const created = await send({ action: 'create', mode: metadata.mode === 'empty' ? 'stereo' : metadata.mode, qualification: metadata.qualification, ...scope });
  if (created.status !== 'created') throw Error('create-not-acknowledged');
  const call = detail => send({ ...detail, handle: created.handle, ...scope });
  let pending = null, lastCamera = null, count = 0, waiting = 0, duplicates = 0;
  async function pump() {
    const response = await call({ action: 'pump' });
    if (response.status === 'waiting-imu') {
      if (!pending || response.diagnostic_output) throw Error('waiting-contract');
      waiting++; return;
    }
    if (response.status !== 'emitted' || !pending || response.diagnostic_output?.target_ns !== pending.source_ns)
      throw Error('one-target-emission-contract');
    await emit(response.diagnostic_output); count++; pending = null;
    const duplicate = await call(lastCamera);
    if (duplicate.status !== 'duplicate' || duplicate.diagnostic_output) throw Error('completed-retry-contract');
    duplicates++;
    const emptyPump = await call({ action: 'pump' });
    if (emptyPump.status !== 'waiting-camera' || emptyPump.diagnostic_output) throw Error('no-input-is-not-emission');
  }
  // The next event is not even passed to send() until every preceding ACK,
  // pump, output copy and lifecycle control has completed.
  for (const event of events) {
    const input = command(event);
    if (input.action === 'camera' && pending) throw Error('fixture-camera-backpressure');
    const response = await call(input);
    if (response.status !== (input.action === 'camera' ? 'accepted-camera' : 'accepted-imu')) throw Error('sensor-not-accepted');
    if (input.action === 'camera') {
      pending = input; lastCamera = input;
      const repeated = await call(input);
      if (repeated.status !== 'duplicate-pending' || repeated.diagnostic_output) throw Error('pending-retry-contract');
      duplicates++;
    }
    if (pending) await pump();
  }
  if (pending) throw Error('fixture-missing-final-lookahead');
  const finished = await call({ action: 'finish' });
  if (finished.status !== 'finished') throw Error('explicit-finish-contract');
  const closed = await call({ action: 'pump' });
  if (closed.status !== 'closed' || closed.diagnostic_output) throw Error('closed-is-not-emission');
  if ((await call({ action: 'destroy' })).status !== 'destroyed') throw Error('destroy-contract');
  return { emitted_states: count, waiting_imu_responses: waiting, duplicate_responses: duplicates,
    native_qualified_positions: 0, physical_position_qualification: false };
}
module.exports = { sequence };
