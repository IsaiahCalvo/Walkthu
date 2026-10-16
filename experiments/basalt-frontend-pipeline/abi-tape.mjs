// Original MIT. External exact call-boundary evidence; no estimator or replay.
import fs from 'node:fs';
import crypto from 'node:crypto';

const sha = value => crypto.createHash('sha256').update(value).digest('hex');
export function openAbiTape(file, { moduleSha256, hostSha256, files }, cap = 32*1024*1024) {
  if (!Number.isSafeInteger(cap) || cap < 1024 || cap > 32*1024*1024 ||
      !/^[0-9a-f]{64}$/.test(moduleSha256) || !/^[0-9a-f]{64}$/.test(hostSha256) ||
      Object.keys(files).sort().join() !== 'calibration.json,config.json' ||
      Object.values(files).some(value => typeof value !== 'string' || Buffer.byteLength(value) > 65536)) throw Error('exact-bounded-tape-header');
  const fd = fs.openSync(file, 'wx'), digest = crypto.createHash('sha256');
  let bytes = 0, ordinal = 0, closed = false;
  const write = value => {
    if (closed) throw Error('tape-closed');
    const data = JSON.stringify(value, (_key, item) => {
      if (typeof item === 'number' && !Number.isFinite(item) || ['undefined', 'bigint', 'function', 'symbol'].includes(typeof item)) throw Error('non-JSON-tape-input');
      return item;
    })+'\n';
    const count = Buffer.byteLength(data);
    if (count > 1024*1024 || bytes+count > cap) throw Error('bounded-ABI-tape');
    if (fs.writeSync(fd, data) !== count) throw Error('incomplete-ABI-tape');
    bytes += count; digest.update(data);
  };
  try { write({ kind: 'header', format: 'walkthu-basalt-abi-tape-v1', moduleSha256, hostSha256, files,
    fileSha256: Object.fromEntries(Object.entries(files).map(([key, value]) => [key, sha(value)])) }); }
  catch (error) { fs.closeSync(fd); throw error; }
  return {
    beforeCall(input) { write({ kind: 'call', ordinal, input }); ordinal++; },
    close({ status, hostRetirement = null }) {
      if (closed) throw Error('tape-already-closed');
      try { write({ kind: 'footer', status, callCount: ordinal, hostRetirement,
        internalHostDisposeIsNotWrapperCall: true, completeness: 'wrapper-issued calls only; a terminal footer is required' }); }
      finally { closed = true; fs.closeSync(fd); }
      return { bytes, sha256: digest.digest('hex'), callCount: ordinal, status };
    }
  };
}
