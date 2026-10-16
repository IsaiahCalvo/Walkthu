// SPDX-License-Identifier: MIT
// Port of the fixed experimental decoder. Raw pixel compatibility is not an inlier label.
export type JsonRecord = { [key: string]: any }; // Every external value is checked below before use.
export const GEOMETRIC_EDGES_PX = Object.freeze([.5, 1, 2, 4, 8, 16, 32, 64, 128]);
const statuses = ['unassociated', 'stored-current-absent', 'missing-state', 'invalid-key', 'invalid-calibration', 'invalid-projection', 'nonfinite-residual', 'finite-residual', 'invalid-host', 'nonfinite-state'];
const momentFields = 'finite_count sse_px2 rmse_px maximum_norm_px at_or_below_existing_huber_transition squared_error_overflows sse_complete norm_bin_counts';
const keyFields = 'camera id status associated stored_current host_source_ns host_camera host_kind calibrated_width calibrated_height norm_px squared_error_px2';
const phaseFields = 'metadata_complete contract_valid helper_flags source_key_count_known source_keys retained_keys dropped_keys associated_among_retained stored_current_among_retained statuses all host_self older_host other_camera_same_time residual_available_for_every_stored_current finite_residual_fraction_of_stored_current huber_transition_px observation_stddev_px keys';
const topFields = 'schema available diagnostic_target_ns binding_complete metadata_complete binding diagnostic_owner_epoch calibration_sha256 config_sha256 restart_key image_processing_identity image_processing_scope_known binding_authority phase_scope pre post callback_faults_before_seal dropped_frames norm_bin_upper_edges_px norm_bin_rule units geometric_inlier_verification visual_observability same_world_recovery_qualification physical_pose_covariance native_qualified_position qualification';
const bindingFields = 'target_ns consumed_raw_imu_ns source_clock clock_epoch frame_epoch local_instance_epoch source_emission_revision reactor_handle';
const maxBytes = 4 * 1024 * 1024;
export function need(value: unknown, reason: string): asserts value { if (!value) throw Error(reason); }
export function integer(value: unknown, cap = Number.MAX_SAFE_INTEGER): number {
  need(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= cap, 'bounded exact integer required'); return value;
}
export function finite(value: unknown): number { need(typeof value === 'number' && Number.isFinite(value) && value >= 0, 'nonnegative finite scalar required'); return value; }
export function text(value: unknown): string { need(typeof value === 'string' && value.length >= 1 && value.length <= 256, 'bounded exact text required'); return value; }
export function clock(value: unknown): bigint {
  need(typeof value === 'string' && /^(0|[1-9][0-9]{0,18})$/.test(value), 'canonical source ns string required');
  const result = BigInt(value); need(result <= BigInt('9223372036854775807'), 'signed-int64 source ns required'); return result;
}
export function digest(value: unknown): string { need(typeof value === 'string' && /^[0-9a-f]{64}$/.test(value), 'exact lowercase SHA256 required'); return value; }
export function object(value: unknown, fields?: string): JsonRecord {
  need(!!value && typeof value === 'object' && !Array.isArray(value), 'plain object required');
  const proto = Object.getPrototypeOf(value); need(proto === null || proto === Object.prototype, 'plain object required');
  if (fields) need(Object.keys(value).sort().join(' ') === fields.split(' ').sort().join(' '), 'exact object fields required');
  return value as JsonRecord;
}
/** Own data only: accessors/symbols/prototypes/holes/cycles never become sensor evidence. */
export function copyOwned(value: unknown): any {
  let nodes = 0, stringUnits = 0; const active = new Set<object>();
  const copy = (v: unknown, depth: number): any => {
    need(++nodes <= 300000 && depth <= 48, 'bounded owned JSON structure');
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'string') { stringUnits += v.length; need(stringUnits <= maxBytes, 'bounded string payload'); return v; }
    if (typeof v === 'number') { need(Number.isFinite(v), 'finite JSON number'); return v; }
    need(!!v && typeof v === 'object', 'owned JSON values only');
    need(!active.has(v), 'cyclic payload'); active.add(v);
    const array = Array.isArray(v), proto = Object.getPrototypeOf(v);
    need(array ? proto === Array.prototype : proto === Object.prototype || proto === null, 'plain owned data only');
    const properties = Object.getOwnPropertyDescriptors(v);
    need(Reflect.ownKeys(properties).every(k => typeof k === 'string'), 'symbol payload');
    for (const [key, descriptor] of Object.entries(properties)) need('value' in descriptor && key !== '__proto__', 'accessor or prototype payload');
    let result: any;
    if (array) {
      const length = integer(properties.length?.value, 100000); need(Object.keys(properties).length === length + 1, 'dense owned array required');
      result = Array.from({ length }, (_, i) => { need(!!properties[String(i)], 'array hole'); return copy(properties[String(i)].value, depth + 1); });
    } else { result = Object.create(null); for (const [key, descriptor] of Object.entries(properties)) result[key] = copy(descriptor.value, depth + 1); }
    active.delete(v); return result;
  };
  return copy(value, 0);
}
/** UTF-8 byte count with TextEncoder's replacement semantics; no DOM/global codec dependency. */
export function geometricUtf8Length(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i);
    if (unit <= 0x7f) bytes++;
    else if (unit <= 0x7ff) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff && i + 1 < value.length && value.charCodeAt(i + 1) >= 0xdc00 && value.charCodeAt(i + 1) <= 0xdfff) { bytes += 4; i++; }
    else bytes += 3;
    need(bytes <= maxBytes, 'packet byte cap');
  }
  return bytes;
}
/** JSON.parse alone discards duplicate keys. This bounded parser rejects them. */
export function strictJson(source: string): any {
  need(source.length <= maxBytes && geometricUtf8Length(source) <= maxBytes, 'packet byte cap');
  let i = 0, nodes = 0;
  const space = () => { while (/\s/.test(source[i] ?? '') && i < source.length) { need(' \t\r\n'.includes(source[i]), 'JSON whitespace'); i++; } };
  const string = (): string => {
    const start = i++; while (i < source.length) { const c = source[i++]; if (c === '"') return JSON.parse(source.slice(start, i)); if (c === '\\') i++; }
    throw Error('unterminated JSON string');
  };
  const parse = (depth: number): any => {
    need(++nodes <= 300000 && depth <= 48, 'bounded JSON structure'); space(); const c = source[i];
    if (c === '"') return string();
    if (c === '{') {
      i++; space(); const out = Object.create(null); if (source[i] === '}') { i++; return out; }
      while (true) {
        space(); need(source[i] === '"', 'JSON object key'); const key = string();
        need(!Object.hasOwn(out, key) && key !== '__proto__', 'duplicate JSON key'); space(); need(source[i++] === ':', 'JSON colon'); out[key] = parse(depth + 1); space();
        const delimiter = source[i++]; if (delimiter === '}') return out; need(delimiter === ',', 'JSON object delimiter');
      }
    }
    if (c === '[') { i++; space(); const out: any[] = []; if (source[i] === ']') { i++; return out; } while (true) { out.push(parse(depth + 1)); space(); const delimiter = source[i++]; if (delimiter === ']') return out; need(delimiter === ',', 'JSON array delimiter'); } }
    for (const [literal, value] of [['true', true], ['false', false], ['null', null]] as const) if (source.startsWith(literal, i)) { i += literal.length; return value; }
    const number = source.slice(i).match(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/); need(number, 'JSON value'); i += number[0].length;
    const value = Number(number[0]); need(Number.isFinite(value), 'nonfinite JSON'); return value;
  };
  const out = parse(0); space(); need(i === source.length, 'trailing JSON'); return out;
}
function same(a: unknown, b: number): boolean { return typeof a === 'number' && Number.isFinite(a) && Math.abs(a - b) <= Math.max(1e-12, 1e-12 * Math.max(Math.abs(a), Math.abs(b))); }
function equal(a: unknown, b: unknown): boolean { return JSON.stringify(a) === JSON.stringify(b); }
function bool(value: unknown): void { need(typeof value === 'boolean', 'explicit diagnostic boolean required'); }
function moments(input: unknown, keys: JsonRecord[], huber: number | null): void {
  const value = object(input, momentFields), norms = keys.filter(k => k.status === 'finite-residual').map(k => k.norm_px as number);
  need(integer(value.finite_count, 4096) === norms.length, 'finite denominator mismatch');
  const bins = Array<number>(10).fill(0); let sum = 0, overflow = 0, complete = true;
  for (const norm of norms) {
    let which = GEOMETRIC_EDGES_PX.findIndex(edge => norm <= edge); if (which === -1) which = 9; bins[which]++;
    const squared = norm * norm; if (!Number.isFinite(squared) || squared > Number.MAX_VALUE - sum) { overflow++; complete = false; } else if (complete) sum += squared;
  }
  need(Array.isArray(value.norm_bin_counts) && equal(value.norm_bin_counts.map((n: unknown) => integer(n, 4096)), bins), 'norm bins do not reconcile');
  bool(value.sse_complete); need(value.sse_complete === complete && integer(value.squared_error_overflows, 4096) === overflow, 'overflow/completeness mismatch');
  if (complete) { need(same(finite(value.sse_px2), sum), 'squared-pixel sum mismatch'); need(norms.length ? same(finite(value.rmse_px), Math.sqrt(sum / norms.length)) : value.rmse_px === null, 'RMSE denominator mismatch'); }
  else need(value.sse_px2 === null && value.rmse_px === null, 'overflow must remain unknown');
  need(norms.length ? same(finite(value.maximum_norm_px), Math.max(...norms)) : value.maximum_norm_px === null, 'maximum pixel norm mismatch');
  need(integer(value.at_or_below_existing_huber_transition, 4096) === norms.filter(n => huber !== null && n <= huber).length, 'Huber counter mismatch');
}
function phase(input: unknown, target: bigint | null): boolean {
  if (input === null) return false; const p = object(input, phaseFields);
  for (const name of ['metadata_complete', 'contract_valid', 'source_key_count_known', 'residual_available_for_every_stored_current']) bool(p[name]);
  const flags = integer(p.helper_flags, 15), kept = integer(p.retained_keys, 4096);
  need(p.source_key_count_known === ((flags & 7) === 0), 'source denominator availability mismatch');
  if (p.source_key_count_known) need(integer(p.source_keys) - kept === integer(p.dropped_keys), 'retained/source/drop denominator mismatch');
  else need(p.source_keys === null && p.dropped_keys === null && kept === 0, 'unknown source denominator must remain null');
  need(Array.isArray(p.keys) && p.keys.length === kept, 'key cap/denominator mismatch');
  const counts = Object.fromEntries(statuses.map(s => [s, 0])), seen = new Set<string>(); let associated = 0, stored = 0;
  for (const inputKey of p.keys) {
    const k = object(inputKey, keyFields), camera = integer(k.camera, 7); need(statuses.includes(k.status), 'unknown key status'); counts[k.status]++;
    bool(k.associated); bool(k.stored_current); associated += Number(k.associated); stored += Number(k.stored_current); need(!k.stored_current || k.associated, 'stored key must be associated');
    if (k.id === null) need(k.status === 'invalid-key' && !k.associated && !k.stored_current, 'invalid ID metadata contradiction');
    else { const id = integer(k.id, 2147483647), identity = camera + ':' + id; need(!seen.has(identity) && k.status !== 'invalid-key', 'duplicate/invalid key'); seen.add(identity); }
    const kind = integer(k.host_kind, 3);
    if (k.host_source_ns === null) need(k.host_camera === null && kind === 0, 'unknown host has no invented identity');
    else {
      const host = clock(k.host_source_ns), hc = integer(k.host_camera, 4294967295); need(k.associated && target !== null && host <= target && kind !== 0, 'host scope mismatch');
      need(!(kind === 1 && (host !== target || hc !== camera)) && !(kind === 2 && host >= target) && !(kind === 3 && (host !== target || hc === camera)), 'host classification mismatch');
    }
    if (k.status === 'unassociated') need(!k.associated && !k.stored_current && kind === 0, 'unassociated contradiction');
    if (k.status === 'stored-current-absent') need(k.associated && !k.stored_current, 'stored absence contradiction');
    if (['finite-residual', 'invalid-projection', 'nonfinite-residual', 'missing-state', 'nonfinite-state', 'invalid-calibration'].includes(k.status)) need(k.stored_current, 'projection/state requires actual stored current observation');
    if (k.status === 'finite-residual') {
      need(kind !== 0 && integer(k.calibrated_width, 2147483647) > 0 && integer(k.calibrated_height, 2147483647) > 0, 'finite residual needs host and calibrated dimensions');
      const norm = finite(k.norm_px), square = norm * norm; need(Number.isFinite(square) ? same(finite(k.squared_error_px2), square) : k.squared_error_px2 === null, 'key squared error mismatch');
    } else need(k.norm_px === null && k.squared_error_px2 === null, 'unavailable projection cannot claim numeric residual');
  }
  const actualCounts = object(p.statuses, statuses.join(' ')); for (const s of statuses) need(integer(actualCounts[s], 4096) === counts[s], 'status denominator mismatch');
  need(integer(p.associated_among_retained, 4096) === associated && integer(p.stored_current_among_retained, 4096) === stored, 'association denominator mismatch');
  for (const name of ['huber_transition_px', 'observation_stddev_px']) if (p[name] !== null) need(finite(p[name]) > 0, 'positive model metadata required');
  const groups: Record<string, JsonRecord[]> = { all: p.keys, host_self: p.keys.filter((k: JsonRecord) => k.host_kind === 1), older_host: p.keys.filter((k: JsonRecord) => k.host_kind === 2), other_camera_same_time: p.keys.filter((k: JsonRecord) => k.host_kind === 3) };
  for (const [name, keys] of Object.entries(groups)) moments(p[name], keys, p.huber_transition_px);
  need(p.residual_available_for_every_stored_current === (stored > 0 && counts['finite-residual'] === stored), 'coverage mismatch');
  need(stored ? same(finite(p.finite_residual_fraction_of_stored_current), counts['finite-residual'] / stored) : p.finite_residual_fraction_of_stored_current === null, 'projection fraction mismatch');
  if (p.metadata_complete) need(p.contract_valid && flags === 0 && p.dropped_keys === 0 && Object.keys(groups).every(g => p[g].sse_complete), 'incomplete phase promoted');
  return p.metadata_complete;
}
export function decodeGeometricPacket(input: unknown): JsonRecord | null {
  if (input === null || input === undefined) return null;
  const p = typeof input === 'string' ? strictJson(input) : copyOwned(input);
  if (typeof input !== 'string') need(geometricUtf8Length(JSON.stringify(p)) <= maxBytes, 'packet byte cap');
  object(p, topFields); need(p.schema === 'walkthu-current-observation-reprojection-v1', 'diagnostic schema mismatch');
  for (const name of ['geometric_inlier_verification', 'visual_observability', 'same_world_recovery_qualification', 'physical_pose_covariance']) need(p[name] === null, 'diagnostic cannot grant physical authority');
  need(p.native_qualified_position === false && p.qualification === 'diagnostic-only', 'qualification promotion');
  need(p.units === 'raw calibrated-image pixels and squared pixels; no robust weighting' && equal(p.phase_scope, ['PRE: stored existing current observations before triangulation/optimization', 'POST: stored current observations after optimize_and_marg']) && p.norm_bin_rule === 'first inclusive upper edge; final bin greater than128px', 'pixel units or PRE/POST scope changed');
  need(p.binding_authority === 'caller must verify actual files/scope; no physical calibration claim', 'binding authority');
  for (const name of ['available', 'binding_complete', 'metadata_complete', 'image_processing_scope_known']) bool(p[name]);
  const binding = object(p.binding, bindingFields); clock(p.diagnostic_owner_epoch); need(!p.available || p.diagnostic_owner_epoch !== '0', 'registered owner epoch missing');
  for (const name of ['calibration_sha256', 'config_sha256']) if (p[name] !== null && p[name] !== '') digest(p[name]);
  const target = p.diagnostic_target_ns === null ? null : clock(p.diagnostic_target_ns);
  for (const name of ['target_ns', 'consumed_raw_imu_ns', 'local_instance_epoch']) if (binding[name] !== null) clock(binding[name]);
  if (binding.target_ns !== null) need(clock(binding.target_ns) === target, 'diagnostic/emission target mismatch');
  if (target === null) need(p.pre === null && p.post === null, 'phase target unavailable');
  if (p.binding_complete) {
    for (const name of ['target_ns', 'consumed_raw_imu_ns', 'local_instance_epoch']) clock(binding[name]);
    need(integer(binding.source_emission_revision) === 0, 'revision mismatch'); integer(binding.reactor_handle, 4294967295);
    for (const name of ['source_clock', 'clock_epoch', 'frame_epoch']) text(binding[name]);
    for (const name of ['calibration_sha256', 'config_sha256']) digest(p[name]);
    need(p.image_processing_scope_known && typeof p.image_processing_identity === 'string' && p.image_processing_identity.length > 0 && typeof p.restart_key === 'string' && p.restart_key.length > 0, 'unknown model scope');
  }
  need(equal(p.norm_bin_upper_edges_px, GEOMETRIC_EDGES_PX), 'fixed diagnostic bins changed');
  const pre = phase(p.pre, target), post = phase(p.post, target), faults = integer(p.callback_faults_before_seal), drops = integer(p.dropped_frames);
  if (p.metadata_complete) need(p.available && p.binding_complete && pre && post && !faults && !drops, 'incomplete packet promoted'); return p;
}
