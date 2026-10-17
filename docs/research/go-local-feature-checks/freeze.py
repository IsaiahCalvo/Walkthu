"""Small source freeze only; reuse prior sealed Node/Python binary metadata.
No test, backend, pixel decode or large tool body read occurs here.
"""
import hashlib,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent
OWN=HERE.parents[2]
ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
BASE=OWN/'apps/mobile/modules/walkthu-native-basalt/owner-check/final-plan.json'
old=json.loads(BASE.read_text())
NODE='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
PYTHON='/workspace/scratch/rgbd-odometry-venv/bin/python'
inputs={}
def pin(p):
 p=pathlib.Path(p);inputs[str(p)]={'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
for p in [NODE,PYTHON]:
 item=old['inputs'][p];assert str(pathlib.Path(p).resolve())==item['realpath']and pathlib.Path(p).stat().st_size==item['bytes'];inputs[p]=item
local=OWN/'experiments/iphone-motion-check/camera-observations'
for name in ['pipeline.js','pipeline.test.js','local-feature-port.js','local-feature-port.test.js','session-callbacks.js','status.js','protocol.md','CameraObservationPanel.js','NativeCameraObservationPanel.js']:pin(local/name)
for p in [OWN/'package.json',BASE,OWN/'docs/research/native-basalt-android-host/go-local-feature-source/source.json',OWN/'apps/mobile/modules/walkthu-native-basalt/api-check/run.py',OWN/'apps/mobile/modules/walkthu-native-basalt/api-check/verification.py',HERE/'run.py',HERE/'freeze.py',HERE/'README.md','/usr/bin/timeout','/usr/bin/bash']:pin(p)
visual=ROOT/'experiments/visual-features'
for name in ['package.json','tracker.js','feature-observations.js','vendor/jsfeat-selected.cjs','vendor/sources.json','vendor/JSFEAT-LICENSE','vendor/OPENCV-LK-NOTICE.txt','vendor/OPENCV-2.4.13.7-LICENSE']:pin(visual/name)
plan={'schema':'walkthu-go-local-feature-check-plan/v1','status':'prospective-unexecuted','cpu':1,'whole_s':60,'work_s':50,'child_s':50,'owned_rss_bytes':268435456,'physical_estimate_bytes':268435456,'output_bytes':4194304,'counts':{'existing_pipeline':18,'new_pipeline':7,'new_port':8,'total_unskipped':33},'output_root':'/workspace/scratch/go-local-feature-checks-external','cwd':str(OWN/'experiments/iphone-motion-check'),'canonical_feature_root':str(visual),'owner_helpers':str(OWN/'apps/mobile/modules/walkthu-native-basalt/api-check/run.py'),'argv':[NODE,'--max-old-space-size=96','--test','--test-concurrency=1','--test-reporter=tap',str(local/'pipeline.test.js'),str(local/'local-feature-port.test.js')],'tool_metadata_reused_from':str(BASE),'tool_bodies_verified_at_execution':True,'runtime_or_phone_execution':False,'inputs':dict(sorted(inputs.items()))}
raw=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(HERE/'plan.json').write_bytes(raw)
print(json.dumps({'plan_sha256':hashlib.sha256(raw).hexdigest(),'inputs':len(inputs),'source_bytes':sum(v['bytes']for p,v in inputs.items()if p not in [NODE,PYTHON]),'tool_bytes_metadata_only':sum(inputs[p]['bytes']for p in [NODE,PYTHON])}))
