# SPDX-License-Identifier: MIT
# Prospective freeze only; no tests/module/native execution. Run after root pick.
import argparse,hashlib,json,pathlib,re,uuid
p=argparse.ArgumentParser();p.add_argument('--source-root',default='/workspace/scratch/indoor-runtime');args=p.parse_args()
root=pathlib.Path(args.source_root).resolve();here=root/'experiments/native-realtime-budget/retained-imu32'
base=pathlib.Path('/tmp/walkthu-native-realtime-budget-external')
node=pathlib.Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
python=pathlib.Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python')
helper=pathlib.Path('/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health')
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(node)=='fde6a4bf8d0562f7751d1a2d6cb9b417c4cfe107bbcb0aa3e9a24e125e348f48'
tests=[here/'producer.test.mjs',root/'experiments/basalt-generic-native-worker/imu-transport-provenance.test.mjs',root/'experiments/basalt-generic-native-worker/imu-capacity.test.mjs',root/'experiments/basalt-generic-native-worker/controller.test.mjs']
sources={node,python,root/'experiments/native-realtime-budget/supervise.py',root/'experiments/native-realtime-budget/process_limits.py',helper/'run_trace.py',helper/'continuity/resource_watch.py'}
todo=list(tests)
while todo:
 path=todo.pop().resolve()
 if path in sources:continue
 sources.add(path)
 for spec in re.findall(r'''(?:from\s*|import\s*)['"]([^'"]+)['"]''',path.read_text()):
  if spec.startswith('.'):
   target=(path.parent/spec).resolve();assert target.is_file(),str(target);todo.append(target)
for folder in [here,root/'experiments/basalt-generic-native-worker']:
 sources.update(path for path in folder.iterdir() if path.is_file() and path.suffix in {'.py','.json','.mjs','.mts','.md','.patch'})
for name in ['CaptureContracts.kt','IndoorCaptureView.kt','RetainedImuBatch.kt']:
 sources.add(root/'apps/mobile/modules/walkthu-indoor-capture/android/src/main/java/expo/modules/walkthuindoorcapture'/name)
sources.add(root/'apps/mobile/src/features/capture/indoor-capture-controller.ts')
ident=str(uuid.uuid4());out=base/('retained-imu32-controls-'+ident);file=base/('retained-imu32-controls-plan-'+ident+'.json')
plan={'kind':'retained-imu32-producer-and-consumed-provenance-controls/v1','status':'prepared-unexecuted-await-root-lease','cwd':str(root),
 'command':[str(node),'--max-old-space-size=256','--test','--test-concurrency=1',*[str(t)for t in tests]],
 'expected_authored_tests':65,'expectedTestCountBasis':'9 producer +6 provenance +3 capacity +47 existing/current controller; actual TAP remains authority',
 'whole_s':90,'execution_s':80,'file_cap_bytes':16*1024**2,'output_cap_bytes':32*1024**2,'additional_reservation_bytes':1024**3,
 'reservation_components':{'ownControlBytes':512*1024**2,'rootMetadataAndSafetyBytes':512*1024**2},'declared_affinity':[3],
 'inputs':[{'path':str(path),'bytes':path.stat().st_size,'sha256':sha(path)}for path in sorted(sources)],
 'scope':'authored transport/source/provenance/controller ownership controls; no browser/WASM/native/GT execution'}
file.write_text(json.dumps(plan,indent=2)+'\n');pointer={'plan':str(file),'sha256':sha(file),'output':str(out),'status':plan['status'],'sourcePins':len(sources),
 'command':['timeout','--kill-after=5s','95s','taskset','-c','3',str(python),'-B',str(root/'experiments/native-realtime-budget/supervise.py'),'--plan',str(file),'--sha256',sha(file),'--output',str(out)]}
(base/'next-retained-imu32-controls.json').write_text(json.dumps(pointer,indent=2)+'\n');print(json.dumps(pointer))
