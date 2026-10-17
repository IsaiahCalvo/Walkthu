# SPDX-License-Identifier: MIT
# Prospective source/tool/asset freeze only; never executes a check or module.
import argparse,hashlib,json,pathlib,subprocess,uuid

here=pathlib.Path(__file__).resolve().parent
producer=here.parents[2]
root=pathlib.Path('/workspace/scratch/indoor-runtime')
base=pathlib.Path('/tmp/walkthu-native-realtime-budget-external')
p=argparse.ArgumentParser();p.add_argument('--assets',required=True);p.add_argument('--processing-sha256',required=True);p.add_argument('--manifest-sha256',required=True);args=p.parse_args()
assets=pathlib.Path(args.assets).resolve()
node=pathlib.Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
python=pathlib.Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python')
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(node)=='fde6a4bf8d0562f7751d1a2d6cb9b417c4cfe107bbcb0aa3e9a24e125e348f48'
assert subprocess.check_output([str(node),'--version'],text=True).strip()=='v22.23.3'
assert sha(root/'experiments/basalt-generic-native-worker/processing-source.json')==args.processing_sha256
assert sha(assets/'manifest.json')==args.manifest_sha256
paths=['apps/mobile','packages/shared','apps/web/src/components/viewer/indoor-tracking','apps/web/src/lib/native-viewer',
 'experiments/basalt-generic-native-worker','experiments/basalt-generic-context','experiments/basalt-native-quality',
 'experiments/native-worker-vio','experiments/original-flow-native-runtime','experiments/basalt-frontend-pipeline',
 'experiments/native-auxiliary-adapter','experiments/visual-features','experiments/go-webview-vio-bridge','experiments/go-vio-runtime','experiments/public-worker-vio']
names=subprocess.check_output(['git','ls-files','-z','--',*paths],cwd=root).decode().split('\0')
suffixes={'.ts','.tsx','.mts','.mjs','.cjs','.js','.json','.kt','.gradle','.kts'}
sources={root/name for name in names if name and (root/name).is_file() and pathlib.Path(name).suffix in suffixes}
for rel in ['package.json','package-lock.json','apps/web/eslint.config.mjs',
 'node_modules/typescript/bin/tsc','node_modules/typescript/lib/_tsc.js','node_modules/typescript/package.json',
 'node_modules/vitest/vitest.mjs','node_modules/vitest/package.json','node_modules/eslint/bin/eslint.js','node_modules/eslint/package.json',
 'node_modules/expo/tsconfig.base.json']:
 sources.add(root/rel)
helper=pathlib.Path('/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health')
supervisor=producer/'experiments/native-realtime-budget/supervise.py'
sources.update([node,python,supervisor,producer/'experiments/native-realtime-budget/process_limits.py',helper/'run_trace.py',helper/'continuity/resource_watch.py',pathlib.Path(__file__).resolve()])
sources.update(p for p in assets.iterdir() if p.is_file())
sources.add(here/'focused-lint.cjs')
assert len(list(assets.iterdir()))==10
inputs=[{'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}for p in sorted(sources)]
capture='src/features/capture/'
stages=[
 ('mobile-tests',root/'apps/mobile',[str(node),'--max-old-space-size=256',str(root/'node_modules/vitest/vitest.mjs'),'run','--pool=forks','--maxWorkers=1','--no-file-parallelism','--execArgv=--max-old-space-size=256',capture+'indoor-capture-controller.test.ts',capture+'OriginalFlowIndoorSession.test.ts',capture+'IndoorCaptureSession.metadata.test.ts'],120,110),
 ('mobile-types',root/'apps/mobile',[str(node),'--max-old-space-size=512',str(root/'node_modules/typescript/bin/tsc'),'--noEmit','--project',str(root/'apps/mobile/tsconfig.json')],120,110),
 ('scoped-lint',root,[str(node),'--max-old-space-size=384',str(here/'focused-lint.cjs'),str(root),*[str(root/'apps/mobile'/p)for p in [capture+'indoor-capture-controller.ts',capture+'indoor-capture-controller.test.ts',capture+'IndoorCaptureSession.tsx',capture+'IndoorCaptureSession.metadata.test.ts',capture+'OriginalFlowIndoorSession.tsx',capture+'OriginalFlowIndoorSession.test.ts',capture+'owned-camera-mailbox.mjs',capture+'owned-camera-mailbox.test.mjs']],str(root/'experiments/basalt-generic-native-worker/controller.mjs'),str(root/'experiments/basalt-generic-native-worker/controller.test.mjs')],90,80),
 ('derivation',root/'experiments/basalt-generic-native-worker',[str(python),'-B',str(root/'experiments/basalt-generic-native-worker/test_derivation.py')],45,35),
]
manifest={'schema':'owned-camera-adapter-focused-plan/v1','status':'prepared-unexecuted-await-root-lease','rootHeadAtFreeze':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),
 'processingSha256':sha(root/'experiments/basalt-generic-native-worker/processing-source.json'),'assetManifestSha256':sha(assets/'manifest.json'),
 'sourcePins':len(inputs),'inputBytes':sum(x['bytes']for x in inputs),'ownForecastBytes':768*1024**2,'minorForecastBytes':512*1024**2,
 'stageOrdering':'strictly sequential, actual complete/owned-empty before next; no module/browser/native execution',
 'typeTarget':'unchanged Expo ESNext; no changed shared/public surface','steps':[]}
batch=str(uuid.uuid4())
for name,cwd,command,whole,execution in stages:
 out=base/('owned-camera-'+name+'-'+batch);planfile=base/('owned-camera-'+name+'-plan-'+batch+'.json')
 plan={'kind':'owned-camera-adapter-focused-step/v1','stage':name,'cwd':str(cwd),'command':command,'whole_s':whole,'execution_s':execution,
  'file_cap_bytes':16*1024**2,'output_cap_bytes':32*1024**2,'additional_reservation_bytes':1280*1024**2,'declared_affinity':[3],'inputs':inputs}
 planfile.write_text(json.dumps(plan,indent=2)+'\n')
 manifest['steps'].append({'stage':name,'plan':str(planfile),'sha256':sha(planfile),'output':str(out),'whole_s':whole,'execution_s':execution,
  'command':['timeout','--kill-after=5s',str(whole+5)+'s','taskset','-c','3',str(python),'-B',str(supervisor),'--plan',str(planfile),'--sha256',sha(planfile),'--output',str(out)]})
file=base/('owned-camera-focused-'+batch+'.json');file.write_text(json.dumps(manifest,indent=2)+'\n')
pointer={'plan':str(file),'sha256':sha(file),'status':manifest['status'],'steps':len(stages),'sourcePins':len(inputs),'inputBytes':manifest['inputBytes']}
(base/'next-owned-camera-mobile-checks.json').write_text(json.dumps(pointer,indent=2)+'\n');print(json.dumps(pointer))
