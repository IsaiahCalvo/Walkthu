#!/usr/bin/env python3
"""Type-only amendment. Reuse actual40+4 controls and require original executable bytes unchanged."""
import hashlib,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
prior=json.loads((HERE/'source-plan.json').read_text())
receipt=pathlib.Path('/tmp/walkthu-native-basalt-android-host-external/d182bdea-3ea3-45f6-ba57-af702f6add47/receipt.json')
phases=json.loads(receipt.read_text())['phases']
assert phases[0]['exit_code']==0 and phases[1]['exit_code']==0
inputs=prior['inputs']
for path,meta in inputs.items():
 p=pathlib.Path(path)
 # No executable source/tool/test/config from the actual control pass may drift.
 assert str(p.resolve())==meta['realpath']and p.stat().st_size==meta['bytes']and sha(p)==meta['sha256'],path
for p in [MODULE/'original-boundaries.d.ts',pathlib.Path(__file__).resolve(),receipt,
 receipt.parent/'authored-typescript-controls.stdout',receipt.parent/'authored-verification-controls.stderr']:
 inputs[str(p)]={'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
plan={**prior,'schema':'native-basalt-owner-types-only-plan/v1','receipt_schema':'native-basalt-owner-types-only-receipt/v1',
 'counts':{'new_type_scopes':2,'reused_actual_typescript_controls':40,'reused_actual_verification_controls':4},
 'commands':[c for c in prior['commands']if c['label'].startswith('strict-')],
 'reused_control_evidence':{'receipt':str(receipt),'sha256':sha(receipt),'whole_status':'failed-types','passed_controls_are_distinct_from_whole_status':True},
 'type_only_delta':{'addition':str(MODULE/'original-boundaries.d.ts'),'runtime_bytes':'all original source/tool/test/config pinned and byte-verified identical to actual40/4 control run'}}
data=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(HERE/'types-plan.json').write_bytes(data)
print(json.dumps({'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(inputs),'counts':plan['counts']}))
