"""MIT. Freeze authored segmented controls and their static import closure only."""
import hashlib,json,pathlib,re
ROOT=pathlib.Path(__file__).resolve().parents[2];HERE=pathlib.Path(__file__).resolve().parent
NODE=pathlib.Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 files=set()
 def visit(p):
  p=p.resolve()
  if p in files:return
  files.add(p)
  for ref in re.findall(r"(?:from\s*|import\s*)['\"]([^'\"]+)['\"]",p.read_text()):
   if ref.startswith('.'):visit(p.parent/ref)
 visit(HERE/'manager.test.mjs');visit(HERE/'public.test.mjs')
 files.add(HERE/'public-derivation.json')
 for p in (HERE/'canonical-backend').rglob('*'):
  if p.is_file():files.add(p)
 for p in [HERE/'run-public-controls.py',HERE/'freeze-public-controls.py']:files.add(p)
 inputs={str(p.relative_to(ROOT)):{'bytes':p.stat().st_size,'sha256':sha(p)}for p in sorted(files)}
 plan={'schema':'walkthu-segmented-replay-authored-controls/v1','JSON_is_execution_authorization':False,
  'node':str(NODE),'node_sha256':sha(NODE),'inputs':inputs,'argv':[str(NODE),'--max-old-space-size=256','--test','--test-concurrency=1',str(HERE/'manager.test.mjs'),str(HERE/'public.test.mjs')],
  'limits':{'whole_seconds':60,'work_seconds':50,'cpu':[2],'own_bytes':512*1024**2,'other_bytes':3*1024**3,'unallocated_shared_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3},
  'geometryGatesChanged':False,'realJournalGeometry':'UNRUN'}
 p=HERE/'public-controls-plan.json';p.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'sha256':sha(p),'pins':len(inputs),'source_only':True}))
if __name__=='__main__':main()
