"""MIT. Separate lifecycle-only reactor and bounded binary host adaptation."""
from pathlib import Path
import difflib,hashlib,json
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
ORIGINAL=Path('/workspace/scratch/basalt-incremental-support-external/port/reactor.cpp')
HOST=Path('/workspace/scratch/basalt-incremental-support-external/host-f659e80b288c4f629aec472b295bc35b/host.js')
LEAF=Path('/workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/src/indoor/basalt-provider-state.ts')
CONTRACT='strict-leaf-eligible-sticky-v1'
OLD_MODULE='922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def replace(text,a,b):
 if text.count(a)!=1:raise ValueError('nonunique-source-boundary')
 return text.replace(a,b,1)
def reactor(raw):
 before='  const bool enough = support.count >= 30 && support.shared >= 30 && support.area >= .05;\n  if (current->everSupported && !enough) current->supportLost = true;\n  if (enough) current->everSupported = true;\n  support.lost = current->supportLost;'
 after='  // Current visual support is diagnostic. The strict versioned leaf owns\n  // eligible-to-lost stickiness; fatal source/clock integrity remains below.\n  support.lost = false;'
 out=replace(raw,before,after)
 a='    {"support_lost", support.lost || current->diagnosticLost},'
 b=a+'\n    {"support_lifecycle_contract", "'+CONTRACT+'"},'
 out=replace(out,a,b)
 if replace(replace(out,b,a),after,before)!=raw:raise ValueError('reactor-reconstruction')
 return out

def provider(raw,digest):
 if len(digest)!=64 or any(c not in '0123456789abcdef'for c in digest):raise ValueError('artifact-pin')
 out=replace(raw,OLD_MODULE,digest)
 a='      flag(d, "finite", true); flag(d, "source_valid", true); flag(d, "support_lost", false);'
 b='      if (own(d, "support_lifecycle_contract") !== "'+CONTRACT+'") throw Error("support-lifecycle-contract");\n'+a
 out=replace(out,a,b)
 if replace(replace(out,b,a),digest,OLD_MODULE)!=raw:raise ValueError('provider-reconstruction')
 return out

def binary_host(raw):
 start=raw.index('  function decodeModule(text) {');end=raw.index('\n  async function create(payload)',start)
 old=raw[start:end]
 new='''  function decodeModule(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) throw Error("module-must-be-owned-binary");
    checkedSize(bytes.byteLength, MODULE_CAP);
    return bytes;
  }'''
 out=raw[:start]+new+raw[end:]
 out=replace(out,'  async function create(payload) {','  async function create(payload, phase = () => {}) {')
 markers=[('      const encoded = encodeFiles(payload.files);','      phase("encode-files-begin");\n      const encoded = encodeFiles(payload.files);\n      phase("encode-files-end");'),('      const moduleBytes = decodeModule(payload.module);','      phase("binary-ingress-begin");\n      const moduleBytes = decodeModule(payload.module);\n      phase("binary-ingress-end");'),('      const module = await WebAssembly.compile(moduleBytes);','      phase("compile-begin");\n      const module = await WebAssembly.compile(moduleBytes);\n      phase("compile-end");'),('      instance = await WebAssembly.instantiate(module, {','      phase("instantiate-begin");\n      instance = await WebAssembly.instantiate(module, {'),('      let memory = instance.exports.memory;','      phase("instantiate-end");\n      let memory = instance.exports.memory;'),('      wasi.initialize(instance);','      phase("wasi-initialize-begin");\n      wasi.initialize(instance);\n      phase("wasi-initialize-end");'),('      client = new IncrementalClient2(instance.exports);','      client = new IncrementalClient2(instance.exports);\n      phase("client-ready");')]
 for a,b in markers:out=replace(out,a,b)
 restored=out
 for a,b in reversed(markers):restored=replace(restored,b,a)
 restored=replace(restored,'  async function create(payload, phase = () => {}) {','  async function create(payload) {')
 restored=replace(restored,new,old)
 if restored!=raw:raise ValueError('binary-host-reconstruction')
 return out

def main():
 if sha(HOST)!='8a409cb4771d51ea11e098576ae8dbd0b59d09a8e594d27302de284c1e93e223' or sha(LEAF)!='5a1daf097593b33ebff05ebf0ad1450a58b190ad7ee96a5ee1c8231adca07d55':raise ValueError('immutable-source-pin')
 (HERE/'reactor.cpp').write_text(reactor(ORIGINAL.read_text()))
 (HERE/'host-binary.js').write_text(binary_host(HOST.read_text()))
 patch=''.join(difflib.unified_diff(ORIGINAL.read_text().splitlines(True),(HERE/'reactor.cpp').read_text().splitlines(True),fromfile='observed9224/reactor.cpp',tofile='experimental-lifecycle/reactor.cpp'))
 (HERE/'reactor.patch').write_text(patch)
 (HERE/'source-proof.json').write_text(json.dumps({'contract':CONTRACT,'original_reactor':{'path':str(ORIGINAL),'sha256':sha(ORIGINAL)},'original_host':{'path':str(HOST),'sha256':sha(HOST)},'original_leaf':{'path':str(LEAF),'sha256':sha(LEAF)},'reactor_reconstruction_exact':True,'host_reconstruction_exact':True,'provider_derivation':'Only exact newartifact SHA and required semanticcontract; all original positive/negative gates byte-identical','new_numerical_equations':False,'old9224_modified':False},indent=2)+'\n')
if __name__=='__main__':main()
