"""Freeze actual final generated code and sealed canonical305; no tests run."""
import argparse,ast,hashlib,json,re,shutil,subprocess,sys,uuid
from pathlib import Path
q=argparse.ArgumentParser();q.add_argument('--implementation-root',required=True,type=Path);q.add_argument('--program-module',required=True,type=Path);q.add_argument('--program-sha256',required=True);q.add_argument('--output',required=True,type=Path);a=q.parse_args()
assert not a.output.exists();h=Path(__file__).resolve().parent;root=a.implementation_root.resolve();g=root/'experiments/iphone-motion-check/camera-observations/gauge-worker'
# The copy is owned disjoint audit source, never an application/worker edit.
control=root/'docs/research/capture-worker-independent-audit/stale-receipt.test.mjs';assert not control.exists();control.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(h/'stale-receipt.test.mjs',control)
pins={}
def pin(path):
 path=Path(path).resolve(strict=True)
 with path.open('rb')as f:d=hashlib.file_digest(f,'sha256').hexdigest()
 pins[str(path)]={'path':str(path),'bytes':path.stat().st_size,'sha256':d};return d
manifest=json.loads((g/'worker-source.json').read_bytes());assert manifest['programSha256']==a.program_sha256
for file,d in manifest['inputs'].items():assert pin(root/file)==d,'generated-input-drift'
for file in g.rglob('*'):
 if file.is_file():pin(file)
programlines=a.program_module.read_text().splitlines();value=json.loads(next(line[len('export const WORKER_PROGRAM='):-1]for line in programlines if line.startswith('export const WORKER_PROGRAM=')))
assert hashlib.sha256(value.encode()).hexdigest()==a.program_sha256 and len(value.encode())==manifest['programBytes']
for file in h.iterdir():
 if file.is_file():pin(file)
for file in h.glob('*.py'):ast.parse(file.read_text())
pin(control)
for name in ['pipeline.js','local-feature-port.js','readback-profile.js','live-gauge-processing.json','NativeCameraGaugePanel.js']:
 f=g.parent/name
 if f.exists():pin(f)
original=Path('/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-partial-replay/plan.json');p=json.loads(original.read_bytes());old={r['path']:r['sha256']for r in p['pins']};pin(original)
b=Path('/tmp/indoor-continuous-first201-e59ed261-5910-4bac-9c4c-77a1e08f3b5d');journals={name:str(b/(name+'.jsonl'))for name in ['nominal','prefix','empty','frozen']}
for f in journals.values():assert pin(f)==old[f],'canonical305-seal'
node=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node');pin(node);pin(Path(sys.executable).resolve())
plan={'schema':'walkthu-generated-worker-real305-heartbeat-plan/v1','release':True,'node':str(node),'worker':str(h/'realms.mjs'),'staleControl':str(control),
 'programModule':str(a.program_module.resolve()),'programSha256':a.program_sha256,'K':p['virtual_K'],'processingSha256':p['baseline_processing_sha256'],
 'journals':journals,'pins':list(pins.values()),'output':'/tmp/walkthu-capture-worker-realms-'+str(uuid.uuid4()),
 'implementationHead':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True,timeout=10).strip(),
 'scope':'Exactlycanonical305 plus4 extra authoredactualPnP; only namedresearch label translation; originalpayloadsidecars/K/features/receipt numericvalues retained. SamegeneratedIIFE thread+direct, no fakeacquisition. Separatehoststalecontrol.',
 'bounds':{'whole_s':180,'work_s':155,'own_RSS_bytes':1024**3,'other_growth_bytes':3*1024**3,'separate_headroom_bytes':1024**3,'CPU':[1]}}
a.output.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'plan':str(a.output),'sha256':pin(a.output),'programSha256':a.program_sha256,'pins':len(plan['pins']),'output':plan['output']}))
