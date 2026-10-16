/* Aggregate-only local audit. Requires installed repo TypeScript; never prints a trace or coordinates. */
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const input = process.argv[2];
const output = process.argv[3];
if (!input || !output) throw new Error('Usage: node scripts/audit-phone-lab-adapter.cjs /local/recording.json /external/aggregate.json ios|android [synthetic|private|unspecified]');
const target = path.resolve(output);
if (target === root || target.startsWith(root + path.sep)) throw new Error('Keep audit output outside Git');
if (fs.statSync(input).size > 16 * 1024 * 1024) throw new Error('Recording exceeds bounded audit size');
const raw = fs.readFileSync(input);
const recording = JSON.parse(raw);
if (recording.format !== 'walkthu-motion-check/v1' || !Array.isArray(recording.events) || recording.events.length > 30000) throw new Error('Unsupported recording');
const sourceHashes = {}, modules = new Map();
function load(name) {
  if (!['phone-lab', 'phone-lab-camera'].includes(name)) throw new Error('Unexpected adapter dependency');
  if (modules.has(name)) return modules.get(name).exports;
  const source = fs.readFileSync(path.join(root, 'packages/shared/src/indoor', name + '.ts'), 'utf8');
  sourceHashes[name] = crypto.createHash('sha256').update(source).digest('hex');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const loaded = { exports: {} }; modules.set(name, loaded);
  new Function('module', 'exports', 'require', compiled)(loaded, loaded.exports, dependency => {
    if (dependency !== './phone-lab-camera') throw new Error('Unexpected adapter dependency');
    return load('phone-lab-camera');
  });
  return loaded.exports;
}
const { PhoneLabAdapter } = load('phone-lab');
// Platform is an explicit audit argument, never inferred from a sensor axis or source timestamp.
const platform = process.argv[4];
if (!['ios', 'android'].includes(platform)) throw new Error('Supply explicit ios or android as fourth argument');
const evidenceClass = process.argv[5] ?? 'unspecified';
if (!['synthetic', 'private', 'unspecified'].includes(evidenceClass)) throw new Error('Unsupported evidence class');
const adapter = new PhoneLabAdapter({ sessionId: 'authorized-local-audit', epoch: 'recording-start', platform, device: recording.device });
let knownUnobservedReadAttempts = 0n;
const summary = { evidence: evidenceClass + ' recording, boundary mechanics only; no physical position/heading evaluation',
  input_sha256: crypto.createHash('sha256').update(raw).digest('hex'),
  adapter_sha256: sourceHashes['phone-lab'], source_sha256: sourceHashes,
  raw_event_count: recording.events.length, accepted: 0, rejected: 0, reasons: {}, channels: {},
  activity_statuses: {}, tracking_event_kinds: {}, mapped_native_observations: 0,
  camera_candidates: { total: 0, status_observations: 0, pixel_summaries: 0, states: {},
    mapped_acquisition_clocks: 0, known_unobserved_read_attempts: 0 },
  source_qualification: 'conditional API hypothesis; native binary/frame qualification unknown' };
for (const [index, event] of recording.events.entries()) {
  const result = adapter.accept(event, index);
  summary[result.accepted ? 'accepted' : 'rejected']++;
  summary.reasons[result.reason] = (summary.reasons[result.reason] ?? 0) + 1;
  summary.activity_statuses[result.activityStatus.status] = (summary.activity_statuses[result.activityStatus.status] ?? 0) + 1;
  if (result.cameraCandidate) {
    const { observation, unobservedReadAttempts } = result.cameraCandidate;
    summary.camera_candidates.total++;
    summary.camera_candidates[observation.kind === 'camera-status' ? 'status_observations' : 'pixel_summaries']++;
    const state = observation.kind === 'camera-status' ? observation.status : observation.state;
    summary.camera_candidates.states[state] = (summary.camera_candidates.states[state] ?? 0) + 1;
    if (observation.receiptClock.semantics === 'acquisition' && observation.receiptClock.mappedSessionMs !== null) summary.camera_candidates.mapped_acquisition_clocks++;
    if (unobservedReadAttempts !== null) knownUnobservedReadAttempts += BigInt(unobservedReadAttempts);
  }
  for (const observation of result.observations) {
    const channel = summary.channels[observation.channel] ??= { count: 0, source_clock_semantics: {}, units: {} };
    channel.count++;
    channel.source_clock_semantics[observation.clock.semantics] = (channel.source_clock_semantics[observation.clock.semantics] ?? 0) + 1;
    channel.units[observation.unit] = (channel.units[observation.unit] ?? 0) + 1;
    if (observation.clock.mappedSessionMs !== null) summary.mapped_native_observations++;
  }
  for (const event of result.trackingEvents) summary.tracking_event_kinds[event.kind] = (summary.tracking_event_kinds[event.kind] ?? 0) + 1;
}
summary.camera_candidates.known_unobserved_read_attempts = knownUnobservedReadAttempts <= BigInt(Number.MAX_SAFE_INTEGER)
  ? Number(knownUnobservedReadAttempts) : null;
summary.camera_candidates.known_unobserved_read_attempts_exact = knownUnobservedReadAttempts.toString();
summary.camera_candidates.known_unobserved_read_attempts_overflow = knownUnobservedReadAttempts > BigInt(Number.MAX_SAFE_INTEGER);
if (!raw.equals(fs.readFileSync(input))) throw new Error('Raw source changed during audit');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(summary, null, 2) + '\n');
console.log('Aggregate audit saved outside Git; no trace values printed.');
