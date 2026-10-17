# SPDX-License-Identifier: MIT
# Source/asset metadata freeze only. This never starts a browser, Worker or module.
import argparse,hashlib,json,pathlib,subprocess,uuid

here=pathlib.Path(__file__).resolve().parent
root=pathlib.Path('/workspace/scratch/indoor-runtime')
base=pathlib.Path('/tmp/walkthu-native-realtime-budget-external')
p=argparse.ArgumentParser();p.add_argument('--assets',required=True);p.add_argument('--processing-sha256',required=True);p.add_argument('--manifest-sha256',required=True);args=p.parse_args()
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
prior=base/'endpoint-realtime-plan-0818c2ad-d32b-40e1-bdfa-b22bea18f6bf.json'
assert sha(prior)=='ca8ac2143f7fbac33398c953d2f8f6fbf2d494b03ac452ae0d2982adf913f9ea'
plan=json.loads(prior.read_text())
focusedPointer=base/'next-owned-camera-mobile-checks.json'
selected=json.loads(focusedPointer.read_text())
focused=pathlib.Path(selected['plan']);assert sha(focused)==selected['sha256']
first=json.loads(focused.read_text())['steps'][0]
assert sha(pathlib.Path(first['plan']))==first['sha256']
frozen=json.loads(pathlib.Path(first['plan']).read_text())['inputs']
paths=set()
paths.update([focused,pathlib.Path(first['plan'])])
for row in frozen:
 p=pathlib.Path(row['path']);assert p.stat().st_size==row['bytes'] and sha(p)==row['sha256'],str(p);paths.add(p)
assets=pathlib.Path(args.assets).resolve()
assert sha(assets/'manifest.json')==args.manifest_sha256
manifest=json.loads((assets/'manifest.json').read_text());assert len(manifest['files'])==9
for name,expected in {'backend.wasm':'321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516','backend-host.js':'dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8','frontend.wasm':'fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9'}.items():assert manifest['files'][name]['sha256']==expected
for name,row in manifest['files'].items():
 p=assets/name;assert p.stat().st_size==row['bytes'] and sha(p)==row['sha256'];paths.add(p)
paths.add(assets/'manifest.json')
processing=root/'experiments/basalt-generic-native-worker/processing-source.json'
assert sha(processing)==args.processing_sha256
# Retain the actual previous runtime's Node executable: the Node22 app checks
# are separate. No invisible Node version factor is added to the timing test.
node=pathlib.Path(plan['command'][0]);oldNode=next(row for row in plan['inputs']if row['path']==str(node))
assert node.stat().st_size==oldNode['bytes'] and sha(node)==oldNode['sha256'];paths.add(node)
python=pathlib.Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python');paths.add(python)
for folder in [root/'experiments/native-realtime-budget',here,here.parent/'endpoint-observer',here.parent/'multicore']:
 paths.update(p for p in folder.rglob('*')if p.is_file() and '__pycache__'not in p.parts and p.suffix in {'.py','.mjs','.cjs','.json','.md','.patch'})
for rel in ['node_modules/esbuild/lib/main.js','node_modules/esbuild/package.json','node_modules/@esbuild/linux-x64/bin/esbuild','node_modules/@esbuild/linux-x64/package.json']:
 paths.add(root/rel)
launcher=here.parent/'multicore/launcher-source.json'
for row in json.loads(launcher.read_text())['inputs']:
 p=pathlib.Path(row['path']);assert p.stat().st_size==row['bytes']and sha(p)==row['sha256'];paths.add(p)
derivation=json.loads((here/'replay-derivation.json').read_text())
assert sha(root/derivation['original'])==derivation['originalSha256']
assert sha(here/'run.cjs')==derivation['derivedSha256']
text=(here/'run.cjs').read_text()
for edit in reversed(derivation['edits']):
 assert text.count(edit['new'])==1; text=text.replace(edit['new'],edit['old'])
assert text==(root/derivation['original']).read_text()
assert pathlib.Path('/sys/fs/cgroup/cpuset.cpus.effective').read_text().strip()=='0-4'
assert pathlib.Path('/sys/fs/cgroup/cpu.max').read_text().strip()=='800000 200000'
ident=str(uuid.uuid4());out=base/('retained-imu32-realtime-'+ident);file=base/('retained-imu32-realtime-plan-'+ident+'.json')
inputs=[{'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}for p in sorted(paths)]
plan.update(schema='authored-retained-imu32-realtime-plan/v1',status='prepared-unexecuted-await-root-lease',sourceRoot=str(root),cwd=str(root),
 command=[str(node),'--max-old-space-size=512',str(here/'run.cjs'),str(file),str(out/'actual')],inputs=inputs,
 assets={'directory':str(assets),'manifestSha256':sha(assets/'manifest.json')},processingSha256=sha(processing),
 actualCaptureAdapter='IndoorCaptureController/frameScheduling-owned-latest-v1',
 imuTransportPolicy='retain-pending-32/v1',pendingImuCapacity=32,transportAuthority='authored-mirror-of-native-software-source-not-acquisition-proof',rootHeadAtFreeze=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),
 prior_plan_sha256=sha(prior),minor_reservation_bytes=512*1024**2,
 focused_source_batch_sha256=sha(focused),
 minorReservationMeaning='inactive fullgate/Dense/compile/browser jobs; root metadata256MiB + safety256MiB',
 actualRuntimeNode={'path':str(node),'sha256':sha(node),'version':'v24.19.0','basis':'same exact executable as retained ca8 actual failure; focused app checks use independently pinned Node22'},
 source_input_bytes=sum(row['bytes']for row in inputs),independentAckEvidence='owned packet publication ACK only; backend actual processing and consumed-watermark remain separate',
 comparisonLimits='new explicit retained32 source transport and current pinned provenance processing/assets; old discard-on-pending failures retained; no matched-input causal speedup, actual Android acquisition or phone performance claim')
assert plan['whole_s']==180 and plan['execution_s']==170
assert plan['additional_reservation_bytes']==275*1024**3//100
assert plan['declared_affinity']==[3,4] and plan['allowed_task_affinity']==[0,1,2,3,4]
assert plan['productionMsPerCase']==5000 and plan['scheduledCameraOpportunitiesPerCase']==50 and len(plan['cases'])==3
assert plan['minimumCompletedFramesPerOrdinaryCase']==10 and plan['maxRawRecords']==128 and plan['maxCameraGapMs']==250 and plan['maxRpcMs']==900 and plan['maxInitMs']==5000
file.write_text(json.dumps(plan,indent=2)+'\n')
supervisor=here.parent/'endpoint-observer/supervise.py'
location={'plan':str(file),'sha256':sha(file),'output':str(out),'status':plan['status'],'pins':len(inputs),'inputBytes':plan['source_input_bytes'],
 'command':['timeout','--kill-after=5s','185s','taskset','-c','3,4',str(python),'-B',str(supervisor),'--plan',str(file),'--sha256',sha(file),'--output',str(out)]}
(base/'next-retained-imu32-realtime.json').write_text(json.dumps(location,indent=2)+'\n');print(json.dumps(location))
