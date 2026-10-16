// Original MIT. Actual persistent module, one command ACK before later input.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { Worker } = require('node:worker_threads');
const { readEvents, command } = require('../basalt-vio-reactor/inputs.cjs');
const { sequence } = require('../basalt-vio-reactor/sequence.cjs');
const { nativeTransport, expectedNativeRejection } = require('./native-transport.cjs');
const { freshOwners } = require('./lifecycle.cjs');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, value, i, all) => i % 2 ? pairs : [...pairs, [value, all[i + 1]]], []));
const runtime = args['--runtime'];
if (!['native', 'node', 'browser'].includes(runtime)) throw Error('explicit-runtime-required');
for (const key of ['--module', '--module-sha256', '--host', '--host-sha256', '--external', '--build-receipt', '--build-receipt-sha256', '--preparation', '--preparation-sha256']) if (!args[key]) throw Error('missing-argument:' + key);
const root = path.resolve(args['--external']), runId = crypto.randomUUID(), directory = path.join(root, 'runs', runId);
if (root !== '/workspace/scratch/basalt-incremental-support-external') throw Error('dedicated-external-root-required');
for (let parent = root; parent !== path.dirname(parent); parent = path.dirname(parent))
  if (fs.existsSync(parent) && fs.lstatSync(parent).isSymbolicLink()) throw Error('external-symlink-ancestor');
fs.mkdirSync(directory, { recursive: true });
const resultPath = path.join(directory, 'result.json');
const originals = ['stereo', 'mono', 'empty', 'stereo-prefix', 'stereo-future'];
const names = [...originals, 'mono-empty', 'mono-recycled'];
const malformedControls = ['invalid-gyro-shape', 'invalid-source-valid', 'fractional-feature-id'];
const controls = [...malformedControls,'fresh-owner-no-stale-packet'];
const result = { run_id: runId, runtime, status: 'pending', passed: false, native_qualified_positions: 0,
  candidate_receives_truth_or_reference: false, cases: Object.fromEntries(names.map(name => [name, { status: 'not-executed', expected_queries: name === 'stereo-prefix' ? 61 : 121, emitted_states: 0 }])),
  controls: Object.fromEntries(controls.map(name => [name, { status: 'not-executed' }])) };
const save = () => fs.writeFileSync(resultPath, JSON.stringify(result, null, 2) + '\n');
save();
function read(file, cap) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > cap) throw Error('input-file-cap-or-type');
  return fs.readFileSync(file);
}
function bytes(root) {
  return fs.readdirSync(root, { withFileTypes: true }).reduce((size, item) => {
    const name = path.join(root, item.name);
    if (item.isSymbolicLink()) throw Error('artifact-symlink');
    return size + (item.isDirectory() ? bytes(name) : fs.statSync(name).size);
  }, 0);
}
function reserve(size) {
  if (bytes(root) + size > 1024 * 1024 * 1024) throw Error('artifact-cap');
  const stat = fs.statfsSync(root); if (stat.bavail * stat.bsize < size) throw Error('disk-reservation');
}
const workerLoop = `let session; globalThis.onmessage=async(event)=>{const {id,kind,payload}=event.data;try{let result;if(kind==='init'){session=await WalkthuBasaltReactor.create(payload);result={ready:true}}else if(kind==='call'){if(!session)throw Error('uninitialized');result=session.call(payload);if(result.diagnostic_output&&(!Object.isFrozen(result.diagnostic_output)||!Object.isFrozen(result.diagnostic_output.source_support_observer)))throw Error('unowned-worker-output')}else throw Error('unknown-transport-action');postMessage({id,result})}catch(error){postMessage({id,error:String(error.stack||error)});if(session)session.dispose()}};`;
async function nodeTransport(code, payload, timeoutMs) {
  const bridge = `const {parentPort}=require('node:worker_threads');globalThis.postMessage=value=>parentPort.postMessage(value);globalThis.self=globalThis;`;
  const worker = new Worker(bridge + code + '\n' + workerLoop + `parentPort.on('message',data=>globalThis.onmessage({data}));`, { eval: true });
  let next = 0, pending = null, terminal = null;
  const deadline = performance.now() + timeoutMs;
  function fail(error) { terminal = error; if (pending) { clearTimeout(pending.timer); pending.reject(error); pending = null; } void worker.terminate(); }
  worker.on('error', fail); worker.on('exit', code => { if (pending || code !== 0) fail(Error('worker-exited:' + code)); });
  worker.on('message', message => {
    if (!pending || message.id !== pending.id) return fail(Error('stale-worker-response'));
    const current = pending; pending = null; clearTimeout(current.timer);
    if (message.error) { current.reject(Error(message.error)); fail(Error('retired-worker')); }
    else current.resolve(message.result);
  });
  function rpc(kind, payload) {
    if (terminal) return Promise.reject(terminal);
    if (pending) return Promise.reject(Error('concurrent-command'));
    const remaining = deadline - performance.now(); if (remaining <= 0) { fail(Error('case-timeout')); return Promise.reject(terminal); }
    return new Promise((resolve, reject) => {
      const id = next++; const timer = setTimeout(() => fail(Error('case-timeout')), remaining);
      pending = { id, timer, resolve, reject }; worker.postMessage({ id, kind, payload });
    });
  }
  try { await rpc('init', payload); }
  catch (error) { await worker.terminate(); throw error; }
  return { send: input => rpc('call', input), close: async () => { terminal = Error('retired'); await worker.terminate(); } };
}
async function browserTransport(page, code, payload, timeoutMs) {
  await page.evaluate(async ({ code, loop, payload, timeoutMs }) => {
    const url = URL.createObjectURL(new Blob([code + '\n' + loop], { type: 'text/javascript' }));
    const worker = new Worker(url); let next = 0, pending = null, terminal = null;
    const deadline = performance.now() + timeoutMs;
    function retire(error) { terminal = error; worker.terminate(); URL.revokeObjectURL(url); if (pending) { clearTimeout(pending.timer); pending.reject(error); pending = null; } }
    worker.onerror = event => retire(Error(event.message));
    worker.onmessage = event => {
      const response = event.data;
      if (!pending || response.id !== pending.id) return retire(Error('stale-worker-response'));
      const current = pending; pending = null; clearTimeout(current.timer);
      if (response.error) { current.reject(Error(response.error)); retire(Error('retired-worker')); }
      else current.resolve(response.result);
    };
    const rpc = (kind, payload) => {
      if (terminal) return Promise.reject(terminal);
      if (pending) return Promise.reject(Error('concurrent-command'));
      const remaining = deadline - performance.now(); if (remaining <= 0) { retire(Error('case-timeout')); return Promise.reject(terminal); }
      return new Promise((resolve, reject) => {
        const id = next++, timer = setTimeout(() => retire(Error('case-timeout')), remaining);
        pending = { id, timer, resolve, reject }; worker.postMessage({ id, kind, payload });
      });
    };
    window.reactorSend = input => rpc('call', input); window.reactorClose = () => retire(Error('retired'));
    await rpc('init', payload);
  }, { code, loop: workerLoop, payload, timeoutMs });
  return { send: input => page.evaluate(input => window.reactorSend(input), input),
    close: async () => { await page.evaluate(() => window.reactorClose()); } };
}
async function main() {
  reserve(64 * 1024 * 1024);
  const module = read(args['--module'], 64 * 1024 * 1024), bundle = read(args['--host'], 1024 * 1024);
  if (sha(module) !== args['--module-sha256'] || sha(bundle) !== args['--host-sha256']) throw Error('explicit-module-or-host-identity');
  const builtBytes = read(args['--build-receipt'], 16 * 1024 * 1024), preparedBytes = read(args['--preparation'], 1024 * 1024);
  if (sha(builtBytes) !== args['--build-receipt-sha256'] || sha(preparedBytes) !== args['--preparation-sha256']) throw Error('build-preparation-receipt-identities');
  const built = JSON.parse(builtBytes), prepared = JSON.parse(preparedBytes);
  if (built.completed !== true || built.source_unchanged !== true || built.artifacts?.['reactor.wasm']?.sha256 !== sha(module) ||
      path.resolve(args['--module']) !== built.artifacts['reactor.wasm'].path || prepared.status !== 'completed' || prepared.bundle_sha256 !== sha(bundle)) throw Error('proved-reactor-artifact-required');
  for(const [name,digest]of Object.entries(built.source_freeze))if(sha(fs.readFileSync(path.join(__dirname,name)))!==digest)throw Error('frozen-source-changed');
  for (const [name, digest] of Object.entries(prepared.sources_sha256))
    if (sha(fs.readFileSync(path.join(__dirname, '../..', name))) !== digest) throw Error('prepared-host-source-changed');
  result.build_receipt_sha256 = sha(builtBytes); result.preparation_sha256 = sha(preparedBytes);
  const previous = '/workspace/scratch/basalt-vio-wasm-external';
  const receiptBytes = read(path.join(previous, 'execution-stage2.json'), 1024 * 1024);
  if (sha(receiptBytes) !== '6420707de8a5a7bcf85ed9bc7f58d0acf3ef3bee9bcd10a7b87f0eb105883de8') throw Error('baseline-identity');
  const baseline = JSON.parse(receiptBytes); const inputs = {}; let selected = 0;
  for (const name of originals) {
    const source = path.join(previous, 'cases-stage2', name);
    const files = {};
    for (const file of ['events.jsonl', 'calibration.json', 'config.json']) {
      const data = read(path.join(source, file), 16 * 1024 * 1024); selected += data.length;
      const expected = file === 'events.jsonl' ? baseline.cases[name].input_sha256 : file === 'calibration.json' ?
        '6286c43a43b2cce8f4c3974765106a8da13c357b888d4a5c44f085616e96a04c' : '3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d';
      if (sha(data) !== expected) throw Error('fixture-identity');
      if (file !== 'events.jsonl') files[file] = new TextDecoder('utf-8', { fatal: true }).decode(data);
    }
    inputs[name] = { ...readEvents(path.join(source, 'events.jsonl')), files, nativeFiles: {calibration:path.join(source,'calibration.json'),config:path.join(source,'config.json')} };
  }
  for (const name of ['mono-empty','mono-recycled']) {
    const value=structuredClone(inputs.mono);let index=0;
    for (const event of value.events) {
      if(event.type!=='camera')continue;
      if(name==='mono-empty'||(index>=40&&index<=49))event.observations=event.observations.map(()=>[]);
      else if(name==='mono-recycled'&&index>=50)for(const camera of event.observations)for(const point of camera){
        if(!Number.isInteger(point[0])||point[0]<0||point[0]>=189)throw Error('fixed-authored-ID-range');
        point[0]=(point[0]+97)%189;
      }
      index++;
    }
    inputs[name]=value;
  }
  result.exact_canonical_input_sha256={};let canonicalBytes=0;
  for(const name of names){
    const data=JSON.stringify({metadata:inputs[name].metadata,events:inputs[name].events})+'\n';
    canonicalBytes+=Buffer.byteLength(data);if(canonicalBytes>32*1024*1024)throw Error('canonical-input-cap');
    reserve(Buffer.byteLength(data));fs.writeFileSync(path.join(directory,name+'-input-canonical.json'),data);
    result.exact_canonical_input_sha256[name]=sha(data);
  }
  if (selected > 32 * 1024 * 1024) throw Error('selected-input-cap');
  result.module_sha256 = sha(module); result.host_sha256 = sha(bundle); result.input_bytes = selected;
  const sourceNames = ['run.cjs','native-transport.cjs','lifecycle.cjs','client.mjs','diagnostics.h','protocol.md','host.ts','prepare.cjs','../basalt-vio-reactor/client.mjs','../basalt-vio-reactor/inputs.cjs','../basalt-vio-reactor/sequence.cjs','../basalt-vio-browser/host.ts'];
  result.source_freeze = Object.fromEntries(sourceNames.map(name => [name, sha(fs.readFileSync(path.join(__dirname, name)))])); save();
  let browser = null, page = null; const errors = [], requests = [];
  const start = performance.now();
  try {
    if (runtime === 'browser') {
      const { chromium } = require('/workspace/Survey/node_modules/playwright');
      browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
      result.browser_version = browser.version(); page = await browser.newPage();
      page.on('pageerror', error => errors.push(error.message)); page.on('request', request => requests.push(request.url()));
      await page.route('**/*', route => route.abort());
    } else result.node_version = process.version;
    async function transport(name) {
      const remaining = (runtime==='native'?114000:174000) - (performance.now() - start);
      if (remaining <= 0) throw Error('aggregate-runtime-budget');
      if(runtime==='native') {
        const binary=built.artifacts?.['support-native'];
        if(!binary||sha(read(binary.path,64*1024*1024))!==binary.sha256)throw Error('actual-native-binary-identity');
        return nativeTransport(binary.path,inputs[name].nativeFiles,path.join(directory,'native-'+name+'-'+crypto.randomUUID()+'.log'),Math.min(60000,remaining));
      }
      const payload = { module: module.toString('base64'), files: inputs[name].files };
      return runtime === 'node' ? nodeTransport(bundle.toString('utf8'), payload, Math.min(60000, remaining)) :
        browserTransport(page, bundle.toString('utf8'), payload, Math.min(60000, remaining));
    }
    const failures=[];
    for (const name of malformedControls) {
      result.current = { group: 'controls', name }; result.controls[name] = { status: 'pending' }; save(); let session=null;
      try {
        session=await transport('stereo');
        const { metadata } = inputs.stereo;
        const scope = Object.fromEntries(['source_clock', 'clock_epoch', 'frame_epoch'].map(key => [key, metadata[key]]));
        const created = await session.send({ action: 'create', mode: 'stereo', qualification: metadata.qualification, ...scope });
        const detail = name === 'invalid-gyro-shape' ? { action: 'imu', source_ns: '1', accel: [0,0,1], gyro: [0,0] } :
          { action: 'camera', source_ns: '1', capture_id: 'malformed-one', observations: name === 'fractional-feature-id' ? [[[1.5,20,20]],[]] : [[],[]], source_valid: name !== 'invalid-source-valid' };
        let terminal = false;
        try { const response = await session.send({ ...detail, handle: created.handle, ...scope }); terminal = name==='invalid-source-valid'&&response.status === 'invalid'&&response.reason==='source-failure-reset-required'&&!response.diagnostic_output; }
        catch (error) { terminal = runtime==='native'?expectedNativeRejection(error,name):name!=='invalid-source-valid'&&String(error).includes('unsupported-cxx-exception-path:'); }
        if (!terminal) throw Error('invalid-source-did-not-fail-closed');
        result.controls[name] = { status: 'completed', passed: true, inappropriate_emissions: 0 }; save();
      } catch(error) {
        result.controls[name]={status:'failed',passed:false,error:String(error.stack||error)};failures.push(name);save();
      } finally { if(session)await session.close(); }
    }
    result.current={group:'controls',name:'fresh-owner-no-stale-packet'};save();
    let ownerSession=null;
    try { ownerSession=await transport('stereo');result.controls['fresh-owner-no-stale-packet']=await freshOwners(inputs.stereo.metadata,inputs.stereo.events,ownerSession.send,command);save(); }
    catch(error) { result.controls['fresh-owner-no-stale-packet']={status:'failed',passed:false,error:String(error.stack||error)};failures.push('fresh-owner-no-stale-packet');save(); }
    finally { if(ownerSession)await ownerSession.close(); }
    for (const name of names) {
      result.current = { group: 'cases', name }; result.cases[name] = { ...result.cases[name], status: 'pending' }; save(); let session=null, output = '';
      try {
        session=await transport(name);
        let aggregate;
        if (runtime === 'browser') {
          // The page is the test controller, not the estimator. Only one command
          // crosses into the worker after each ACK; avoid a CDP round trip per IMU.
          const value = await page.evaluate(async ({ sequenceSource, commandSource, metadata, events }) => {
            const command = new Function('return (' + commandSource + ')')();
            const run = new Function('command', 'return (' + sequenceSource + ')')(command);
            let text = '', bytes = 0;
            try {
              const aggregate = await run(metadata, events, window.reactorSend, async row => {
                const line = JSON.stringify(row) + '\n'; bytes += new TextEncoder().encode(line).length;
                if (bytes > 16 * 1024 * 1024) throw Error('output-file-cap'); text += line;
              });
              return { aggregate, output: text };
            } catch (error) { return { error: String(error.stack || error), output: text }; }
          }, { sequenceSource: sequence.toString(), commandSource: command.toString(), metadata: inputs[name].metadata, events: inputs[name].events });
          output = value.output;
          if (value.error) throw Error(value.error);
          aggregate = value.aggregate;
        } else {
          aggregate = await sequence(inputs[name].metadata, inputs[name].events, session.send, async row => {
            const line = JSON.stringify(row) + '\n'; if (Buffer.byteLength(output) + Buffer.byteLength(line) > 16 * 1024 * 1024) throw Error('output-file-cap'); output += line;
          });
        }
        reserve(Buffer.byteLength(output)); fs.writeFileSync(path.join(directory, name + '-output.jsonl'), output);
        const expected = inputs[name].events.filter(row => row.type === 'camera').length;
        if (aggregate.emitted_states !== expected || (name === 'empty' && output.split('\n').filter(Boolean).some(line => JSON.parse(line).synthetic_support_eligible))) throw Error('query-coverage-or-empty-support');
        result.cases[name] = { ...aggregate, status: 'completed', expected_queries: expected, output_sha256: sha(output), output_bytes: Buffer.byteLength(output) }; save();
      } catch (error) {
        if (output) {
          reserve(Buffer.byteLength(output)); fs.writeFileSync(path.join(directory, name + '-partial-output.jsonl'), output);
          result.cases[name] = { ...result.cases[name], emitted_states: output.split('\n').filter(Boolean).length,
            partial_output_sha256: sha(output), partial_output_bytes: Buffer.byteLength(output) };
        }
        result.cases[name]={...result.cases[name],status:'failed',error:String(error.stack||error)};failures.push(name);save();
      } finally { if(session)await session.close(); }
    }
    delete result.current;
    if(failures.length)throw Error('fixed-case-or-control-failures:'+failures.join(','));
    if (errors.length || requests.length) throw Error('unexpected-browser-error-or-network');
    result.page_errors = errors; result.network_requests = requests;
    result.source_unchanged = sourceNames.every(name => sha(fs.readFileSync(path.join(__dirname, name))) === result.source_freeze[name]);
    if (!result.source_unchanged) throw Error('source-changed');
    delete result.current; result.status = 'candidates-completed-awaiting-independent-comparison';
  } finally { if (browser) await browser.close(); result.wall_ms = performance.now() - start; }
}
main().then(() => { save(); console.log(JSON.stringify({ run_id: runId, status: result.status, result_path: resultPath })); })
  .catch(error => { result.status = 'failed'; result.failure = String(error.stack || error);
    if (result.current) { const { group, name } = result.current; result[group][name] = { ...result[group][name], status: 'failed', timed_out: result.failure.includes('timeout'), error: result.failure }; }
    save(); console.log(JSON.stringify({run_id:runId,status:result.status,result_path:resultPath}));console.error(result.failure); process.exitCode = 1; });
