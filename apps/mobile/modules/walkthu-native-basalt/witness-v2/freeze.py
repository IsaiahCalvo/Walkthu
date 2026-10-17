#!/usr/bin/env python3
"""Source/tool metadata only. Does not import the module, native library or fixtures."""
import hashlib,json,pathlib,re,os
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent;ROOT=MODULE.parents[3]
NODE=pathlib.Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
DEPS=pathlib.Path('/workspace/scratch/indoor-runtime/node_modules')
def pin(p):return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def main():
 # Historical tool bytes remain exact inputs, then source bytes are freshly pinned.
 # Runtime pre/post verifies every inherited tool entry as well; no implicit alias.
 prior=json.loads((MODULE/'owner-check/mount-types-plan.json').read_text());inputs={}
 for path,meta in prior['inputs'].items():
  p=pathlib.Path(path)
  if str(p).startswith(str(DEPS)) or p in [NODE,pathlib.Path('/usr/bin/timeout'),pathlib.Path('/workspace/scratch/rgbd-odometry-venv/bin/python')]:inputs[path]=meta
 roots=[MODULE,ROOT/'packages/shared/src',ROOT/'experiments/native-worker-vio',ROOT/'experiments/basalt-generic-native-worker',ROOT/'experiments/visual-features',ROOT/'experiments/basalt-native-quality',ROOT/'apps/mobile/src/features/capture',ROOT/'apps/web/src/components/viewer/indoor-tracking']
 files=[]
 for folder in roots:
  files.extend(p for p in folder.rglob('*') if p.is_file() and p.suffix in ['.ts','.tsx','.mjs','.mts','.js','.cjs'] and not any(x in p.parts for x in ['results','__pycache__','node_modules']) and not any('checks' in x for x in p.relative_to(folder).parts))
 files.extend(MODULE.glob('tsconfig*.json'))
 files.extend([HERE/'proof-derivation.json',HERE/'provider-derivation.json',HERE/'current-frame-derivation.json',HERE/'LICENSE.crypto-js',HERE/'tsconfig.json',HERE/'tsconfig.viewer.json',pathlib.Path(__file__).resolve(),MODULE/'api-check/run.py',MODULE/'api-check/verification.py',ROOT/'package.json',ROOT/'package-lock.json',ROOT/'apps/mobile/package.json',ROOT/'apps/mobile/tsconfig.json',ROOT/'apps/mobile/modules/walkthu-indoor-capture/capture-output-profile.ts'])
 # Statically close both relative runtime imports and their adjacent .d.mts types.
 queue=list(files);seen=set();missing=[]
 def resolve(path):
  options=[path,*(path.with_suffix(ext)for ext in ['.ts','.tsx','.mts','.mjs','.js','.d.ts','.d.mts']),path/'index.ts',path/'index.tsx'] if path.suffix else [path,*(pathlib.Path(str(path)+ext)for ext in ['.ts','.tsx','.mts','.mjs','.js','.d.ts','.d.mts']),path/'index.ts',path/'index.tsx']
  return [p for p in options if p.is_file()]
 while queue:
  p=queue.pop()
  if p in seen:continue
  seen.add(p)
  if p.suffix not in ['.ts','.tsx','.mts','.mjs','.js','.cjs']:continue
  for spec in re.findall(r"(?:from\s*|import\s*\(\s*|import\s*)[\"']([^\"']+)[\"']",p.read_text()):
   if not spec.startswith('.'):continue
   target=pathlib.Path(os.path.abspath(p.parent/spec));found=resolve(target)
   if not found:missing.append({'importer':str(p),'specifier':spec})
   queue.extend(found)
 if missing:raise RuntimeError('materialize exact tracked import closure before execution: '+json.dumps(missing))
 for p in sorted(seen):inputs[str(p)]=pin(p)
 tests=[HERE/'witness.test.ts',HERE/'viewer.test.ts',HERE/'NativeBasaltWitnessIndoorSession.test.tsx',ROOT/'apps/mobile/src/features/capture/NativeTrackingProvider.test.ts'];counts=[len(re.findall(r'\bit\(',p.read_text()))for p in tests];assert counts==[19,6,6,18],counts
 commands=[{'label':'new-witness-and-wire25','cap_s':40,'argv':[str(NODE),'--max-old-space-size=384',str(DEPS/'vitest/vitest.mjs'),'run','--config',str(HERE/'vitest.config.ts')]},{'label':'actual-v2-session-and-selector24','cap_s':40,'argv':[str(NODE),'--max-old-space-size=384',str(DEPS/'vitest/vitest.mjs'),'run','--config',str(HERE/'vitest.ui.config.ts')]},*({'label':label,'cap_s':60,'argv':[str(NODE),'--max-old-space-size=384',str(DEPS/'typescript/bin/tsc'),'--project',str(HERE/name)]}for label,name in [('strict-es2022-v2-current-source','tsconfig.json'),('strict-es2017-viewer-boundary','tsconfig.viewer.json')])]
 plan={'schema':'native-basalt-witness-v2-source-gate/v1','receipt_schema':'native-basalt-witness-v2-source-gate-receipt/v1','status':'source-frozen-execution-held','module_root':str(MODULE),'cpu':2,'whole_cap_s':180,'work_cap_s':150,'outer':'timeout --signal=TERM --kill-after=5s 175s; Bash time -p','owned_rss_bytes':536870912,'physical_estimate_bytes':536870912,'node_heap_bytes':402653184,'tmp_reserve_bytes':536870912,'overlay_reserve_bytes':134217728,'output_cap_bytes':16777216,'counts':{'witness':19,'wire':6,'component':6,'selector':18,'total_authored':49,'strict_type_scopes':2},'scope':'authored fake ports/pixels/model/event seams and source types only; no JNI/Service/ELF/native solver/public data/GT','commands':commands,'inputs':inputs}
 data=(json.dumps(plan,sort_keys=True,indent=2)+'\n').encode();(HERE/'source-plan.json').write_bytes(data);print(json.dumps({'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(inputs),'counts':plan['counts']}))
if __name__=='__main__':main()
