#!/usr/bin/env python3
"""Freeze revised core+route source, imported provenance and pure tools. Never loads JNI/data."""
import hashlib,json,pathlib,re
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent;ROOT=MODULE.parents[3]
NODE=pathlib.Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node');DEPS=pathlib.Path('/workspace/scratch/indoor-runtime/node_modules')
def pin(p):return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def main():
 files=[]
 for base in [MODULE,ROOT/'packages/shared',ROOT/'experiments/native-worker-vio',ROOT/'experiments/basalt-generic-native-worker',ROOT/'experiments/visual-features',ROOT/'apps/mobile/src/features/capture',ROOT/'docs/research/native-basalt-android-host']:
  files += [p for p in base.rglob('*')if p.is_file()and p.name not in ['plan.json','source-plan.json','types-plan.json','final-plan.json']and 'results'not in p.relative_to(base).parts]
 for package in ['vitest','vite','typescript','crypto-js','expo-modules-core','expo-camera','react-native','react','react-dom','@testing-library/react','@testing-library/dom','jsdom','@types/node','@types/react','@types/react-dom']:
  files += [p for p in (DEPS/package).rglob('*')if p.is_file()and(p.suffix in ['.js','.cjs','.mjs','.ts','.json']or p.name=='LICENSE')]
 files += [NODE,pathlib.Path('/usr/bin/timeout'),pathlib.Path('/workspace/scratch/rgbd-odometry-venv/bin/python'),ROOT/'package.json',ROOT/'package-lock.json',ROOT/'apps/mobile/package.json',ROOT/'apps/mobile/modules/walkthu-indoor-capture/index.ts',ROOT/'apps/mobile/modules/walkthu-indoor-capture/capture-output-profile.ts']
 core=[p for p in MODULE.glob('*.test.ts')];route=list((MODULE/'ui').glob('*.test.tsx'))
 count=lambda paths:sum(len(re.findall(r'\bit\(',p.read_text()))for p in paths)
 assert count(core)==52 and count(route)==14,(count(core),count(route))
 commands=[{'label':label,'cap_s':35,'argv':[str(NODE),'--max-old-space-size=384',str(DEPS/'vitest/vitest.mjs'),'run','--config',str(config)]}for label,config in [('revised-core52',MODULE/'vitest.config.ts'),('native-route14',MODULE/'ui/vitest.config.ts')]]
 commands += [{'label':label,'cap_s':35,'argv':[str(NODE),'--max-old-space-size=384',str(DEPS/'typescript/bin/tsc'),'--project',str(MODULE/config)]}for label,config in [('strict-es2022-core-route-types','tsconfig.final.json'),('strict-es2017-port-types','tsconfig.port.json')]]
 plan={'schema':'native-basalt-final-core-route-source-plan/v1','receipt_schema':'native-basalt-final-core-route-source-receipt/v1','status':'frozen-unrun-awaiting-resource-lease',
 'module_root':str(MODULE),'cpu':2,'whole_cap_s':120,'work_cap_s':100,'outer':'Bash time -p; timeout --signal=TERM --kill-after=5s 115s',
 'owned_rss_bytes':536870912,'physical_estimate_bytes':536870912,'node_heap_bytes_per_process':402653184,
 'memory_scope':'Node parent and at most one Vitest worker each384MiB old heap; engineering512MiB actual summed-owned-RSS cap sampled0.5s, not aggregate heap or OS reservation; tsc sequential',
 'tmp_reserve_bytes':536870912,'overlay_reserve_bytes':134217728,'output_cap_bytes':16777216,
 'counts':{'revised_core_controls':52,'new_route_controls':14,'strict_type_scopes':2},
 'dependency_alias':{'logical':str(ROOT/'node_modules'),'target':str(DEPS),'readonly_usage':True},
 'imported_provenance':{'root_commit':'ca9625fb','original_commit':'6eebeb62','local_dependency_commits':['15e25424','5e6e553b'],'imu':pin(ROOT/'experiments/basalt-generic-native-worker/imu.mjs')},
 'runtime_scope':'authored module/queue/lifetime/software fixtures +source types; no JNI/Service/ELF/NDK/dataset/GT/model numerical execution, no current app-default claim',
 'commands':commands,'inputs':{str(p):pin(p)for p in sorted(set(files))}}
 data=(json.dumps(plan,sort_keys=True,indent=2)+'\n').encode();(HERE/'final-plan.json').write_bytes(data)
 print(json.dumps({'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(plan['inputs']),'counts':plan['counts'],'input_bytes':sum(v['bytes']for v in plan['inputs'].values())}))
if __name__=='__main__':main()
