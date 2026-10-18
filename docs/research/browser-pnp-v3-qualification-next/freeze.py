"""Freeze exact authored original controls and tools; does not execute Node tests."""
import argparse,hashlib, json, subprocess
from pathlib import Path
MIB=1024**2
root=Path(__file__).resolve().parents[3]
node=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
python=Path('/usr/bin/python3.13')
parser=argparse.ArgumentParser();parser.add_argument('--phase',choices=['controls','endurance'],required=True);args=parser.parse_args()
output=Path('/tmp/walkthu-browser-pnp-v3-'+args.phase+'-freeze-v1')
assert not output.exists()
tests=[
 'experiments/ordinal-monocular-streaming-bootstrap/resource-policy.test.mjs',
 'experiments/ordinal-monocular-streaming-bootstrap/bootstrap.test.mjs',
 'experiments/ordinal-monocular-streaming-tracking/tracker.test.mjs',
 'experiments/ordinal-monocular-plan-session/session.test.mjs',
 'experiments/ordinal-monocular-tracking-v2/tracking.test.mjs',
 'experiments/ordinal-monocular-tracking-v2/refinement.test.mjs',
 'apps/web/src/components/viewer/indoor-tracking/browser-gauge/runtime.test.mjs',
] if args.phase=='controls' else ['experiments/ordinal-monocular-streaming-bootstrap/resource-policy-endurance.test.mjs']
# Small explicit original graph and local fixture/vendor source closure. No installed dependencies.
manifest=json.loads((root/'apps/web/src/components/viewer/indoor-tracking/browser-gauge/kernel/sources.json').read_text())
dirs={root/'experiments'/Path(row['source']).parent for row in manifest['rows']}
paths={file for directory in dirs for file in directory.iterdir() if file.is_file() and (file.suffix in {'.mjs','.js','.cjs'} or 'LICENSE' in file.name or 'NOTICE' in file.name)}
browser=root/'apps/web/src/components/viewer/indoor-tracking/browser-gauge'
paths.update(file for file in browser.rglob('*') if file.is_file() and 'checks' not in file.relative_to(browser).parts and (file.suffix in {'.mjs','.json','.py'} or 'LICENSE' in file.name or 'NOTICE' in file.name))
paths.update([node,python,Path(__file__).resolve(),Path(__file__).with_name('run.py'),Path(__file__).with_name('memory_accounting.py')])
def digest(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  for b in iter(lambda:f.read(MIB),b''):h.update(b)
 return h.hexdigest()
pins=[]
for path in sorted(paths):
 stat=path.stat();pins.append({'path':str(path),'identity':[stat.st_dev,stat.st_ino,stat.st_size,stat.st_mtime_ns,stat.st_mode],'realpath':str(path.resolve()),'sha256':digest(path)})
plan={'schema':'walkthu-browser-pnp-v3-next-frozen/v1','root':str(root),'sourceHead':subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip(),
 'cpu':[1],'wholeSeconds':90 if args.phase=='controls' else 600,'workSeconds':70 if args.phase=='controls' else 570,'cleanupSeconds':10,'publicationSeconds':10,
 'globalBoundBytes':15*1024*MIB,'memoryFloorBytes':1024*MIB,'otherReservationBytes':512*MIB,
 'memoryAccounting':'anon+shmem+kernel+file_dirty+file_writeback+unevictable','outputBytes':8*MIB,'cacheBytes':0,'cachePaths':[],
 'pins':pins,'aliases':[],
 'phases':{args.phase:{'ownRssBytes':256*MIB,'cwd':str(root),'command':[str(node),'--max-old-space-size=128','--test','--test-concurrency=1',*tests]}},
 'expectedTests':109 if args.phase=='controls' else 1,'executionScope':args.phase+' only: explicit test file, no default glob',
 'scope':'Exact published PnPv3 original graph and exact-inverse derived browser graph; authored original53+PnP31+browser25 controls. Endurance invokes original v3 real PnP4097; inverse derivation and browser prefix are separate equivalence evidence, not actual browser-camera endurance or wall-clock accuracy.'}
# Use exact accounting field spelling from qualified helper.
import sys
sys.path.insert(0,str(Path(__file__).parent))
from memory_accounting import read_snapshot
plan['memoryAccounting']=read_snapshot()['accounting']
output.mkdir();target=output/'plan.json';target.write_text(json.dumps(plan,indent=2)+'\n')
print(json.dumps({'plan':str(target),'sha256':digest(target),'pins':len(pins),'sourceHead':plan['sourceHead'],'expectedTests':plan['expectedTests']}))
