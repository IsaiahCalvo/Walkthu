// Original MIT persistent ABI caller. This file implements no estimator math.
const CAP = 1024 * 1024;
const canonicalNs = value => typeof value === 'string' && /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= 9223372036854775807n;
const freeze = value => { if (value && typeof value === 'object') { for (const child of Object.values(value)) freeze(child); Object.freeze(value); } return value; };
const codes = new Map([['created', 0], ['accepted-camera', 0], ['accepted-imu', 0], ['emitted', 0],
  ['finished', 0], ['destroyed', 0], ['waiting-camera', 1], ['waiting-imu', 1], ['duplicate', 2],
  ['duplicate-pending', 2], ['closed', 3], ['backpressure', 4], ['invalid', -1], ['failed-reset-required', -1]]);
function require(condition, reason) { if (!condition) throw Error(reason); }
function clocks(value) {
  for (const [key, item] of Object.entries(value)) {
    if (key.endsWith('_ns')) require(item === null || canonicalNs(item), 'noncanonical-ABI-source-clock:' + key);
    if (item && typeof item === 'object') clocks(item);
  }
}

/** A synchronous call never yields while the estimator owns a target. Worker IPC
 * must serialize calls; source capture/clock/frame qualification stays outside. */
export class IncrementalClient {
  #exports; #memory; #sequence = 0n; #failed = null; #handle = null; #scope = null;
  #pendingTarget = null; #lastTarget = null;
  constructor(exports) {
    for (const key of ['walkthu_alloc', 'walkthu_free', 'walkthu_call', 'walkthu_result_ptr', 'walkthu_result_len'])
      require(typeof exports[key] === 'function', 'missing-real-ABI-export:' + key);
    require(exports.memory instanceof WebAssembly.Memory, 'missing-real-ABI-memory');
    this.#exports = exports; this.#memory = exports.memory;
  }
  get failed() { return this.#failed; }
  get handle() { return this.#handle; }
  call(input) {
    if (this.#failed) throw Error('poisoned-worker-requires-fresh-instance:' + this.#failed);
    let pointer = null;
    try {
      require(input && typeof input === 'object' && !Array.isArray(input), 'command-object');
      require(['create', 'destroy', 'imu', 'camera', 'pump', 'finish'].includes(input.action), 'unsupported-action');
      require(!Object.hasOwn(input, 'request_id'), 'request-identity-is-caller-owned');
      if (Object.hasOwn(input, 'source_ns')) require(canonicalNs(input.source_ns), 'source-clock-must-be-exact-string');
      const request = (this.#sequence++).toString();
      const command = { ...input, request_id: request };
      const text = JSON.stringify(command);
      require(text.length * 3 <= CAP, 'input-pessimistic-UTF8-reservation');
      const bytes = new TextEncoder().encode(text); require(bytes.length > 0 && bytes.length <= CAP, 'input-cap');
      pointer = this.#exports.walkthu_alloc(bytes.length);
      require(Number.isSafeInteger(pointer) && pointer > 0 && pointer + bytes.length <= this.#memory.buffer.byteLength, 'input-pointer-range');
      new Uint8Array(this.#memory.buffer, pointer, bytes.length).set(bytes);
      const code = this.#exports.walkthu_call(pointer, bytes.length);
      const start = this.#exports.walkthu_result_ptr(), length = this.#exports.walkthu_result_len();
      require(Number.isSafeInteger(start) && start > 0 && Number.isSafeInteger(length) && length > 0 && length <= CAP && start + length <= this.#memory.buffer.byteLength, 'output-pointer-range');
      // Copy before free, memory growth or the next ABI call can invalidate views.
      const owned = new Uint8Array(this.#memory.buffer, start, length).slice();
      const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(owned));
      require(value.request_id === request && codes.has(value.status) && codes.get(value.status) === code, 'stale-or-unknown-ABI-response');
      require(value.native_qualified_position === false && value.metric_pose === null && value.walking_heading === null && value.physical_floor === null, 'unqualified-ABI-cannot-promote-physical-position');
      clocks(value);
      require(Object.hasOwn(value, 'ingested_imu_ns') && Object.hasOwn(value, 'consumed_imu_ns'), 'missing-consumption-provenance');
      if (value.consumed_imu_ns !== null)
        require(canonicalNs(value.ingested_imu_ns) && BigInt(value.consumed_imu_ns) <= BigInt(value.ingested_imu_ns), 'consumption-exceeds-ingestion');
      if (value.status === 'created') {
        require(input.action === 'create', 'unexpected-create-response');
        require(this.#handle === null && Number.isSafeInteger(value.handle) && value.handle > 0 && value.handle <= 2147483647, 'create-handle-contract');
        this.#handle = value.handle;
        this.#scope = Object.fromEntries(['source_clock', 'clock_epoch', 'frame_epoch'].map(key => [key, input[key]]));
      } else if (value.status === 'destroyed') {
        require(input.action === 'destroy', 'unexpected-destroy-response');
        this.#handle = null; this.#scope = null; this.#pendingTarget = null; this.#lastTarget = null;
      }
      if (this.#scope) for (const [key, expected] of Object.entries(this.#scope)) require(value[key] === expected, 'response-source-scope-change');
      if (value.status === 'accepted-camera') {
        require(input.action === 'camera' && this.#pendingTarget === null && canonicalNs(input.source_ns), 'pending-camera-contract');
        this.#pendingTarget = input.source_ns;
      }
      if (value.status === 'accepted-imu') require(input.action === 'imu' && value.ingested_imu_ns === input.source_ns, 'imu-ingestion-acknowledgement');
      if (value.status.startsWith('waiting-')) require(input.action === 'pump' && !value.diagnostic_output, 'waiting-is-not-emission');
      require((value.status === 'emitted') === Object.hasOwn(value, 'diagnostic_output'), 'emission-payload-discriminator');
      if (value.diagnostic_output) {
        const row = value.diagnostic_output;
        require(input.action === 'pump' && row.target_ns === this.#pendingTarget &&
          (this.#lastTarget === null || BigInt(row.target_ns) > BigInt(this.#lastTarget)), 'emission-target-or-revision');
        require(row.revision === 0 && typeof row.finite === 'boolean' &&
          typeof row.synthetic_support_eligible === 'boolean', 'emission-revision-and-flags');
        for (const key of ['target_ns', 'consumed_imu_ns', 'emission_steady_ns', 'receipt_steady_ns', 'maximum_consumed_imu_gap_ns'])
          require(canonicalNs(row[key]), 'missing-emission-clock:' + key);
        require(row.consumed_imu_ns === value.consumed_imu_ns && canonicalNs(value.ingested_imu_ns) &&
          BigInt(row.consumed_imu_ns) >= BigInt(row.target_ns) &&
          BigInt(row.receipt_steady_ns) >= BigInt(row.emission_steady_ns), 'emission-clock-order');
        if (row.synthetic_support_eligible) require(row.finite && row.source_valid === true && row.support_lost === false &&
          BigInt(row.consumed_imu_ns) - BigInt(row.target_ns) <= 10000000n &&
          BigInt(row.maximum_consumed_imu_gap_ns) <= 20000000n &&
          Number.isSafeInteger(row.support_count) && row.support_count >= 30 &&
          Number.isSafeInteger(row.persistent_ids) && row.persistent_ids >= 30 &&
          Number.isFinite(row.pixel_bbox_area_ratio) && row.pixel_bbox_area_ratio >= .05 && row.pixel_bbox_area_ratio <= 1,
          'unsupported-synthetic-eligibility');
        for (const [key, expected] of Object.entries(this.#scope)) require(row[key] === expected, 'emitted-source-scope-change');
        require(value.status === 'emitted' && row.native_qualified_position === false && row.sensor_to_host_mapping === null &&
          row.native_build === null && row.physical_up_qualification === null && row.graph_health === null && row.optimizer_health === null, 'diagnostic-output-provenance');
        if (row.finite === true) {
          require(Array.isArray(row.position) && row.position.length === 3 && row.position.every(Number.isFinite) &&
            Array.isArray(row.quaternion_wxyz) && row.quaternion_wxyz.length === 4 && row.quaternion_wxyz.every(Number.isFinite), 'finite-pose-shape');
        } else require(row.position === null && row.quaternion_wxyz === null, 'nonfinite-pose-must-be-null');
        this.#lastTarget = row.target_ns; this.#pendingTarget = null;
      }
      if (code < 0) this.#failed = value.reason || value.status;
      return freeze(value);
    } catch (error) { this.#failed = String(error.message || error); throw error; }
    finally {
      // An exception may interrupt C++ without unwinding. Never re-enter that
      // poisoned instance even to free a buffer; terminate its worker instead.
      if (pointer !== null && !this.#failed) {
        try { require(this.#exports.walkthu_free(pointer) === 0, 'buffer-free-failed'); }
        catch (error) { this.#failed = String(error.message || error); throw error; }
      }
    }
  }
  command(action, detail = {}) {
    require(this.#handle !== null && this.#scope, 'create-required-before-input');
    return this.call({ ...detail, action, handle: this.#handle, ...this.#scope });
  }
}
