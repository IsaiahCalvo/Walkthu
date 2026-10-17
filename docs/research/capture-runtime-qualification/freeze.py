"""Pin the actual sealed305 numerical/input closure; no replay is run here."""
import argparse,ast,hashlib,json,sys
from pathlib import Path
q=argparse.ArgumentParser();q.add_argument('--output',required=True,type=Path);a=q.parse_args()
assert not a.output.exists()
h=Path(__file__).resolve().parent
root=Path('/workspace/scratch/indoor-runtime')
original=root/'experiments/ordinal-monocular-partial-replay/plan.json'
p=json.loads(original.read_bytes())
inventory=json.loads((root/'experiments/ordinal-monocular-partial-replay/results/actual305-v2/external-inventory.json').read_bytes())
sealed={r['path']:r for r in inventory['files']}
journalbase=Path('/tmp/indoor-partial-first201-3d3e8538-646d-4eda-bc80-bf9cdb0a9e7f')
journals={name:str(journalbase/(name+'.jsonl'))for name in ['nominal','prefix','empty','frozen']}
pins={}
def pin(path):
 path=Path(path).resolve(strict=True)
 with path.open('rb')as f:sha=hashlib.file_digest(f,'sha256').hexdigest()
 pins[str(path)]={'path':str(path),'bytes':path.stat().st_size,'sha256':sha}
 return sha
for path in journals.values():assert pin(path)==sealed[path]['sha256'],'actual305-input-seal'
binding=root/'experiments/ordinal-monocular-partial-replay/geometry-binding.mjs'
backend=Path(p['public_backend_path'])
for base in [backend.parent.parent,root/'experiments/ordinal-monocular-public-replay/streaming320/backend']:
 for path in sorted(base.rglob('*')):
  if path.is_file():pin(path)
pin(binding);pin(original)
for path in h.glob('*.py'):ast.parse(path.read_text());pin(path)
pin(h/'measure.mjs');pin(Path(sys.executable).resolve());pin(p['node'])
proof=root/'experiments/ordinal-monocular-partial-replay/results/actual305-v2/completed-proof.json';pin(proof)
qualified=json.loads(proof.read_bytes());assert qualified['nominal_pose_ordinals']==[172,173,174]and qualified['actual_tool_exit']==0
oldpins={r['path']:r for r in p['pins']}
for path,r in pins.items():
 if path in oldpins:assert r['sha256']==oldpins[path]['sha256'],'numerical-original-pin-conflict'
plan={'schema':'walkthu-public305-synchronous-timing/v1','release':True,'counts':[201,101,1,2],
 'node':p['node'],'worker':str(h/'measure.mjs'),'binding':str(binding),'backend':str(backend),
 'originalPlan':str(original),'journals':journals,'pins':list(pins.values()),
 'output':'/tmp/walkthu-public305-capture-timing-actual','bounds':{'whole_s':120,'work_s':100,'own_RSS_bytes':512*1024**2,'other_growth_bytes':3*1024**3,'separate_headroom_bytes':1024**3,'CPU':[4]},
 'scope':'Sole original nominal201/fresh101/empty1/frozen2 feature-journal inputs; same causal binding/math/model/budgets; exact saved outputs must match. Node cloud only, no pixels/native/phone/GT.'}
a.output.write_text(json.dumps(plan,indent=2)+'\n')
with a.output.open('rb')as f:sha=hashlib.file_digest(f,'sha256').hexdigest()
print(json.dumps({'plan':str(a.output),'sha256':sha,'pins':len(pins),'pinned_bytes':sum(r['bytes']for r in pins.values())}))
