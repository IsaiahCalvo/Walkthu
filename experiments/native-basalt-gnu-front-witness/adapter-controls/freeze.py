# SPDX-License-Identifier: MIT
"""Freeze source-only13/types commands; no imports, binary execution or data read."""
import hashlib,json,re,sys
from pathlib import Path
H=Path(__file__).resolve().parent;SRC=H.parent;ROOT=Path('/workspace/scratch/indoor-runtime')
NODE=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
OUT='/workspace/scratch/native-basalt-gnu-front-witness-external/adapter-controls-v2'
def pin(p):
 p=Path(p);d=hashlib.sha256()
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1024**2),b''):d.update(b)
 return {'bytes':p.stat().st_size,'sha256':d.hexdigest(),'realpath':str(p.resolve())}
def resolve(p):
 for v in [p,Path(str(p)+'.ts'),Path(str(p)+'.d.ts'),Path(str(p)+'.js'),p/'index.ts',p/'index.js']:
  if v.is_file():return v.absolute()
 raise ValueError('unresolved-source-import:'+str(p))
def main():
 dest=H/'plan-v2.json'
 if dest.exists():raise ValueError('fresh-plan-only')
 queue=[SRC/n for n in ['analysis-core.ts','analysis-cli.ts','analysis-fixtures.ts','analysis.test.ts']];pins={}
 while queue:
  p=queue.pop();key=str(p)
  if key in pins:continue
  pins[key]=pin(p);body=p.read_text()
  for spec in re.findall(r'''(?:from\s*|import\s*\(|require\s*\(|^\s*import\s*)['"]([^'"]+)['"]''',body,re.M):
   if spec.startswith('node:')or spec in ['crypto','buffer','util','assert','fs','path']:continue
   if spec.startswith('.')or spec.startswith('/'):queue.append(resolve((p.parent/spec)if spec.startswith('.')else Path(spec)))
   elif spec.startswith('crypto-js/'):queue.append(resolve(ROOT/'node_modules'/spec))
   else:raise ValueError('unexpected-third-party-source:'+spec)
  for spec in re.findall(r'''<reference\s+path=['"]([^'"]+)['"]''',body):queue.append(resolve(p.parent/spec))
 # TypeScript and Node declarations are source/tool inputs, not runtime events.
 for base in [ROOT/'node_modules/typescript/lib',ROOT/'node_modules/@types/node',ROOT/'node_modules/undici-types']:
  for p in base.rglob('*'):
   if p.is_file()and p.suffix in ['.js','.ts','.json']:pins[str(p)]=pin(p)
 # The already pinned official runtime is refreshed inside the bounded worker;
 # planning reads its historical metadata only, not the89MB binary body.
 smoke=json.loads(Path('/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/frontend-witness-v2/smoke-plan.json').read_bytes())
 for p in [NODE,ROOT/'node_modules/esbuild/bin/esbuild']:
  pins[str(p)]=smoke['source_and_tools'][str(p)]
 pins[str(H/'run.py')]=pin(H/'run.py');pins[str(H/'freeze.py')]=pin(H/'freeze.py')
 for p in [Path(sys.executable),Path('/workspace/scratch/rgbd-odometry-venv/bin/python'),ROOT/'experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py']:pins[str(p)]=pin(p)
 tsc=ROOT/'node_modules/typescript/lib/tsc.js';esbuild=ROOT/'node_modules/esbuild/bin/esbuild'
 commands=[{'name':'strict-types','argv':[str(NODE),'--max-old-space-size=384',str(tsc),'--noEmit','--strict','--skipLibCheck','--target','ES2022','--module','commonjs','--moduleResolution','node','--esModuleInterop','--types','node','--typeRoots',str(ROOT/'node_modules/@types'),'--lib','ES2022,DOM',*[str(SRC/n)for n in ['analysis-core.ts','analysis-cli.ts','analysis-fixtures.ts','analysis.test.ts']]],'cap_s':45},
  {'name':'bundle','argv':[str(esbuild),str(SRC/'analysis.test.ts'),'--bundle','--platform=node','--target=node22','--format=cjs','--outfile='+OUT+'/tests.cjs','--metafile='+OUT+'/tests.meta.json'],'cap_s':15},
  {'name':'node13','argv':[str(NODE),'--max-old-space-size=384','--test','--test-concurrency=1',OUT+'/tests.cjs'],'cap_s':60}]
 plan={'schema':'walkthu-GNU-v2-adapter13-authored-controls/v1','status':'source-frozen-unexecuted','output':OUT,'cwd':str(ROOT),'source_pins':pins,'entry_sha256':pin(H/'run.py')['sha256'],'commands':commands,
  'whole_s':90,'budgets_s':[78,6,4,2],'cpu':3,'node_heap_MiB':384,'own_forecast_bytes':512*1024**2,'joint_growth_required':True,'child_AS_limit':None,'Node_heap_is_not_RSS_quota':True,'output_cap_bytes':32*1024**2,'source_case_GT_estimator_reads':False,'expected_Node_tests':13}
 dest.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'plan_sha256':pin(dest)['sha256'],'source_tool_pins':len(pins),'actual_execution':False}))
if __name__=='__main__':main()
