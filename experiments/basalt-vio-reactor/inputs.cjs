// Original MIT. Exact source-clock parsing for the existing authored fixture.
// This is a narrow event schema, not a general-purpose JSON number rewriter.
const fs = require('node:fs');
const ns = value => typeof value === 'string' && /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= 9223372036854775807n;
function parseLine(raw) {
  if (raw.length > 1024 * 1024) throw Error('event-line-cap');
  const matches = [...raw.matchAll(/"t_ns"\s*:\s*([0-9]+)(?=\s*[,}])/g)];
  const text = raw.replace(/("t_ns"\s*:\s*)([0-9]+)(?=\s*[,}])/g, '$1"$2"');
  const row = JSON.parse(text);
  if (row.type === 'metadata') {
    if (matches.length || Object.hasOwn(row, 't_ns')) throw Error('metadata-clock');
    return row;
  }
  if (matches.length !== 1 || !ns(row.t_ns)) throw Error('source-clock-not-canonical-integer');
  if (!['imu', 'camera'].includes(row.type)) throw Error('unknown-source-type');
  return row;
}
function readEvents(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > 16 * 1024 * 1024) throw Error('source-file-cap-or-type');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(file));
  const lines = text.split('\n').filter(line => line.trim());
  if (lines.length > 100000) throw Error('source-row-cap');
  const [metadata, ...events] = lines.map(parseLine);
  if (!metadata || metadata.type !== 'metadata' || !events.length || events.some(row => row.type === 'metadata')) throw Error('metadata-order');
  for (const key of ['source_clock', 'clock_epoch', 'frame_epoch'])
    if (typeof metadata[key] !== 'string' || !metadata[key].length || metadata[key].length > 256) throw Error('source-scope');
  if (metadata.qualification !== 'authored-simulation-only' || !['mono', 'stereo', 'empty'].includes(metadata.mode)) throw Error('fixture-role');
  let previous = null;
  for (const row of events) {
    if (previous !== null && BigInt(row.t_ns) < previous) throw Error('source-event-order');
    previous = BigInt(row.t_ns);
  }
  return { metadata, events };
}
function command(row) {
  if (row.type === 'imu') return { action: 'imu', source_ns: row.t_ns, accel: row.accel, gyro: row.gyro };
  if (row.type === 'camera') return { action: 'camera', source_ns: row.t_ns, capture_id: row.capture_id,
    observations: row.observations, source_valid: true };
  throw Error('not-a-sensor-event');
}
module.exports = { parseLine, readEvents, command };
