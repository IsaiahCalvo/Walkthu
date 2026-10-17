# SPDX-License-Identifier: MIT
# Small production-text hashes only; no compiler/test/assets/model execution.
# Writes a plan-only proposal, never production manifests/constants/Gradle/web.
import argparse,hashlib,json,pathlib
p=argparse.ArgumentParser();p.add_argument('--source-root',default='/workspace/scratch/indoor-runtime');p.add_argument('--candidate-root',default=str(pathlib.Path(__file__).resolve().parents[3]));args=p.parse_args()
root=pathlib.Path(args.source_root);candidate=pathlib.Path(args.candidate_root);here=pathlib.Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest()
prior=root/'experiments/basalt-generic-native-worker/processing-source.json';old=prior.read_bytes();manifest=json.loads(old)
assert len(manifest['sources'])==15
native='apps/mobile/modules/walkthu-indoor-capture/android/src/main/java/expo/modules/walkthuindoorcapture/'
assert native+'CaptureContracts.kt' in [r['path'] for r in manifest['sources']]
for name in ['RetainedImuBatch.kt','IndoorCaptureView.kt']:
 assert native+name not in [r['path'] for r in manifest['sources']];manifest['sources'].append({'path':native+name})
overrides={'experiments/basalt-generic-native-worker/imu.mjs','experiments/basalt-generic-native-worker/controller.mjs','apps/mobile/src/features/capture/indoor-capture-controller.ts'}
inputs=[]
for item in manifest['sources']:
 path=(candidate if item['path']in overrides else root)/item['path'];body=path.read_bytes();assert len(body)<256*1024
 item.update(bytes=len(body),sha256=sha(body));inputs.append({'logicalPath':item['path'],'actualPath':str(path),'bytes':len(body),'sha256':sha(body)})
assert len(manifest['sources'])==17
body=(json.dumps(manifest,sort_keys=True,separators=(',',':'))+'\n').encode()
(here/'proposed-processing-source.json').write_bytes(body)
proposal={'schema':'retained-imu32-processing-rebind-proposal/v1','status':'source-only-unapplied-unqualified','priorProcessingSha256':sha(old),'proposedProcessingSha256':sha(body),'sourceCount':17,'inputs':inputs,
 'productionUpdatesOwnedByRoot':['experiments/basalt-generic-native-worker/processing-source.json','experiments/basalt-generic-native-worker/software-artifact.mjs','apps/web/src/components/viewer/indoor-tracking/native-provider-original-flow.ts','apps/mobile/android/app/build.gradle expectedGenericFlowManifestSha256 AFTER actual asset materialization'],
 'requiredOrder':['integrate immutable provenance source plus native retained32 source','independently rehash exact17 logical paths; require proposed bytes equal','apply processing-source + software/web pin together','freeze/run relevant Node22 producer/controller/provenance/mobile/type/lint/derivation controls under new lease','freeze/materialize9body assets under new lease; do not modify historical packages','inspect actual manifest/bodies then repin nativeGradle','freeze actual branch/retained32 realtime plan against new root/manifest; execute only with fresh root runtime lease'],
 'authority':'source software identity only; native reported policy is not Android execution/acquisition proof; no interpolation/cap/gap/math/gate change',
 'unexecuted':['all new producer/provenance/controller tests','new materialization and runtime','all Android acquisition/qualification']}
(here/'processing-rebind-proposal.json').write_text(json.dumps(proposal,indent=2)+'\n')
print(json.dumps({'status':proposal['status'],'sourceCount':17,'proposedProcessingSha256':proposal['proposedProcessingSha256'],'sourceBytes':sum(r['bytes']for r in inputs)}))
