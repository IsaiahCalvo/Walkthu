"""MIT. Copy the frozen policy source closure byte-for-byte; no runtime/data evaluation."""
from pathlib import Path
import hashlib,json,re,subprocess
H=Path(__file__).resolve().parent
ORIGIN=Path('/workspace/scratch/indoor-basalt-native-quality');COMMIT='edea00b1'
queue=[ORIGIN/'experiments/basalt-accepted-budget-policy/v2/config15-post'/name for name in ['replay.ts','adapter.test.ts']];seen={};external={}
def pin(p):b=p.read_bytes();return{'path':str(p),'realpath':str(p.resolve()),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
while queue:
 p=queue.pop().resolve()
 if str(p)in seen or str(p)in external:continue
 b=p.read_bytes()
 if p.is_relative_to(ORIGIN):
  relative=p.relative_to(ORIGIN);frozen=subprocess.check_output(['git','show',COMMIT+':'+str(relative)],cwd=ORIGIN,timeout=10)
  if frozen!=b:raise ValueError('published-source-drift:'+str(p))
  target=H/'snapshot'/relative;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(b);seen[str(p)]={'originAtCommit':COMMIT,'historicalOriginalPath':str(p),'originalCurrentNotRequiredForExecution':True,'snapshot':pin(target)}
 else:external[str(p)]=pin(p)
 for spec in re.findall(r'''(?:from\s*|import\s*)['"]([^'"]+)['"]''',b.decode()):
  if spec.startswith('node:'):continue
  if not(spec.startswith('.')or spec.startswith('/')):raise ValueError('unresolved-bare-source:'+spec)
  q=Path(spec)if spec.startswith('/')else p.parent/spec
  candidates=[q,*[Path(str(q)+ext)for ext in ['.ts','.mjs','.js','.cjs']],q/'index.ts'];found=next((x for x in candidates if x.is_file()),None)
  if found is None:raise ValueError('unresolved-source:'+str(q))
  queue.append(found)
# The independent preframe guard is also an exact copy, not a policy modification.
strict=H.parents[1]/'readiness/admission.ts';(H/'strict-admission.ts').write_bytes(strict.read_bytes());extra={'historicalOriginalPath':str(strict),'snapshot':pin(H/'strict-admission.ts')}
r={'schema':'longer-v2-exact-source-snapshot/v1','publishedCommit':COMMIT,'sourceCopies':list(seen.values()),'externalSourcePins':list(external.values()),'independentAdmissionCopy':extra,'noPolicyOrThresholdChanges':True,'noScientificRowsOrGTRead':True};(H/'snapshot-map.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'copiedSourceFiles':len(seen),'externalSourcePins':len(external),'noCodeExecution':True}))
