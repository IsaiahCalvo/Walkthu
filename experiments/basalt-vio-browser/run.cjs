// Original MIT. Browser candidate never receives reference outputs or truth.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { chromium } = require(process.env.WALKTHU_PLAYWRIGHT_MODULE || '/workspace/Survey/node_modules/playwright');
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
const external = '/workspace/scratch/basalt-vio-browser-external';
const source = '/workspace/scratch/basalt-vio-wasm-external';
const names = ['stereo', 'mono', 'empty', 'stereo-prefix', 'stereo-future'];
const runId = crypto.randomUUID(), directory = path.join(external, 'runs', runId);
fs.mkdirSync(directory, { recursive: true });
const resultPath = path.join(directory, 'result.json');
const result = { run_id: runId, status: 'pending', passed: false, qualification: false,
  source_to_host_mapping: null, cases: Object.fromEntries(names.map(name => [name, { status: 'not-executed' }])),
  controls: Object.fromEntries(['normal', 'throw', 'malformed'].map(name => [name, { status: 'not-executed' }])),
  candidate_receives_truth_or_reference: false };
function receipt() { fs.writeFileSync(resultPath, JSON.stringify(result, null, 2) + '\n'); }
receipt();
function totalBytes(root) {
  return fs.readdirSync(root, { withFileTypes: true }).reduce((n, item) => {
    const p = path.join(root, item.name);
    if (item.isSymbolicLink()) throw Error('external-artifact-symlink');
    return n + (item.isDirectory() ? totalBytes(p) : fs.statSync(p).size);
  }, 0);
}
function reserve(bytes) {
  if (totalBytes(external) + bytes > 128 * 1024 * 1024) throw Error('artifact-reservation-cap');
  const stat = fs.statfsSync(external);
  if (stat.bavail * stat.bsize < bytes) throw Error('disk-reservation-unavailable');
}
async function main() {
  const prepared = JSON.parse(fs.readFileSync(path.join(external, 'preparation.json')));
  for (const [name, expected] of [['host.ts', prepared.host_source_sha256], ['protocol.md', prepared.protocol_sha256]])
    if (sha(fs.readFileSync(path.join(__dirname, name))) !== expected) throw Error('prepared-source-mismatch:' + name);
  const bundle = fs.readFileSync(path.join(external, 'host.js'), 'utf8');
  if (sha(bundle) !== prepared.bundle_sha256) throw Error('prepared-bundle-mismatch');
  const shimReceipt = fs.readFileSync(path.join(external, 'source-receipt.json'));
  if (sha(shimReceipt) !== prepared.shim_receipt_sha256) throw Error('shim-receipt-mismatch');
  for (const [name, identity] of Object.entries(JSON.parse(shimReceipt).files))
    if (sha(fs.readFileSync(path.join(external, 'source', name))) !== identity.sha256) throw Error('shim-source-changed:' + name);
  const stageBytes = fs.readFileSync(path.join(source, 'execution-stage2.json'));
  const stage = JSON.parse(stageBytes);
  const manifestBytes = fs.readFileSync(path.join(__dirname, '../basalt-vio-wasm/results/stage2/manifest.json'));
  if (sha(manifestBytes) !== '96db9b61855ec7b032c98b0023b49a0faac315d748b95193e5acaca5faf5a630') throw Error('stage2-manifest-identity');
  const manifest = JSON.parse(manifestBytes);
  if (sha(stageBytes) !== manifest.aggregate_files['execution-stage2.json']) throw Error('stage2-receipt-identity');
  if (stage.passed !== true || stage.source_unchanged !== true || stage.native_qualified_positions !== 0) throw Error('missing-stage2-success');
  for (const [name, expected] of Object.entries(stage.source_freeze))
    if (sha(fs.readFileSync(path.join(__dirname, '../basalt-vio-wasm', name))) !== expected) throw Error('stage2-source-changed:' + name);
  const module = fs.readFileSync(path.join(source, 'basalt-vio.wasm'));
  if (module.length > 64 * 1024 * 1024 || sha(module) !== stage.module_sha256 ||
      sha(module) !== 'f42f6def28a5b4fd5770440fb3a35f4f232e3a3452638f37152dc4f8657dc91d') throw Error('module-identity');
  const calibrationSha = '6286c43a43b2cce8f4c3974765106a8da13c357b888d4a5c44f085616e96a04c';
  const configSha = '3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d';
  const files = {}; let inputBytes = 0;
  for (const name of names) {
    files[name] = {};
    for (const file of ['events.jsonl', 'calibration.json', 'config.json']) {
      const bytes = fs.readFileSync(path.join(source, 'cases-stage2', name, file));
      inputBytes += bytes.length;
      const expected = file === 'events.jsonl' ? stage.cases[name].input_sha256 : file === 'calibration.json' ? calibrationSha : configSha;
      if (bytes.length > 16 * 1024 * 1024 || sha(bytes) !== expected) throw Error('input-identity:' + name + ':' + file);
      files[name][file] = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    }
  }
  if (inputBytes > 32 * 1024 * 1024) throw Error('all-input-cap');
  reserve(48 * 1024 * 1024);
  result.module_sha256 = sha(module); result.stage2_receipt_sha256 = sha(stageBytes);
  result.preparation = prepared; result.input_bytes = inputBytes;
  result.source_freeze = Object.fromEntries(['host.ts', 'run.cjs', 'score.py', 'protocol.md', 'bounded.py', 'prepare.cjs', 'host.test.cjs'].map(name => [name, sha(fs.readFileSync(path.join(__dirname, name)))]));
  receipt();
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    result.browser_version = browser.version();
    const page = await browser.newPage();
    const requests = [], errors = [];
    page.on('request', request => requests.push(request.url()));
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.abort()); // no network, image, customer or reference fetch
    async function execute(bytes, input, args, kind, timeoutMs) {
      if (!(timeoutMs > 0)) throw Error('runtime-budget-exhausted');
      reserve(48 * 1024 * 1024);
      return page.evaluate(({ code, payload, timeoutMs }) => new Promise((resolve, reject) => {
        const workerSource = code + '\nonmessage=async(event)=>{try{postMessage({result:await WalkthuBasaltHost.run(event.data)})}catch(error){postMessage({error:String(error.stack||error)})}}';
        const url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
        const worker = new Worker(url);
        const finish = (callback, value) => { clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url); callback(value); };
        const timer = setTimeout(() => finish(reject, Error('browser-worker-timeout')), timeoutMs);
        worker.onerror = event => finish(reject, Error(event.message));
        worker.onmessage = event => finish(resolve, event.data);
        worker.postMessage(payload);
      }), { code: bundle, payload: { module: bytes.toString('base64'), files: input, args, kind }, timeoutMs });
    }
    for (const name of ['normal', 'throw']) {
      const bytes = fs.readFileSync(path.join(source, `catch-control-${name}.wasm`));
      // Controls are pinned by the stage2 build receipt, checked before launch.
      if (sha(bytes) !== manifest.external_artifacts[`catch-control-${name}.wasm`].sha256) throw Error('control-artifact-identity:' + name);
      result.controls[name] = { status: 'pending' }; receipt();
      let value;
      try { value = await execute(bytes, {}, [], 'control', 5000); }
      catch (error) { result.controls[name] = { status: 'failed', timed_out: String(error).includes('timeout'), error: String(error) }; receipt(); throw error; }
      result.controls[name] = { status: 'completed', failed: !!value.error, exit_code: value.result?.exitCode ?? null,
        hard_exception_marker: !!value.error?.includes('unsupported-cxx-exception-path:') };
      if (name === 'normal' ? value.error || value.result.exitCode !== 0 : !value.error?.includes('unsupported-cxx-exception-path:')) throw Error('control-contract:' + name);
      receipt();
    }
    result.controls.malformed = { status: 'pending' }; receipt();
    let malformed;
    try { malformed = await execute(module, { ...files.stereo, 'events.jsonl': '{invalid}\n' },
      ['/run/events.jsonl', '/run/calibration.json', '/run/config.json', '/run/output.jsonl'], 'estimator', 5000); }
    catch (error) { result.controls.malformed = { status: 'failed', timed_out: String(error).includes('timeout'), error: String(error) }; receipt(); throw error; }
    result.controls.malformed = { status: 'completed', hard_exception_marker: !!malformed.error?.includes('unsupported-cxx-exception-path:') };
    if (!result.controls.malformed.hard_exception_marker) throw Error('malformed-input-did-not-fail-closed');
    const started = performance.now();
    for (const name of names) {
      const remaining = 120000 - (performance.now() - started);
      result.cases[name] = { status: 'pending' }; receipt();
      let value;
      try {
        value = await execute(module, files[name], ['/run/events.jsonl', '/run/calibration.json', '/run/config.json', '/run/output.jsonl'], 'estimator', Math.min(30000, remaining));
      } catch (error) {
        result.cases[name] = { status: 'failed', timed_out: String(error).includes('timeout'), error: String(error) };
        receipt(); throw error;
      }
      result.cases[name] = { status: value.error ? 'failed' : 'completed', error: value.error ?? null };
      if (value.error) { receipt(); throw Error('candidate-failed:' + name); }
      for (const field of ['output', 'stdout', 'stderr']) {
        const text = value.result[field];
        if (Buffer.byteLength(text) > 16 * 1024 * 1024) throw Error('output-file-cap');
        fs.writeFileSync(path.join(directory, name + '-' + field + '.txt'), text);
      }
      const { output, stdout, stderr, ...aggregate } = value.result;
      result.cases[name] = { ...aggregate, status: 'completed', output_sha256: sha(output), output_bytes: Buffer.byteLength(output),
        input_sha256: stage.cases[name].input_sha256, expected_queries: stage.cases[name].camera_queries };
      if (aggregate.exitCode !== 0) { receipt(); throw Error('candidate-nonzero:' + name); }
      receipt();
    }
    result.candidate_wall_ms = performance.now() - started;
    result.network_requests = requests; result.page_errors = errors;
    if (requests.length || errors.length) throw Error('unexpected-browser-network-or-page-error');
    if (Object.entries(result.source_freeze).some(([name, digest]) => sha(fs.readFileSync(path.join(__dirname, name))) !== digest)) throw Error('host-source-changed-during-candidates');
    result.status = 'candidates-completed-awaiting-independent-comparison';
  } finally { await browser.close(); }
}
main().then(() => { receipt(); console.log(JSON.stringify({ run_id: runId, status: result.status, result_path: resultPath })); })
  .catch(error => { result.status = 'failed'; result.failure = String(error.stack || error); receipt(); console.error(result.failure); process.exitCode = 1; });
