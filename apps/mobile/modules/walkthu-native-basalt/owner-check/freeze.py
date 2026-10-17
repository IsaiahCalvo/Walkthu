#!/usr/bin/env python3
"""Metadata only. Freeze authored Node commands without importing/loading the module."""
import hashlib,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent;ROOT=MODULE.parents[3]
NODE=pathlib.Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
DEPS=pathlib.Path('/workspace/scratch/indoor-runtime/node_modules')
def pin(p):return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def main():
 files=[]
 for root in [MODULE,ROOT/'packages/shared',ROOT/'experiments/native-worker-vio',ROOT/'experiments/basalt-generic-native-worker',ROOT/'experiments/visual-features',ROOT/'apps/mobile/src/features/capture',ROOT/'docs/research/native-basalt-android-host']:
  files += [p for p in root.rglob('*') if p.is_file() and p.name not in ['plan.json','source-plan.json'] and 'results' not in p.relative_to(root).parts]
 for package in ['vitest','vite','typescript','crypto-js','expo-modules-core','react-native','@types/node','@types/react']:
  for p in (DEPS/package).rglob('*'):
   if p.is_file() and (p.suffix in ['.js','.cjs','.mjs','.ts','.json'] or p.name=='LICENSE'):files.append(p)
 files += [ROOT/'apps/mobile/modules/walkthu-indoor-capture/capture-output-profile.ts',NODE,pathlib.Path('/usr/bin/timeout'),pathlib.Path('/workspace/scratch/rgbd-odometry-venv/bin/python'),ROOT/'package.json',ROOT/'package-lock.json',ROOT/'apps/mobile/package.json']
 commands=[{'label':'authored-verification-controls','cap_s':10,'argv':['/workspace/scratch/rgbd-odometry-venv/bin/python',str(MODULE/'controls/VerificationControls.py')]},{'label':'authored-typescript-controls','cap_s':35,'argv':[str(NODE),'--max-old-space-size=384',str(DEPS/'vitest/vitest.mjs'),'run','--config',str(MODULE/'vitest.config.ts')]},
  *[{'label':label,'cap_s':35,'argv':[str(NODE),'--max-old-space-size=384',str(DEPS/'typescript/bin/tsc'),'--project',str(MODULE/name)]}for label,name in [('strict-es2022-async-types','tsconfig.async.json'),('strict-es2017-port-types','tsconfig.port.json')]]]
 plan={'schema':'native-basalt-owner-source-controls-plan/v1','receipt_schema':'native-basalt-owner-source-controls-receipt/v1','status':'frozen-unrun-awaiting-resource-lease',
 'module_root':str(MODULE),'cpu':2,'whole_cap_s':120,'work_cap_s':100,'outer':'timeout --signal=TERM --kill-after=5s 115s; time -p',
 'owned_rss_bytes':536870912,'physical_estimate_bytes':536870912,'node_heap_bytes':402653184,'tmp_reserve_bytes':536870912,'overlay_reserve_bytes':134217728,'output_cap_bytes':16777216,
 'counts':{'authored_typescript_controls':40,'authored_verification_controls':4,'typescript_scopes':2},'runtime_scope':'authored fake ports and source types only; no Binder/JNI/ELF/dataset/estimator execution',
 'dependency_alias':{'logical':str(ROOT/'node_modules'),'target':str(DEPS),'readonly_usage':True},'commands':commands,'inputs':{str(p):pin(p)for p in sorted(set(files))}}
 data=(json.dumps(plan,sort_keys=True,indent=2)+'\n').encode();(HERE/'source-plan.json').write_bytes(data)
 print(json.dumps({'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(plan['inputs']),'counts':plan['counts']}))
if __name__=='__main__':main()
