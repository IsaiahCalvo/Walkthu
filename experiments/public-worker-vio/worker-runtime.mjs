// MIT actual static Worker asset. No init module/base64 is copied through a main-thread RPC.
import * as host from './host-binary.ts';
import contract from '../go-vio-runtime/contract.cjs';
import bridge from '../go-webview-vio-bridge/bridge.cjs';
import * as pipelineSource from './pipeline.mjs';
import { loadPinnedModule } from './module-loader.mjs';
globalThis.WalkthuBasaltReactor = host;
globalThis.GoVioContract = contract;
globalThis.GoWebViewVioBridge = bridge;
let pipeline, busy = false;
const trace = (stage, transaction = null, fields = {}) => postMessage({ trace: { stage, transaction, rpc: null, action: null, status: null, realm: 'worker', nowMs: performance.now(), timeOrigin: performance.timeOrigin, ...fields } });
trace('worker-script-ready');
self.onmessage = async event => {
  const {id, kind, payload, transaction} = event.data;
  if (busy) { postMessage({id, error: 'worker-one-flight-violation'}); return; } busy = true;
  const phase = stage => trace(stage, transaction, {action: 'init'});
  trace('worker-rpc-begin', transaction, {rpc: id, action: kind});
  try {
    let result;
    if (kind === 'init') {
      const module = await loadPinnedModule({url: payload.moduleUrl, origin: self.location.origin, expectedBytes: payload.moduleBytes, expectedSha256: payload.moduleSha256, maximumMs: 5000}, phase);
      pipeline = await pipelineSource.create({...payload, module}, (stage, fields) => trace(stage, transaction, fields)); result = {status: 'ready'};
    } else if (kind === 'process-frame') { result = pipeline.process(payload.frame, payload.records); result.status = 'processed'; }
    else if (kind === 'dispose') { result = pipeline.dispose(); result.status = 'disposed'; }
    else throw Error('unknown-worker-action');
    trace('worker-rpc-end', transaction, {rpc: id, action: kind, status: result.status}); postMessage({id, result});
  } catch (error) { trace('worker-rpc-end', transaction, {rpc: id, action: kind, status: 'error'}); postMessage({id, error: String(error.message || error).slice(0, 300)}); }
  finally { busy = false; }
};
