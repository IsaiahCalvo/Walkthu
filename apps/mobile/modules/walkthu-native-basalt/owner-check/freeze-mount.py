#!/usr/bin/env python3
"""Freeze exported capability and actual selector controls; never starts native code."""
import hashlib,json,pathlib,re
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent;ROOT=MODULE.parents[3]
def pin(p):return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
prior=json.loads((HERE/'final-types-plan.json').read_text());pins=prior['inputs']
allowed={ROOT/'apps/mobile/src/features/capture/NativeTrackingProvider.tsx',ROOT/'apps/mobile/src/features/capture/NativeTrackingProvider.test.ts',ROOT/'docs/research/native-basalt-android-host/optional-route-source.md'}
for path,meta in pins.items():
 p=pathlib.Path(path)
 if p not in allowed:assert pin(p)==meta,('historical-source-drift',path)
 pins[path]=pin(p)
controls=[ROOT/'apps/mobile/src/features/capture/NativeTrackingProvider.test.ts',MODULE/'ui/capability.test.tsx']
assert [len(re.findall(r'\bit\(',p.read_text()))for p in controls]==[14,7]
extra=[pathlib.Path(__file__).resolve(),MODULE/'ui/capability.ts',MODULE/'ui/capability.test.tsx',MODULE/'ui/vitest.mount.config.ts',ROOT/'apps/mobile/vitest.config.ts',ROOT/'apps/mobile/modules/walkthu-vio-assets/original-flow.ts',ROOT/'apps/mobile/modules/walkthu-vio-assets/generic-flow.ts',ROOT/'apps/web/src/components/viewer/indoor-tracking/native-provider-basalt-fixture.ts',ROOT/'apps/web/src/components/viewer/indoor-tracking/native-auxiliary-fixture.ts',ROOT/'experiments/native-auxiliary-adapter/fixtures.ts']
receipt=pathlib.Path('/tmp/walkthu-native-basalt-android-host-external/ad23e8a4-dabc-4c55-a1cb-c6a386554f04/receipt.json');assert json.loads(receipt.read_text())['status']=='passed';extra.append(receipt)
for p in extra:pins[str(p)]=pin(p)
node='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node';deps='/workspace/scratch/indoor-runtime/node_modules'
plan={**prior,'schema':'native-basalt-selector-mount-source-plan/v1','receipt_schema':'native-basalt-selector-mount-source-receipt/v1','status':'frozen-unrun-awaiting-resource-lease','counts':{'selector_controls':14,'exported_capability_controls':7,'strict_module_type_scopes':1,'reused_core_controls':52,'reused_route_controls':14},
'commands':[{'label':'actual-selector-and-capability21','cap_s':40,'argv':[node,'--max-old-space-size=384',deps+'/vitest/vitest.mjs','run','--config',str(MODULE/'ui/vitest.mount.config.ts')]},{'label':'strict-es2022-module-route-types','cap_s':35,'argv':[node,'--max-old-space-size=384',deps+'/typescript/bin/tsc','--project',str(MODULE/'tsconfig.final.json')]}],
'mount_scope':'actual NativeTrackingProvider selector + actual exported getter; authored optional native/session seams; no JNI/Service/ELF execution or position publication. Full integrated mobile types/lint remain parent-owned.',
'prior_types_receipt':pin(receipt),'new_runtime_delta':'new side-effect-free capability probe and exclusive selector choice; existing async adapter/hook/session/core52/route14 bodies exact unchanged','inputs':pins}
data=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(HERE/'mount-plan.json').write_bytes(data)
print(json.dumps({'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(pins),'counts':plan['counts']}))
