# SPDX-License-Identifier: MIT
# Source/metadata only. Does not execute authored tests or a backend.
import hashlib,json,pathlib,re,uuid

root=pathlib.Path(__file__).resolve().parents[3]
base=pathlib.Path('/tmp/walkthu-native-realtime-budget-external')
node=pathlib.Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node')
python=pathlib.Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python')
here=pathlib.Path(__file__).parent
capture=root/'apps/mobile/src/features/capture'
helper=pathlib.Path('/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health')
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
sources={node,python,root/'experiments/native-realtime-budget/supervise.py',root/'experiments/native-realtime-budget/process_limits.py',
 helper/'run_trace.py',helper/'continuity/resource_watch.py',capture/'owned-camera-mailbox.d.mts',capture/'indoor-capture-controller.ts',
 capture/'indoor-capture-controller.test.ts',capture/'IndoorCaptureSession.tsx',capture/'IndoorCaptureSession.metadata.test.ts',
 capture/'OriginalFlowIndoorSession.tsx',capture/'OriginalFlowIndoorSession.test.ts',root/'apps/mobile/vitest.config.ts',root/'apps/mobile/tsconfig.json',
 root/'experiments/basalt-generic-native-worker/controller.d.mts',
 root/'apps/mobile/modules/walkthu-indoor-capture/capture-output-profile.ts',
 root/'apps/mobile/modules/walkthu-indoor-capture/android/src/main/java/expo/modules/walkthuindoorcapture/IndoorCaptureView.kt',
 root/'apps/mobile/modules/walkthu-indoor-capture/android/src/main/java/expo/modules/walkthuindoorcapture/CaptureContracts.kt'}
tests=[capture/'owned-camera-mailbox.test.mjs',root/'experiments/basalt-generic-native-worker/imu-capacity.test.mjs',root/'experiments/basalt-generic-native-worker/controller.test.mjs']
todo=list(tests)
while todo:
 p=todo.pop().resolve()
 if p in sources:continue
 sources.add(p)
 for spec in re.findall(r'''(?:from\s*|import\s*)['"]([^'"]+)['"]''',p.read_text()):
  if spec.startswith('.'):
   target=(p.parent/spec).resolve()
   assert target.is_file(),str(target)
   todo.append(target)
for p in here.iterdir():
 if p.is_file():sources.add(p)
ident=str(uuid.uuid4());output=base/('owned-camera-controls-'+ident);planfile=base/('owned-camera-controls-plan-'+ident+'.json')
plan={
 'kind':'owned-camera-mailbox-adapter-source-controls/v2','status':'prepared-unexecuted-await-root-lease','cwd':str(root),
 'command':[str(node),'--max-old-space-size=256','--test','--test-concurrency=1',*[str(p)for p in tests]],
 'expected_authored_tests':72,'whole_s':60,'execution_s':50,'file_cap_bytes':16*1024**2,'output_cap_bytes':32*1024**2,
 'additional_reservation_bytes':1024*1024**2,'reservation_components':{'ownControlBytes':512*1024**2,'rootMetadataAndSafetyBytes':512*1024**2},
 'declared_affinity':[3],'inputs':[{'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}for p in sorted(sources)],
 'scope':'optional mailbox/source-model admission and unchanged synchronizer controls; no WASM/browser/native/asset execution',
 'test_claims':'authored ownership/order/lifetime/counter controls only, no throughput or hardware qualification',
}
planfile.write_text(json.dumps(plan,indent=2)+'\n')
pointer={'plan':str(planfile),'sha256':sha(planfile),'output':str(output),'sourcePins':len(sources),'controls':72,
 'command':['timeout','--kill-after=5s','65s','taskset','-c','3',str(python),'-B',str(root/'experiments/native-realtime-budget/supervise.py'),'--plan',str(planfile),'--sha256',sha(planfile),'--output',str(output)],
 'status':'prepared-unexecuted-await-root-lease'}
destination=base/'next-owned-camera-controls.json';destination.write_text(json.dumps(pointer,indent=2)+'\n')
print(json.dumps(pointer))
