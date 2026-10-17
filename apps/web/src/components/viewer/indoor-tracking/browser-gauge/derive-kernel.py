# SPDX-License-Identifier: MIT
"""Copy exact local geometry; only provenance literals differ in the browser owner."""
from pathlib import Path
import hashlib,json,re
ROOT=Path('/workspace/scratch/indoor-runtime/experiments')
HERE=Path(__file__).resolve().parent
replacements={
 'ordinal-monocular-streaming-bootstrap/frame-owner.mjs':[
  ["'walkthu-go-monocular-ordinal/v1'", "'walkthu-browser-monocular-ordinal/v1'"],
  ["'expo-js-performance'", "'browser-performance-receipt'"]],
}
def sha(body):return hashlib.sha256(body).hexdigest()
seen=set();rows=[]
def copy(path):
 path=path.resolve()
 if path in seen:return
 seen.add(path)
 relative=path.relative_to(ROOT);source=path.read_bytes();body=source.decode()
 for before,after in replacements.get(str(relative),[]):
  assert body.count(before)==1,(relative,before)
  body=body.replace(before,after)
 destination=HERE/'kernel'/relative;destination.parent.mkdir(parents=True,exist_ok=True);destination.write_text(body)
 restored=body
 for before,after in replacements.get(str(relative),[]):restored=restored.replace(after,before)
 assert restored.encode()==source
 rows.append({'source':str(relative),'originalSha256':sha(source),'derivedSha256':sha(body.encode()),'replacements':replacements.get(str(relative),[]),'exactInverse':True})
 for license in [*path.parent.glob('*LICENSE*'),*path.parent.glob('*NOTICE*')]:
  target=destination.parent/license.name;target.write_bytes(license.read_bytes())
 for imported in re.findall(r"(?:from\s*|import\s*)['\"]([^'\"]+)['\"]",body):
  if imported.startswith('.'):copy(path.parent/imported)
copy(ROOT/'ordinal-monocular-plan-session/session.mjs')
(HERE/'kernel/sources.json').write_text(json.dumps({'schema':'walkthu-browser-kernel-exact-provenance-derivation/v1','baseCommit':'41b2fdafe35390f5207e0542fb2627df4419e9a6','numericalChanges':False,'hashScope':'Derived geometry kernel modules only; does not hash or attest browser camera capture, frontend, adapter, host controller or Worker runtime wrapper. Full runtime/source guards are separate.','rows':sorted(rows,key=lambda r:r['source'])},indent=2)+'\n')
identity=sha((HERE/'kernel/sources.json').read_bytes())
(HERE/'processing-id.mjs').write_text('// SPDX-License-Identifier: MIT\nexport const BROWSER_KERNEL_SHA256 = '+json.dumps(identity)+';\n')
print(json.dumps({'modules':len(rows),'allExactInverse':True,'numericalExecution':False}))
