/* Original MIT-scoped orchestration. No estimator math or pose production. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function regular(file, cap) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > cap) throw Error('Invalid/bounded regular file: ' + path.basename(file));
  const bytes = fs.readFileSync(file);
  if (bytes.length !== stat.size) throw Error('Input changed while reading');
  return bytes;
}
function atomic(file, value) {
  const tmp = file + '.pending-' + crypto.randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
  fs.renameSync(tmp, file);
}
async function checkedRun({ runsRoot, command, args, inputs = [], outputs, timeoutMs = 60000, validate = () => {} }) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) throw Error('Deadline outside 1..60000ms');
  if (!Array.isArray(outputs) || outputs.length < 1 || outputs.length > 8) throw Error('Bounded expected outputs required');
  const names = [...inputs.map(x => x.name), ...outputs];
  if (names.some(n => typeof n !== 'string' || !/^[a-zA-Z0-9_.-]{1,80}$/.test(n) || n === '.' || n === '..' || n === 'receipt.json') || new Set(names).size !== names.length) throw Error('Unique nonreserved owned filenames required');
  if (inputs.length > 8) throw Error('Input count cap');
  fs.mkdirSync(runsRoot, { recursive: true });
  const runId = crypto.randomUUID(), runDir = path.join(runsRoot, runId);
  fs.mkdirSync(runDir); // exclusive owned directory: never delete another invocation's files
  const receipt = {
    format: 'basalt-checked-run-v1', runId, state: 'pending', startedAt: new Date().toISOString(),
    runnerSha256: digest(fs.readFileSync(__filename)), command, args,
    timeoutMs, inputs: {}, outputs: {}, exitCode: null, signal: null,
    scope: 'Orchestration only; numeric evidence comes from this invocation outputs.'
  };
  const current = path.join(runsRoot, 'current.json');
  // Publish before copying/loading or launching long work; external kill leaves pending.
  atomic(path.join(runDir, 'receipt.json'), receipt); atomic(current, receipt);
  const publish = () => {
    atomic(path.join(runDir, 'receipt.json'), receipt);
    let owner; try { owner = JSON.parse(regular(current, 65536)).runId; } catch {}
    if (owner === runId) atomic(current, receipt);
  };
  let child, timer, timeout = false, interrupted = null;
  const kill = () => { if (child?.pid) { try { process.kill(-child.pid, 'SIGKILL'); } catch {} } };
  const onTerm = signal => { interrupted = signal; kill(); };
  const sigterm = () => onTerm('SIGTERM'), sigint = () => onTerm('SIGINT');
  try {
    for (const input of inputs) {
      const cap = input.maxBytes ?? 16 * 1024 * 1024;
      if (!Number.isSafeInteger(cap) || cap < 1 || cap > 16 * 1024 * 1024) throw Error('Input byte cap');
      const bytes = regular(input.file, cap);
      fs.writeFileSync(path.join(runDir, input.name), bytes, { flag: 'wx' });
      receipt.inputs[input.name] = { bytes: bytes.length, sha256: digest(bytes) };
    }
    publish();
    process.once('SIGTERM', sigterm); process.once('SIGINT', sigint);
    const exit = await new Promise((resolve, reject) => {
      child = spawn(command, args.map(a => a.replaceAll('{runDir}', runDir)), { detached: true, stdio: 'ignore', shell: false, env: { ...process.env, CHECKED_RUN_OUTPUT_DIR: runDir } });
      receipt.childPid = child.pid ?? null; publish();
      child.once('error', reject); child.once('exit', (code, signal) => resolve({ code, signal }));
      timer = setTimeout(() => { timeout = true; kill(); }, timeoutMs);
    });
    receipt.exitCode = timeout ? 124 : interrupted ? (interrupted === 'SIGTERM' ? 143 : 130) : exit.code === null ? 1 : exit.code;
    receipt.signal = interrupted || exit.signal;
    if (receipt.exitCode !== 0) throw Error(timeout ? 'deadline-exceeded' : interrupted ? 'runner-interrupted' : 'child-nonzero-exit');
    const parsed = {};
    for (const name of outputs) {
      const bytes = regular(path.join(runDir, name), 2 * 1024 * 1024);
      parsed[name] = JSON.parse(bytes);
      receipt.outputs[name] = { bytes: bytes.length, sha256: digest(bytes) };
    }
    const validation = validate(parsed, receipt);
    if (validation && typeof validation.then === 'function') {
      Promise.resolve(validation).catch(() => {}); // consume rejection; async validators are explicitly unsupported
      throw Error('async-validator-not-supported');
    }
    receipt.state = 'success';
  } catch (error) {
    receipt.state = 'failed'; if (receipt.exitCode === null || receipt.exitCode === 0) receipt.exitCode = 1;
    receipt.reason = String(error.message).slice(0, 200); // no stack/raw data
  } finally {
    clearTimeout(timer); process.removeListener('SIGTERM', sigterm); process.removeListener('SIGINT', sigint);
    receipt.finishedAt = new Date().toISOString(); publish();
  }
  return receipt;
}
module.exports = { checkedRun };
if (require.main === module) {
  const external = process.argv[2];
  if (!external) throw Error('Supply external build prefix');
  checkedRun({
    runsRoot: path.join(external, 'checked-runs'), command: process.execPath,
    args: ['{runDir}/check-source.cjs', '{runDir}'],
    inputs: [{ name: 'component.wasm', file: path.join(external, 'component.wasm') }, { name: 'native-results.json', file: path.join(external, 'native-results.json'), maxBytes: 1048576 }, { name: 'check-source.cjs', file: path.join(__dirname, 'check.cjs'), maxBytes: 1048576 }],
    outputs: ['execution.json'], timeoutMs: 60000,
    validate: (out, receipt) => {
      const d = out['execution.json'];
      if (d.wasmSha256 !== receipt.inputs['component.wasm'].sha256 || d.wasmBytes !== receipt.inputs['component.wasm'].bytes || d.node?.assertions !== 506 || d.browser?.result?.assertions !== 506 || d.node?.maxNativeDifference !== 0 || d.browser?.result?.maxNativeDifference !== 0 || d.browser?.unsupportedHostCalls?.length !== 0 || Object.keys(d.browser?.hostCalls || {}).length !== 0) throw Error('Unexpected actual checker evidence');
    }
  }).then(receipt => { console.log(JSON.stringify(receipt)); process.exitCode = receipt.exitCode; });
}
