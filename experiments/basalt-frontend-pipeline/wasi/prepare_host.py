"""MIT. Reuse exact licensed WASI host with an explicit real-frontend client slot."""
from pathlib import Path
import json,hashlib
HERE=Path(__file__).resolve().parent
BASE=HERE.parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 original=BASE/'lifecycle/host-binary.js';raw=original.read_text();pairs=[('var WalkthuBasaltReactor = (() => {','var WalkthuBasaltFrontendHost = (() => {'),('client = new IncrementalClient2(instance.exports);','client = new globalThis.WalkthuBasaltFrontendClient(instance.exports);'),('const invoke = (command, destroy = false) => {','const invoke = (command, destroy = false, pixels = null) => {'),('client.call(command);','client.call(command, pixels);'),('const call = (command) => invoke(command);','const call = (command, pixels = null) => invoke(command, false, pixels);')]
 out=raw
 for a,b in pairs:
  if out.count(a)!=1:raise ValueError('exact-frontend-host-slot')
  out=out.replace(a,b)
 restored=out
 for a,b in reversed(pairs):restored=restored.replace(b,a)
 if restored!=raw:raise ValueError('frontend-host-reconstruction')
 (HERE/'host.js').write_text(out)
 (HERE/'host-proof.json').write_text(json.dumps({'base':{'path':str(original.resolve()),'sha256':sha(original)},'host_sha256':sha(HERE/'host.js'),'exact_reverse_reconstruction':True,'differences':['separate frontend host namespace','replace actual ABI client constructor and forward the explicit bounded pixel argument; WASI/client-lifetime/memory/phase helpers unchanged'],'frontend_exports_are_different':True,'new_module_not_yet_built':True},indent=2)+'\n')
if __name__=='__main__':main()
